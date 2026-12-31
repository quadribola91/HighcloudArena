import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schedule,advance} from '../lib/competition.mjs'
import {trialNotices} from '../lib/trial.mjs'
test('automatic rounds cover the selected period for all formats',()=>{
 for(const format of ['League','Cup','Champions Cup']){
  const teams=Array.from({length:8},(_,id)=>({id:String(id+1)}))
  const e={matches:[],penalties:{}}
  const input={format,entries:teams.map(x=>x.id),start:'2027-02-01',games:3,length:format==='Cup'?4:1,unit:format==='Cup'?'weeks':'months'}
  assert.equal(schedule(e,input,teams),undefined)
  if(format==='League')assert.equal(e.matches.length,56)
  for(let i=0;i<6&&!e.winner;i++){
   for(const m of e.matches)if(m.a===''){m.a=2;m.b=0}
   assert.equal(advance(e),undefined)
  }
  assert(e.winner)
  assert.equal(e.matches[0].date,input.start)
  assert.equal(e.matches.at(-1).date,'2027-02-28')
  assert.equal(new Set(e.matches.flatMap(m=>[m.date+m.home,m.date+m.away])).size,2*e.matches.length)
 }
})
test('reminders follow trial milestones without duplication or paid renewals',()=>{
 const day=86400000,start=Date.UTC(2027,0,1),trialEnd=start+60*day
 const t={trialEnd,createdAt:start,orders:[]}
 assert.deepEqual(trialNotices(t,trialEnd-1).map(m=>(m.at-start)/day),[5,10,15,20,25,30,35,40,45,46,49,52,55,58])
 assert.deepEqual(trialNotices(t,trialEnd),[])
 t.orders.push({status:'Approved',code:'Starter',until:trialEnd+day})
 assert.deepEqual(trialNotices(t,trialEnd-1),[])
})
