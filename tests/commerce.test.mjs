import {test} from 'node:test'
import assert from 'node:assert/strict'
import {allocate,configure,defaults as c,request,terms,debit,status,startTrial} from '../lib/commerce.mjs'
import {decide} from '../lib/plans.mjs'
const admin={name:'Tenant admin',email:'tenant@example.org'}
const token=()=>String(Math.random())
const make=()=>({slug:'test',name:'Test',trialEnd:1,accounts:[{role:'User',id:'a'},{role:'User',id:'b'}],orders:[{code:'scans',status:'Approved'}]})
test('postpaid requires agreement, tenant approval, player permission and available cap',()=>{
 const t=make(),user=t.accounts[0],month='2027-12',now=Date.UTC(2027,11,21)
 const item={mode:'meter',model:'postpaid',cap:2,rate:c.unit,accepted:'on',signature:'Test Admin',agreement:terms(t,c,'postpaid',2)}
 assert(request(structuredClone(t),c,item,admin,token))
 t.postpaidApproved=true
 assert(request(structuredClone(t),c,{...item,agreement:'wrong'},admin,token))
 assert.equal(request(t,c,item,admin,token),undefined)
 assert.equal(t.agreements.length,1)
 const scan=()=>debit(t,c,token,month,user,status(t,c,now))
 assert(scan())
 allocate(t,{id:'a',credits:1,postpay:true},now)
 assert.equal(scan(),undefined)
 assert.equal(user.scanCredits,0)
 assert.equal(status(t,c,now).used,0)
 assert.equal(scan(),undefined)
 assert.equal(scan(),undefined)
 assert(scan())
 assert.equal(status(t,c,now).due,0.02)
 assert(status(t,c,Date.UTC(2028,0,1)).blocked)
 const late=structuredClone(t)
 allocate(late,{id:'a',credits:2},Date.UTC(2028,2,1))
 assert.equal(status(late,c,Date.UTC(2028,2,1)).due,0.02)
 allocate(t,{id:'b',credits:3},Date.UTC(2028,0,1))
 assert.equal(status(t,c,now).due,0.02)
 allocate(t,{id:'a',credits:1},Date.UTC(2028,0,1))
 assert.equal(status(t,c,now).due,0.01)
 allocate(t,{id:'a',credits:2},Date.UTC(2028,1,1))
 assert.equal(status(t,c,Date.UTC(2028,1,1)).blocked,false)
 assert.equal(user.scanCredits,1)
 assert.equal(status(t,c,now).unassigned,93)
})
test('fixed trial, annual discount, protected rates and manual payment',()=>{
 const t=make()
 delete t.trialEnd
 const now=Date.now()
 startTrial(t,c,now)
 startTrial(t,c,now+500)
 assert.equal(t.trialEnd,now+60*86400000)
 assert.equal(configure({...c,Premium:-1}),undefined)
 assert.equal(configure({...c,trial:'90'}).trial,90)
 request(t,c,{code:'Pro',cycle:'year',usd:1},admin,token)
 assert.equal(t.orders[0].usd,73.44)
 decide(t,{id:t.orders[0].id,ref:'annual'})
 assert.equal(status(t,c,now).state,'Trial')
 assert.equal(status(t,c,t.trialEnd).state,'Subscribed')
 assert.equal(status(t,c,t.orders[0].until).locked,true)
})
test('three completed paid months excluding trial, rollover and redemption',async()=>{
 const {settleRewards}=await import('../lib/commerce.mjs')
 const t=make(),start=Date.UTC(2027,0,1)
 t.trialEnd=start
 const payment={code:'Starter',cycle:'month',status:'Approved',usd:5.76,starts:start,until:Date.UTC(2027,3,1)}
 t.orders.push(payment)
 settleRewards(t,payment,start-1)
 assert.equal(t.rewardCents,0)
 settleRewards(t,{...payment,rewardProcessed:false},Date.UTC(2027,2,31))
 assert.equal(t.rewardCents,0)
 const renewal={...payment,rewardProcessed:false}
 settleRewards(t,renewal,payment.until)
 settleRewards(t,renewal,payment.until)
 assert.equal(t.rewardCents,12)
 settleRewards(t,{...payment,rewardProcessed:false},payment.until+1)
 assert.equal(t.rewardCents,24)
 request(t,c,{code:'Pro',redeem:true},admin,token)
 const order=t.orders[0]
 assert.equal(order.usd,6.96)
 assert.equal(t.rewardCents,24)
 order.status='Approved'
 settleRewards(t,order,payment.until+2)
 assert.equal(t.rewardCents,14)
})
