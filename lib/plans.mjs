export const plans={
 Starter:{price:8000,usd:5.76,seats:1,events:3,players:20,scans:30},
 Pro:{price:10000,usd:7.20,seats:3,events:10,players:50,scans:150},
 Premium:{price:15000,usd:10.81,seats:5,events:Infinity,players:Infinity,scans:Infinity}
}
export const extras={
 seat:['Additional admin seat',1500,'month'],
 players:['20 more players',2000,'month'],
 event:['Additional competition',1500,'month'],
 scans:['100 screenshot scans',1000,'pack'],
 domain:['Custom domain setup',10000,'once'],
 setup:['Community setup assistance',5000,'once']
}
export function tenant(slug,name,seed={}){
 const {settings=[{id:'1',name,season:'Season 01',rules:'Win 3 points, draw 1. Goal difference, then goals scored.'}],teams=[],matches=[],reports=[],accounts=[],news=[]}=seed
 const penalties=Object.fromEntries(teams.map(a=>[a.id,{penalty:a.penalty,reason:a.reason}]))
 return {slug,name,teams,accounts,news,orders:[],usage:{},events:[{id:'first',title:settings[0].season,settings,matches,reports,penalties}]}
}
export function caps(t,selected,available=plans){
 const current=t.orders.filter(o=>o.status==='Approved'&&o.until>Date.now())
 const sub=current.find(o=>Object.hasOwn(plans,o.code))
 const plan=selected||t.manualPlan||sub?.code||'Starter',base=available[plan]
 const count=code=>current.filter(o=>o.code===code).length
 const month=new Date().toISOString().slice(0,7)
 const seats=base.seats+count('seat'),events=base.events+count('event')
 const players=base.players+20*count('players')
 const scans=base.scans
 const used=t.usage[month]||0
 const credits=t.orders.filter(o=>o.code==='scans'&&o.status==='Approved').length*100-(t.spent||0)
 return {plan,cycle:sub?.cycle,until:sub?.until,month,used,credits,seats,events,players,scans,active:t.events.filter(e=>!e.closed).length,admins:t.accounts.filter(a=>a.role!=='User'&&a.active).length,roster:t.teams.length,remaining:Math.max(0,scans-used)+credits}
}
export function report(t){
 return t.events.map(e=>{
 const played=e.matches.filter(m=>m.a!=='')
 const goals=played.reduce((s,m)=>s+m.a+m.b,0)
 return {title:e.title,total:e.matches.length,played:played.length,goals,draws:played.filter(m=>m.a===m.b).length,home:played.filter(m=>m.a>m.b).length,disputes:e.reports.filter(r=>r.objection).length,verified:e.reports.filter(r=>r.check?.startsWith('Score matched')).length,confirmed:e.reports.filter(r=>r.status==='Confirmed').length}
 })
}
export const annual=v=>Math.round(v*12*85)/100
export function usdFor(amount){
 return ({500:0.36,1350:0.97,2640:1.90,5100:3.67,3000:2.15,5000:3.58,10000:7.16,51000:36.52,102000:73.03})[amount]??Number((amount/1396.96).toFixed(2))
}
export function billing(t,code,user,token,yearly=false){
 const plan=Object.hasOwn(plans,code),extra=Object.hasOwn(extras,code)
 if((!plan&&!extra)||code==='Starter')return 'Unknown product.'
 if(t.orders.some(o=>o.status==='Pending'&&(o.code===code||plan&&Object.hasOwn(plans,o.code))))return 'A request is already pending.'
 const [label,amount,cycle]=plan?[code,yearly?annual(plans[code].price):plans[code].price,yearly?'year':'month']:extras[code]
 if(cycle==='once'&&t.orders.some(o=>o.code===code&&o.status==='Approved'))return 'Already ordered.'
 t.orders.unshift({id:token(),code,label,amount,cycle,by:user.name,at:Date.now(),status:'Pending'})
}
export function decide(t,item){
 const o=t.orders.find(x=>x.id===item.id&&x.status==='Pending')
 if(!o)return 'Request unavailable.'
 if(item.reject){o.status='Declined';return}
 const ref=String(item.ref||'').trim()
 if(!ref||ref.length>100)return 'Record a payment reference.'
 const now=Date.now()
 let start=now
 if(o.code==='playerStats'){
 for(const old of t.orders.filter(x=>x.code==='playerStats'&&x.member===o.member&&x.status==='Approved'&&x.until>now)){
 start=Math.max(start,old.until);old.until=now
 }}
 if(Object.hasOwn(plans,o.code)){
 start=Math.max(now,t.trialEnd||0)
 t.manualPlan=o.code
 for(const old of t.orders.filter(x=>Object.hasOwn(plans,x.code)&&x.until>now)){
 if(old.code===o.code)start=Math.max(start,old.until)
 else old.until=now
 }}
 if(['month','quarter','half','year'].includes(o.cycle)){
 const end=new Date(start),day=end.getUTCDate()
 end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+({month:1,quarter:3,half:6,year:12}[o.cycle]))
 end.setUTCDate(Math.min(day,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()))
 o.until=end.getTime()
 }
 Object.assign(o,{starts:start,ref,status:'Approved',paid:now})
}
