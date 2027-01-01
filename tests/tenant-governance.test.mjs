import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tenantActivity,tenantAwardCandidates,applyResultChange,changePenalty} from '../lib/tenant-governance.mjs'
const actor={id:'staff',name:'Admin'}
const match=(id,date='2026-10-01')=>({id,date,home:'a',away:'b',a:2,b:1,stage:'League'})
const report=m=>({id:m.id,status:'Confirmed',a:m.a,b:m.b,proof:'original',matchStats:{Saves:[2,3]}})
const setup=()=>{const matches=Array.from({length:40},(_,i)=>match('m'+i));return {name:'Community',slug:'community',createdAt:Date.UTC(2026,0,1),accounts:[{id:'p',name:'One',team:'a',role:'User'},{id:'q',name:'Two',team:'b',role:'User'}],teams:[{id:'a'},{id:'b'}],events:[{id:'e',matches,reports:matches.map(report)}]}}
test('rolling six-month activity counts distinct verified matches only',()=>{
 const t=setup(),now=Date.UTC(2027,0,1)
 assert.equal(tenantActivity(t,now).completed,40)
 assert.equal(tenantActivity(t,now).status,'Active')
 t.events[0].reports[0].status='Pending'
 t.events.push({...t.events[0],id:'dupe'})
 assert.equal(tenantActivity(t,now).completed,39)
 assert.equal(tenantActivity(t,now).status,'Needs review')
 assert.equal(tenantActivity({...t,createdAt:now},now).status,'Grace period')
})
test('tenant awards respect plan, tenant and month',()=>{
 const t=setup(),starter=tenantAwardCandidates(t,2026,'Starter',10),pro=tenantAwardCandidates(t,2026,'Pro',10)
 assert(starter.some(a=>a.title==='Player of the Month'&&a.winners[0]?.name==='One'))
 assert(!starter.some(a=>a.title==='Safe Hands'))
 assert(pro.some(a=>a.title==='Safe Hands'&&a.winners[0]?.name==='Two'))
 assert(tenantAwardCandidates(t,2026,'Premium',9).every(a=>!a.winners.length))
})
test('result edit invalidates mismatched stats and undo restores evidence and score',()=>{
 const e=setup().events[0],id='m0'
 const original=structuredClone(e.reports[0])
 assert.equal(applyResultChange(e,{id,action:'edit',a:0,b:3,reason:'Incorrect score entered'},actor),undefined)
 assert.equal(e.matches[0].b,3)
 assert.equal(e.reports.find(r=>r.id===id).matchStats,null)
 assert.equal(e.resultHistory[0].before.report.proof,'original')
 const restored=JSON.parse(JSON.stringify(e))
 assert.equal(applyResultChange(restored,{id,action:'undo',reason:'Correction was incorrect'},actor),undefined)
 assert.deepEqual(restored.reports.find(r=>r.id===id),original)
 assert.equal(restored.matches[0].a,2)
 assert.equal(applyResultChange(restored,{id,action:'reopen',reason:'Replay required by referee'},actor),undefined)
 assert.equal(restored.matches[0].a,'');assert(!restored.reports.some(r=>r.id===id))
})
test('earlier knockout results and archived competitions are protected',()=>{
 const e=setup().events[0];e.format='Cup';e.round=2;e.matches[0].round=1
 assert.match(applyResultChange(e,{id:'m0',action:'reopen',reason:'Replay required by referee'},actor),/later knockout/)
 e.closed=1
 assert.match(applyResultChange(e,{id:'m0',action:'edit',a:1,b:0,reason:'Correct final score'},actor),/Archived/)
})
test('disciplinary deductions persist separately and reverse with audit',()=>{
 const t=setup(),e=t.events[0]
 assert.equal(changePenalty(e,t.teams,{id:'a',points:3,reason:'Confirmed rule violation'},actor),undefined)
 assert.equal(e.penalties.a.penalty,3)
 assert.equal(changePenalty(e,t.teams,{id:'a',points:0,reason:'Appeal was successful'},actor),undefined)
 assert.equal(e.penalties.a.penalty,0);assert.equal(e.disciplineHistory[1].before,3)
 assert.match(changePenalty(e,t.teams,{id:'other',points:1,reason:'Confirmed rule violation'},actor),/Choose/)
})
