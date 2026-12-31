import {plans,annual} from './plans.mjs'
export const defaults={StarterSeats:1,StarterEvents:3,StarterPlayers:20,StarterScans:30,ProSeats:3,ProEvents:10,ProPlayers:50,ProScans:150,PremiumSeats:5,PremiumEvents:0,PremiumPlayers:0,PremiumScans:0,trial:60,Starter:5.76,Pro:7.20,Premium:10.81,unit:0.01,limit:100,prepaid:true,postpaid:true,annual:true,instructions:'Contact Arena support for payment instructions.',reports:'Pro',messages:'Pro',history:'Pro'}
const names=Object.keys(plans)
export function configure(input){
 const config={}
 for(const [key,value] of Object.entries(defaults)){
 const v=input[key]
 if(typeof value==='boolean')config[key]=v===true||v==='on'
 else if(typeof value==='number'){
 if(/(Seats|Players|Scans|Events)$/.test(key)){
 if(!/^\d{1,5}$/.test(String(v))||(+v===0&&(!key.startsWith('Premium')||key.endsWith('Seats'))))return
 config[key]=Number(v);continue
 }
 if(!/^\d{1,5}(\.\d{1,2})?$/.test(String(v))||+v<=0)return
 if(['limit','trial'].includes(key)&&(!Number.isInteger(+v)||+v>(key==='trial'?365:10000)))return
 config[key]=Number(v)
 }else if(key==='instructions')config[key]=String(v||'').trim().slice(0,500)
 else if(names.includes(v))config[key]=v
 else return
 }
 for(const k of ['Seats','Events','Players','Scans'])if(config['Starter'+k]>config['Pro'+k]||config['Pro'+k]>(config['Premium'+k]||Infinity))return
 if(config.Starter>config.Pro||config.Pro>config.Premium)return
 return config
}
export function startTrial(t,c,now=Date.now()){
 t.trialEnd??=now+c.trial*86400000
}
export function status(t,c,now=Date.now()){
 const subscription=t.orders.find(x=>names.includes(x.code)&&x.status==='Approved'&&x.until>now)
 const trial=t.trialEnd>now
 let state=trial?'Trial':subscription?'Subscribed':'Friendlies only'
 let plan=trial?t.manualPlan||subscription?.code||'Starter':subscription?.assigned||subscription?.code||t.manualPlan||'Starter'
 const month=new Date(now).toISOString().slice(0,7)
 const metered=t.orders.filter(x=>x.code==='usage'&&x.month===month)
 const used=metered.reduce((n,x)=>n+x.units,0)
 const outstanding=t.orders.filter(x=>x.code==='usage'&&x.status==='Pending')
 const overdue=outstanding.some(x=>x.month<month)
 const available=t.postpaidApproved&&t.paygo==="postpaid"&&c.postpaid&&t.meterRate===c.unit&&!overdue?Math.max(0,Math.min(c.limit,t.meterLimit||0)-used):0
 const credits=t.orders.filter(o=>o.code==='scans'&&o.status==='Approved').length*100-(t.spent||0)
 const metering=!trial&&!subscription&&!!t.paygo
 if(metering){
 plan='Starter'
 if((!overdue||t.uploadControl==='allow')&&(credits>0||available>0||t.paidUsageMonth===month))state='Pay as you go'
 }
 return {loyalty:t.rewardCents||0,eligible:qualifiedAt(t,now),blocked:t.uploadControl==='block'||(overdue&&t.uploadControl!=='allow'),unassigned:unassigned(t),approved:!!t.postpaidApproved,metering,mode:t.paygo||'monthly',credits,state,plan,trialEnd:t.trialEnd,until:subscription?.until||t.trialEnd,locked:state==="Friendlies only",used,available,overdue,enabled:!!t.meterLimit&&t.meterRate===c.unit&&c.postpaid,cap:Math.min(t.meterLimit||0,c.limit),due:outstanding.reduce((n,o)=>n+o.usd,0),features:Object.fromEntries(['reports','messages','history'].map(k=>[k,names.indexOf(plan)>=names.indexOf(c[k])]))}
}
export function consume(t,c,token,month,player){
 t.paidUsageMonth=month
 const current=t.orders.find(o=>o.code==='usage'&&o.month===month&&o.status==='Pending'&&o.rate===c.unit)
 const line=current||{id:token(),at:Date.now(),by:'Arena meter',code:'usage',method:'Manual',currency:'USD',cycle:'usage',status:'Pending',rate:c.unit,units:0,month}
 if(!current)t.orders.unshift(line)
 line.players??={}
 line.players[player]=(line.players[player]||0)+1
 line.units++
 line.label=month+' · '+line.units+' extra scans'
 line.usd=Number((line.rate*line.units).toFixed(2))
}
export function request(t,c,item,me,token){
 if(item.mode==='meter'){
 if(!['monthly','prepaid','postpaid'].includes(item.model))return 'Invalid choice.'
 if(item.model==='monthly'){

 t.paygo=null;delete t.meterLimit;return
 }
 if(item.model==='prepaid'&&!c.prepaid&&!status(t,c).credits)return 'Prepaid is disabled.'
 const cap=item.model==='postpaid'?item.cap:0
 if(item.accepted!=='on'||typeof item.signature!=='string'||item.signature.trim().length<3||item.signature.length>90||item.agreement!==terms(t,c,item.model,cap))return 'Read and sign the current agreement.'
 ;(t.agreements??=[]).unshift({text:item.agreement,signature:item.signature.trim(),at:Date.now(),name:me.name,email:me.email,id:me.id})
 if(item.model==='prepaid'){t.paygo='prepaid';delete t.meterLimit;return}
 t.paygo='postpaid'
 if(!c.postpaid||!t.postpaidApproved||!Number.isInteger(item.cap)||item.cap<1||item.cap>c.limit||item.rate!==c.unit)return 'Check your usage limit and price.'
 t.meterLimit=item.cap;t.meterRate=c.unit
 return
 }
 if(item.mode==='cancel'){
 const o=t.orders.find(x=>x.id===item.id&&x.status==='Pending'&&x.currency==='USD'&&x.code!=='usage')
 if(!o)return 'Cannot cancel this order.'
 o.status='Cancelled';return
 }
 const pack=item.code==='scans'
 if(pack?!c.prepaid:!names.includes(item.code))return 'Unavailable product.'
 const pending=t.orders.filter(o=>o.status==='Pending'&&(o.code==='scans'||names.includes(o.code)))
 if(pending.length>=2)return 'Two requests are pending. Resolve or cancel one first.'
 if(pending.some(o=>o.code===item.code&&(pack||o.cycle===(item.cycle==='year'?'year':'month'))))return 'This request is already pending.'
 const yearly=!pack&&item.cycle==='year'
 if(yearly&&!c.annual)return 'Annual plans are unavailable.'
 const usd=pack?Number((100*c.unit).toFixed(2)):yearly?annual(c[item.code]):c[item.code]
 const remaining=Math.max(0,(t.rewardCents||0)-pending.reduce((n,o)=>n+(o.redeemed||0),0))
 const redeemed=!pack&&!yearly&&item.redeem===true?Math.min(remaining,Math.round(usd*100)):0
 t.orders.unshift({redeemed,id:token(),at:Date.now(),by:me.name,code:item.code,label:pack?'100 prepaid scans':item.code,method:'Manual',status:'Pending',currency:'USD',cycle:pack?'pack':yearly?'year':'month',usd:Number((usd-redeemed/100).toFixed(2))})
}

