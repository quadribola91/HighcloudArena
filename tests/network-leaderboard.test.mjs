import {test} from 'node:test'
import assert from 'node:assert/strict'
import {networkLeaderboard,yearlyAwards,coopScheduleOverview,advanceWithoutCoop,validYear} from '../lib/network-leaderboard.mjs'
const person=(id,name,team)=>({id,name,team,role:'User',email:id+'@example.org',passHash:'secret',active:true})
const game=(id,date='2026-03-01',a=3,b=0)=>({id,date,a,b,home:'a',away:'b',stage:'League'})
const score=(m,status='Confirmed')=>({id:m.id,status,a:m.a,b:m.b,proof:'private'})
function fixture(){
 const accounts=[person('p1','One','a'),person('p2','Two','b'),person('p3','Three','c'),person('p4','Four','d')]
 const solo=[game('s1'),game('s2'),game('s3'),game('pending'),game('future','2027-01-01'),game('bad','2026-02-31')]
 const coops=['c1','c2','c3'].map(id=>({...game(id),stage:'Co-op',rosters:{home:['p1','p3'],away:['p2','p4']}}))
 const r=coops.map(m=>({...score(m),coop:[{status:'Verified',players:[{accountId:'p1',totalPoints:120,goals:2,passing:30},{accountId:'p3',totalPoints:60,goals:1}]},{status:'Verified',players:[{accountId:'p1',totalPoints:120,goals:2}]},{status:'Pending',players:[{accountId:'p2',totalPoints:9999}]}]}))
 const event={id:'e1',title:'Season',closed:1,matches:[...solo,...coops],reports:[...solo.map(m=>({...score(m,m.id==='pending'?'Pending':'Confirmed'),matchStats:{'Possession %':[60,40],'Successful passes':[30,15]}})),...r]}
 return {slug:'alpha',name:'Alpha',accounts,events:[event,{...event,id:'duplicate'}]}
}
test('network aggregation includes archived events, excludes pending, other years, duplicate fixtures and invalid dates',()=>{
 const a=fixture(),b={...fixture(),slug:'beta',name:'Beta'},c={...fixture(),slug:'disabled',disabled:true}
 const board=networkLeaderboard([a,b,c],2026,'2026-12-31')
 assert.equal(board.communities.length,2);assert.equal(board.communities[0].played,6)
 assert.equal(board.solo[0].played,3);assert.equal(board.solo[0].points,9);assert.equal(board.solo[0].goals,9);assert.equal(board.solo[0].stats['Successful passes'],90);assert.equal(board.solo[0].stats['Possession %'],60)
 assert.equal(board.coop[0].totalPoints,360);assert.equal(board.coop[0].goals,6);assert.equal(board.coop[0].evaluated,3)
 assert.equal(board.coop.find(p=>p.name==='Two').goals,null)
 assert.equal(board.coop.find(p=>p.name==='Two').totalPoints,null)
 const json=JSON.stringify(board);assert(!json.includes('@example.org'));assert(!json.includes('passHash'));assert(!json.includes('private'))
})
test('award criteria, verified co-op points and tie winners are deterministic',()=>{
 const a=fixture(),b={...fixture(),slug:'beta',name:'Beta'}
 const awards=yearlyAwards(networkLeaderboard([a,b],2026,'2026-12-31'))
 assert.equal(awards[0].title,'Arena Ballon d’Or');assert.equal(awards[0].value,9);assert.equal(awards[0].winners.length,2)
 assert.equal(awards.find(a=>a.title==='Co-op MVP').value,360)
 assert.equal(awards.find(a=>a.title==='Passing').value,90);assert.equal(awards.find(a=>a.title==='Playmaker').value,90)
 assert.equal(yearlyAwards(networkLeaderboard([],2026))[0].winners.length,0)
 assert(!validYear(1999));assert(!validYear(new Date().getUTCFullYear()+1))
})
test('owner schedule excludes private fields and includes roster names and archived fixtures',()=>{
 const a=fixture();a.events=a.events.slice(0,1)
 const rows=coopScheduleOverview([a]);assert.equal(rows.length,3)
 assert.deepEqual(rows[0].home,['One','Three']);assert.equal(rows[0].archived,true);assert.equal(rows[0].format,'2v2');assert(!JSON.stringify(rows).includes('secret'))
})
test('supplementary Co-op fixtures never delay or affect automatic competition progression',()=>{
 const coop={...game('coop'),a:'',b:'',rosters:{home:['p1','p3'],away:['p2','p4']}}
 const solo=game('solo'),event={format:'Cup',matches:[solo,coop]}
 advanceWithoutCoop(event,e=>{assert.deepEqual(e.matches,[solo]);e.matches.push(game('new'));e.winner='a'})
 assert.equal(event.matches.length,3);assert.equal(event.winner,'a');assert(event.matches.includes(coop))
})
