import {test} from 'node:test'
import assert from 'node:assert/strict'
import {containsPlayer,validateRoster,approvalsRequired,approveResult,tenantAddress} from '../lib/coop-match.mjs'
const accounts=Array.from({length:7},(_,n)=>({id:'p'+n,team:'t'+n,role:'User',active:true}))
for(const [h,a] of [[1,2],[2,2],[2,3],[3,2],[3,3]])test(h+'v'+a+' requires '+(h+a-1)+' unique approvals',()=>{
 const rosters=validateRoster(accounts.slice(0,h).map(x=>x.id),accounts.slice(h,h+a).map(x=>x.id),accounts)
 const m={rosters,home:'t0',away:'t'+h,a:'',b:''},r={by:'p0',approvals:['p0'],status:'Pending',a:4,b:1}
 assert.equal(approvalsRequired(m),h+a-1)
 assert.throws(()=>approveResult(m,r,accounts[0]))
 assert.throws(()=>approveResult(m,r,accounts[6]))
 for(let n=1;n<h+a-1;n++){approveResult(m,r,accounts[n]);assert.equal(r.status,n===h+a-2?'Confirmed':'Pending');assert.equal(m.a,n===h+a-2?4:'')}
 assert.throws(()=>approveResult(m,r,accounts[h+a-1]))
})
test('duplicate, unknown, inactive and unbalanced rosters rejected',()=>{
 for(const [home,away] of [[['p0','p1'],['p1','p2']],[['p0'],['p1','p2','p3']],[['p0','p1'],['missing','p2']]])assert.throws(()=>validateRoster(home,away,accounts))
 assert.throws(()=>validateRoster(['p0','p1'],['p2','p3'],accounts.map(a=>a.id==='p3'?{...a,active:false}:a)))
})
test('solo match unchanged',()=>{const m={home:'t0',away:'t1',a:'',b:''},r={by:'p0',status:'Pending',a:2,b:0};assert.equal(containsPlayer(m,accounts[2]),false);assert.equal(approveResult(m,r,accounts[1]),'Confirmed')})
test('readable unique name-derived IDs',()=>{
 assert.equal(tenantAddress('HighCloud Arena',new Set()),'highcloud-arena')
 assert.equal(tenantAddress('HighCloud Arena',new Set(['highcloud-arena','highcloud-arena-2'])),'highcloud-arena-3')
 assert.match(tenantAddress('123',new Set()),/^community-/)
})