export function terms(t,c,mode,cap){
 return 'Arena usage agreement v1 · '+t.name+' ('+t.slug+'). I am authorised to bind this community. After the trial or paid term, pay-as-you-go replaces monthly fees with Starter limits. Each successful screenshot scan, even if the result is never submitted, uses one allocated prepaid credit first. Failed scans and manual entries are free. '+(mode==='postpaid'?'I accept postpaid charges of USD '+c.unit.toFixed(2)+' per scan for individually authorised players after their credits run out, up to '+cap+' postpaid scans (USD '+(cap*c.unit).toFixed(2)+') per UTC calendar month. Payment is due by month end. Unpaid bills restrict uploads. Credits allocated to the same player in either of the next two calendar months clear their overdue units first. Older balances require manual settlement. ':'Prepaid only. No credit means no scan. ')+'Breaches may result in restricted uploads. Changing modes does not cancel outstanding charges. Contact support for disputes.'
}
export function unassigned(t){
 return t.orders.filter(o=>o.code==='scans'&&o.status==='Approved').length*100-(t.spent||0)-t.accounts.reduce((s,a)=>s+(a.scanCredits||0),0)
}
export function allocate(t,item,now=Date.now()){
 const a=t.accounts.find(x=>x.id===item.id&&x.role==='User')
 const amount=item.credits
 if(!a||!Number.isInteger(amount)||amount<0||amount>unassigned(t))return 'Check the available credit balance.'
 let left=amount
 const stamp=new Date(now),month=stamp.getUTCFullYear()*12+stamp.getUTCMonth()+1
 for(const o of [...t.orders].reverse()){
 if(o.code!=='usage'||o.status!=='Pending'||!left)continue
 const [year,m]=o.month.split('-').map(Number),age=month-year*12-m
 if(age<1||age>2)continue
 const paid=Math.min(left,o.players?.[a.id]||0)
 if(!paid)continue
 left-=paid;o.players[a.id]-=paid
 t.spent=(t.spent||0)+paid
 o.offset=(o.offset||0)+paid
 o.usd=Number(((o.units-o.offset)*o.rate).toFixed(2))
 if(!o.usd){o.status='Credited';o.paid=now}
 }
 a.scanCredits=(a.scanCredits||0)+left
 a.canPostpay=item.postpay===true
 a.holdUploads=item.hold===true
}
export function debit(t,c,token,month,person,balance){
 if(person.scanCredits>0){person.scanCredits--;t.spent=(t.spent||0)+1;t.paidUsageMonth=month}
 else if(person.canPostpay&&balance.available>0)consume(t,c,token,month,person.id)
 else return 'No allocated scan credits or authorised postpaid allowance.'
}

export function qualifiedAt(t,now=Date.now()){
 const paid=t.orders.filter(o=>names.includes(o.code)&&o.status==='Approved'&&o.starts&&o.until>o.starts&&o.starts<=now).sort((a,b)=>a.starts-b.starts)
 if(!paid.length)return null
 const date=new Date(paid[0].starts),day=date.getUTCDate()
 date.setUTCDate(1)
 date.setUTCMonth(date.getUTCMonth()+3)
 date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()))
 let remaining=+date-paid[0].starts,end=0
 for(const o of paid){
 const start=Math.max(o.starts,end)
 if(o.until<=start)continue
 if(o.until-start>=remaining)return start+remaining
 remaining-=o.until-start;end=o.until
 }
 return end>=now?end+remaining:null
}
export function settleRewards(t,o,now=Date.now()){
 if(o.cycle!=='month'||!names.includes(o.code)||o.status!=='Approved'||o.rewardProcessed)return
 o.rewardProcessed=true
 t.rewardCents=(t.rewardCents||0)-(o.redeemed||0)
 const eligible=qualifiedAt(t,now)
 if(eligible&&now>=eligible){
 o.earned=Math.round(o.usd*2)
 t.rewardCents+=o.earned
 }
}
