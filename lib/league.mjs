import {tenantActivity,tenantAwardCandidates,awardPlan,applyResultChange,changePenalty} from './tenant-governance.mjs'
import {networkLeaderboard,yearlyAwards,coopScheduleOverview,advanceWithoutCoop,currentYear,validYear} from './network-leaderboard.mjs'
import {newSetupInvite,validSetupInvite} from './setup-invite.mjs'
import {rosterIds,containsPlayer,playerSide,validateRoster,approvalsRequired,approvalsFor,approveResult,tenantAddress} from './coop-match.mjs'
import {scanCoop,validateCoopPlayers,aggregateCoop} from './coop-ocr.mjs'
import {validateApplication} from './admin-application.mjs'
import {defaults,configure,startTrial,status as billingState,request as orderRequest,allocate,debit,settleRewards} from './commerce.mjs'
import {arcade,boards} from '../lib/arcade.mjs'
import decodePhoto from '../lib/jpg/lib/decoder.js'
import {leaders,lineup} from '../lib/leaders.mjs'
import {quote} from '../lib/currency.mjs'
import {annual,usdFor} from '../lib/plans.mjs'
import {assist} from '../lib/assist.mjs'
import {schedule,advance,duration} from '../lib/competition.mjs'
import {plans,extras,tenant,caps,report,billing,decide} from '../lib/plans.mjs'
import {randomBytes,createHash,randomInt,createHmac,scrypt,timingSafeEqual} from 'node:crypto'
import {scan} from '../lib/ocr.mjs'
import {trialNotices} from './trial.mjs'
const token=()=>randomBytes(24).toString('hex')
const divisionNames=t=>Number.isInteger(t.divisionCount)&&t.divisionCount>=1&&t.divisionCount<=4?['Division A','Division B','Division C','Division D'].slice(0,t.divisionCount):['Elite','Base']
const secret=process.env.WNGN_ADMIN_KEY?.trim()
import {store as db} from './store.mjs'
const ownerName=process.env.HIGHCLOUD_OWNER_USERNAME?.trim()
const ownerPassword=process.env.HIGHCLOUD_OWNER_PASSWORD
const equal=(x,y)=>timingSafeEqual(Buffer.from(hash(x)),Buffer.from(hash(y)))
function derive(password,salt){
 return new Promise((resolve,reject)=>scrypt(password,salt,32,{N:32768,r:8,p:3,maxmem:67108864},(e,b)=>e?reject(e):resolve(b.toString('hex'))))
}
async function changePassword(a,password){
 a.salt=token()
 a.passHash=await derive(password,a.salt)
 delete a.otp
 delete a.setupInvite
}
const strong=v=>typeof v==='string'&&v.length>=12&&v.length<=128
const ownerEmail=String(process.env.HIGHCLOUD_OWNER_EMAIL||'').trim().toLowerCase()
const ownerPhone=process.env.HIGHCLOUD_OWNER_PHONE
const ownerCountry=process.env.HIGHCLOUD_OWNER_COUNTRY
const usernameOf=v=>String(v||'').trim().toLowerCase()
const validPhone=(phone,country)=>/^\+[1-9]\d{6,14}$/.test(phone)&&/^[A-Z]{2}$/.test(country)
const emailId=v=>cleanEmail(v).replace(/@googlemail\.com$/,'@gmail.com').replace(/^([^@]+)@gmail\.com$/,(_,name)=>name.split('+')[0].replaceAll('.','')+'@gmail.com')
const sms=async(phone,country,code)=>{
 const {TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:auth,TWILIO_VERIFY_SERVICE_SID:service}=process.env
 if(!sid||!auth||!service)throw Error('SMS unavailable')
 const headers={Authorization:'Basic '+Buffer.from(sid+':'+auth).toString('base64')}
 if(!code){
 const r=await fetch('https://lookups.twilio.com/v2/PhoneNumbers/'+encodeURIComponent(phone),{headers,signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error('Lookup failed')
 const info=await r.json()
 if(!info.valid||info.country_code!==country||info.phone_number!==phone)return false
 }
 const r=await fetch('https://verify.twilio.com/v2/Services/'+service+'/'+(code?'VerificationCheck':'Verifications'),{headers,method:'POST',body:new URLSearchParams(code?{To:phone,Code:code}:{To:phone,Channel:'sms'}),signal:AbortSignal.timeout(10000)})
 return r.ok&&(await r.json()).status===(code?'approved':'pending')
}
const hash=value=>createHash('sha256').update(value).digest('hex')
const mailReady=()=>Boolean(process.env.RESEND_API_KEY&&process.env.HIGHCLOUD_FROM)
const cleanEmail=v=>String(v||'').trim().toLowerCase()
const validEmail=v=>v.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v)
const signature=(slug,a,code)=>createHmac('sha256',secret).update(JSON.stringify([slug,a.id,a.role,a.email,a.digest,code])).digest('hex')
function issue(t,a){
 const code=String(randomInt(100000,1000000))
 a.otp={hash:signature(t.slug,a,code),at:Date.now(),tries:0}
 return {to:a.email,slug:t.slug,code,mode:a.role==='User'?'Join your league':'the admin padlock'}
}
async function deliver({to,slug,code,mode}){
 try{
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({from:process.env.HIGHCLOUD_FROM,to:[to],subject:'Your HighCloudInc Arena sign-in code',text:'Your one-time code for '+slug+' is '+code+'. It expires in 10 minutes. On the homepage choose Forgot password in the sign-in form. Enter your email and this code. Never share your code. If you did not expect this message, ignore it.'})})
 return r.ok
 }catch{return false}
}
async function sendSetupMessage(msg){
 try{
 const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({from:process.env.HIGHCLOUD_FROM,to:[msg.to],subject:msg.subject,text:msg.text})})
 return response.ok
 }catch{return false}
}
const safe=({lastScan,round,photo,profile,verified,digest,otp,setupInvite,salt,passHash,...rest})=>rest
const involved=containsPlayer
const beneficiaryForReport=(next,m,me,item,admin)=>admin?next.accounts.find(a=>a.id===item.onBehalf&&involved(m,a)):me

export default async function handler(req,res){
const local=!process.env.RENDER&&process.env.NODE_ENV!=='production'
const send=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v))}
try{
if(!secret||secret.length<32)return send('Configure database and admin environment variables.',503)
const route=new URL(req.url,'https://localhost').searchParams.get('route')||''
res.setHeader('Cache-Control','no-store')
res.setHeader('Cross-Origin-Resource-Policy','same-origin')
res.setHeader('Referrer-Policy','no-referrer')
res.setHeader('X-Content-Type-Options','nosniff')
if(req.headers['sec-fetch-site']==='cross-site'){res.statusCode=403;return res.end(JSON.stringify('Denied'))}
res.setHeader('X-Content-Type-Options','nosniff')
res.setHeader('X-Frame-Options','DENY')
let body=''
if(req.method==='POST'){
if(req.headers['content-type']!=='application/json'||req.headers.origin!==(local?'http://':'https://')+req.headers.host)return send('Denied',403)
if(req.body!==undefined)body=typeof req.body==='string'?req.body:JSON.stringify(req.body)
else {req.setEncoding('utf8')
for await(const part of req){body+=part;if(body.length>4050000)return send('Use an image under 2 MB.',413)}
}
if(body.length>4050000)return send('Too large',413)}
const [{state}]=await db('wngn_league?id=eq.1&select=state')
const world=state.tenants?state:{version:state.version,tenants:[tenant('wngn','WNGN',state)]}
const owner=world.ownerAuth??={id:'root',name:'HighCloudInc Arena',role:'Super Admin',temporary:true}
owner.email=ownerEmail;owner.name='HighCloudInc Arena'
const config={...defaults,...world.billingConfig}
const planList=Object.fromEntries(Object.entries(plans).map(([name,p])=>[name,{...p,usd:config[name],seats:config[name+'Seats'],players:config[name+'Players']||Infinity,events:config[name+'Events']||Infinity,scans:config[name+'Scans']||Infinity}]))
const prefs=world.home||{copy:{},chat:true,clips:true,accent:'#2454e4'}
if(route==='/home'&&req.method==='GET')return send({...prefs,pricing:{...config,instructions:undefined}})
const params=new URL(req.url,'https://localhost').searchParams
if(!local&&(!validEmail(ownerEmail)||!validPhone(ownerPhone,ownerCountry)||!ownerName||!strong(ownerPassword)))return send('Configure platform owner details.',503)
if(route==='/communities'&&req.method==='GET')return send(world.tenants.map(x=>({slug:x.slug,name:x.name,played:billingState(x,config).locked?0:x.events.filter(e=>!e.closed).reduce((s,e)=>s+e.matches.filter(m=>['League','Qualifier'].includes(m.stage)&&m.a!=='').length,0)})).sort((a,b)=>b.played-a.played))
if(route==='/methods'&&req.method==='GET')return send({email:mailReady()})
const loginInput=req.method==='POST'?JSON.parse(body):{}
const whoMail=cleanEmail(loginInput.email)
const deputyLogin=!!world.deputy&&world.deputy.email===whoMail
const staffEntry=route==='/staff'||route==='/join'&&(whoMail===ownerEmail||deputyLogin||world.tenants.some(t=>t.accounts.some(a=>a.email===whoMail&&a.role!=='User')))
const joining=(route==='/join'||staffEntry)&&req.method==='POST'
const byCode=route==='/verify-code'&&req.method==='POST'
const requestCode=route==='/email-code'&&req.method==='POST'
const isOwner=staffEntry&&joining&&(whoMail===ownerEmail||deputyLogin)
const username=usernameOf(loginInput.username)
const matches=a=>a.active&&!!a.email&&a.email===cleanEmail(loginInput.email)
const publicForm=['/signup','/contact','/newsletter'].includes(route)&&req.method==='POST'
async function limit(group,id,maximum,seconds){
 return await db('rpc/hc_limit','POST',{bucket:hash(group+id),maximum,seconds})
}
if(route==='/setup-account'&&req.method==='POST'){
 const email=cleanEmail(loginInput.email),code=String(loginInput.setupToken||'')
 if(!await limit('setup-ip',req.ip,30,600)||!await limit('setup-email',email,10,600))return send('Too many attempts. Try again later.',429)
 if(!validEmail(email)||!strong(loginInput.newPassword))return send('Enter your email and a password of 12–128 characters.',400)
 const league=world.tenants.find(t=>!t.disabled&&t.accounts.some(a=>a.active&&a.email===email))
 const account=league?.accounts.find(a=>a.active&&a.email===email)||((world.deputy?.email===email)?world.deputy:null)
 if(!validSetupInvite(account,code))return send('Invalid or expired setup link. Contact your administrator for a new link.',403)
 await changePassword(account,loginInput.newPassword)
 account.temporary=false;delete account.temporaryUntil;delete account.verified
 if(!await saveCode())return send('Account changed. Please try again.',409)
 await db('wngn_sessions?account=eq.'+account.id,'DELETE')
 return send({reset:true})
}
if(publicForm||joining||isOwner||requestCode||byCode){
 const ip=req.ip
 if(!await limit(publicForm?'form-ip':'login-ip',ip,publicForm?10:60,600)||!await limit(publicForm?'form-email':'login-email',cleanEmail(loginInput.email),publicForm?3:16,600))return send('Too many requests. Try again later.',429)
}
const visitors=world.visitors??=[]
const inbox=world.inbox??=[]
const reservations=req.method==='POST'&&['/signup','/account','/platform'].includes(route)?await db('rpc/reservations'):[]
const reserved=reservations.flatMap(x=>x.value.accounts||[])
{
const email=cleanEmail(loginInput.email)
const guest=visitors.find(v=>v.email===email)
const taken=v=>[...reserved,...world.tenants.flatMap(t=>t.accounts),...visitors,owner,world.deputy].filter(Boolean).some(x=>emailId(x.email)===emailId(v.email)||x.phone===v.phone||x.username===v.username||v.phone===ownerPhone||v.username===usernameOf(ownerName))
if(publicForm){
 const val=k=>String(loginInput[k]||'').trim()
 if(!validEmail(email)||email.length>254||loginInput.confirmed!==true)return send('Confirm a valid email address.',400)
 if(route==='/signup'){
 const person={id:token(),email,name:val('name'),phone:val('phone'),country:val('country').toUpperCase(),username:usernameOf(loginInput.username),teamName:val('teamName'),at:Date.now()}
 if(!strong(loginInput.password)||!validPhone(person.phone,person.country)||!/^[-a-z0-9._]{3,32}$/.test(person.username)||!person.name||!person.teamName||person.name.length>60||person.teamName.length>70||taken(person))return send('Check your details. Use a unique email, username and phone, and a password of 12–128 characters.',400)
 if(visitors.length>=500)return send('Registration is full. Contact support.',409)
 await changePassword(person,loginInput.password)
 visitors.push(person)
 }else{
 const entry={id:token(),at:Date.now(),email,kind:route.slice(1),status:'Pending'}
 if(route==='/contact'){
 const {name,community,platform,url,message,phone}=Object.fromEntries(['name','community','platform','url','message','phone'].map(k=>[k,val(k)]))
 let link
 try{link=new URL(url)}catch{}
 if(!link||link.protocol!=='https:'||link.username||link.password||url.length>350||!/^\+[1-9]\d{6,14}$/.test(phone)||[name,community,platform].some(x=>x.length<2||x.length>90)||message.length<25||message.length>1500||loginInput.authorized!=='on')return send('Provide your community details, public HTTPS URL, international phone and verification statement.',400)
 const verification=validateApplication(loginInput,{email,phone,url,inbox,validEmail,emailId,cleanEmail})
 if(verification.error)return send(verification.error,400)
 if(verification.duplicate)return send({sent:true})
 Object.assign(entry,{name,community,platform,url,message,phone,...verification.fields})
 }
 if(inbox.some(x=>x.kind===entry.kind&&x.email===email&&x.status!=='Declined'))return send({sent:true})
 if(inbox.length>=2500)return send('Inbox full. Please contact support.',409)
 inbox.unshift(entry)
 }
 return await saveCode()?send({sent:true}):send('Please try again.',409)
}
const visitorBinding=v=>hash(JSON.stringify([secret,v.id,v.passHash]))
if(joining&&guest&&route==='/join'){
 if(!strong(loginInput.password)||!equal(await derive(loginInput.password,guest.salt),guest.passHash))return send('Check your email and password.',403)
 const s=token()
 await db('wngn_sessions','POST',{token:hash(s),account:guest.id,binding:visitorBinding(guest),expires:Date.now()+604800000})
 res.setHeader('Set-Cookie','hc_wait='+s+(local?'':'; Secure')+'; HttpOnly; SameSite=Strict; Max-Age=604800; Path=/')
 return send({waiting:true})
}
if(route==='/waiting'){
 const key=req.headers.cookie?.match(/(?:^|;\s*)hc_wait=([a-f0-9]{48})(?:;|$)/)?.[1]
 const session=key&&(await db('wngn_sessions?token=eq.'+hash(key)))[0]
 const person=visitors.find(x=>x.id===session?.account)
 if(!person||session.expires<=Date.now()||!equal(session.binding,visitorBinding(person)))return send('Sign in again to access your membership.',401)
 const list=world.tenants.map(x=>({name:x.name,slug:x.slug,status:x.requests?.find(r=>r.by===person.id)?.decision||'Available'}))
 if(req.method==='GET')return send({name:person.name,list})
 if(loginInput.logout){await db('wngn_sessions?token=eq.'+hash(key),'DELETE');return send(true)}
 const dest=world.tenants.find(x=>x.slug===loginInput.slug)
 if(!dest||list.some(x=>x.status==='Pending')||dest.requests?.some(x=>x.by===person.id))return send('You can have one pending request. Choose a new league after a decline.',409)
 ;(dest.requests??=[]).unshift({id:token(),at:Date.now(),by:person.id,name:person.name,source:'New player',guest:true,team:person.teamName,text:String(loginInput.message||'').trim().slice(0,500),decision:'Pending'})
 return await saveCode()?send(true):send('Please retry.',409)
}
}







const requestedSlug=joining?world.tenants.find(x=>x.accounts.some(matches))?.slug:params.get('tenant')||'wngn'
if(joining&&!isOwner&&loginInput.expected&&requestedSlug!==loginInput.expected)return send('Check your details and league.',403)
const t=isOwner||(!joining&&!byCode&&!requestCode&&params.has('console'))?(world.tenants[0]||tenant('console','Platform')):world.tenants.find(x=>x.slug===requestedSlug)
if(!t)return joining?send('Check your email and password.',403):send('Community not found.',404)
if(route==='/standings'&&req.method==='GET'){
 if(billingState(t,config).locked)return send({name:t.name,slug:t.slug,tables:[]})
 const featured=t.events.find(e=>!e.closed&&e.id===t.featured)||t.events.find(e=>!e.closed)
 const tables=(featured?[featured]:[]).map(e=>{
 const teams=t.teams.filter(x=>!e.entries||e.entries.includes(x.id)).map(({name,id,division})=>({name,id,division,p:0,w:0,d:0,l:0,gd:0,gf:0,pts:-(e.penalties?.[id]?.penalty||0)}))
 const byId=new Map(teams.map(x=>[x.id,x]))
 for(const m of e.matches)if(['League','Qualifier'].includes(m.stage)&&m.a!=='')for(const [id,a,b] of [[m.home,+m.a,+m.b],[m.away,+m.b,+m.a]]){
 const x=byId.get(id);if(!x)continue
 x.p++;x.gd+=a-b;x.gf+=a
 if(a>b){x.w++;x.pts+=3}else if(a===b){x.d++;x.pts++}else x.l++
 }
 return {title:e.title,format:e.format,rows:teams.sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf).map(({id,...row})=>row)}
 })
 return send({name:t.name,slug:t.slug,tables})
}
const balance=billingState(t,config)
const limits=caps(t,balance.plan,planList),paid=balance.features.reports
let verified=null,invitation=null
async function saveCode(){
 const previous=world.version++
 return db('rpc/wngn_save','POST',{previous,payload:world,evidence:{},clear_old:false})
}
if(requestCode||byCode){
 if(!mailReady())return send('Email delivery is unavailable. Contact your admin.',503)
 const email=cleanEmail(loginInput.email)
 const a=email===ownerEmail?owner:world.tenants.flatMap(x=>x.accounts).find(matches)
 if(requestCode){
 if(a&&validEmail(email)&&(!a.otp||Date.now()-a.otp.at>=60000)){
 const msg=issue(a===owner?{slug:"HighCloudInc Arena"}:world.tenants.find(x=>x.accounts.includes(a)),a)
 if(await saveCode())await deliver(msg)
 }
 return send({sent:true})
 }
 const reject=()=>send('Invalid or expired code. Request another code.',403)
 if(!a?.otp||a.otp.tries>=5||Date.now()-a.otp.at>600000)return reject()
 const correct=equal(signature(a===owner?"HighCloudInc Arena":world.tenants.find(x=>x.accounts.includes(a)).slug,a,String(loginInput.code||'').trim()),a.otp.hash)
 if(correct){
 if(!strong(loginInput.newPassword))return send('Choose a password of 12 to 128 characters.',400)
 await changePassword(a,loginInput.newPassword)
 a.temporary=false;delete a.temporaryUntil;delete a.verified;if(a===owner)delete world.ownerVerified
}
 else a.otp.tries++
 if(!await saveCode()||!correct)return reject()
 return send({reset:true})
}
const active=t.events.filter(e=>!e.closed)
const past=t.events.filter(e=>e.closed).sort((a,b)=>b.closed-a.closed)
const event=t.events.find(e=>e.id===params.get('event'))||active[0]||past[0]


const roster=t.teams.map(a=>({...a,...(event.penalties?.[a.id]||{penalty:0,reason:''})}))
const data={version:world.version,accounts:t.accounts,teams:event.snapshot||roster,news:t.news,matches:event.matches,reports:event.reports,settings:[{...event.settings[0],name:t.name,season:event.title}]}
const consoleMode=isOwner||(!joining&&!byCode&&!requestCode&&params.has('console'))
const managing=!joining&&!byCode&&!requestCode&&params.has('manage')
const cookieName=consoleMode||managing?'hc_platform':'hc_league_'+t.slug
const sid=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)
const session=/^[a-f0-9]{48}$/.test(sid||'')?(await db('wngn_sessions?token=eq.'+hash(sid)))[0]:null
const candidate=consoleMode||managing?(session?.account==='root'?owner:world.deputy&&session?.account===world.deputy.id?world.deputy:null):t.accounts.find(a=>a.active&&a.id===session?.account)
const binding=a=>hash(a===owner?JSON.stringify([secret,ownerName,ownerPassword,ownerEmail,ownerPhone,ownerCountry,owner.passHash,"arena-free"]):JSON.stringify(['pilot',secret,a===world.deputy?'platform':t.slug,a.id,a.role,a.email,a.username,a.phone,a.passHash]))
const enabled=candidate?.role!=='Admin'||t.accounts.filter(a=>a.active&&a.role!=='User').indexOf(candidate)<limits.seats
const me=enabled&&candidate&&session.expires>Date.now()&&equal(String(session.binding),binding(candidate))?candidate:null
const platform=me===owner||!!me&&me===world.deputy,root=platform||me?.role==='Super Admin',admin=root||me?.role==='Admin'
if(!me&&route!=='/login'&&!joining&&!byCode)return send({locked:true,name:consoleMode?'HighCloudInc Arena':t.name},401)
// Network results expose only display names and published aggregates, never account credentials or evidence.
if(route==='/leaderboard'&&me){
 const year=Number(req.method==='GET'?(params.get('year')||currentYear()):loginInput.item?.year)
 if(!validYear(year))return send('Choose a valid calendar year.',400)
 const month=Number(req.method==='GET'?(params.get('month')||0):(loginInput.item?.month||0))
 if(!Number.isInteger(month)||month<0||month>12)return send('Choose a valid month.',400)
 const key=month?year+':'+month:String(year)
 const scoped=month?world.tenants.map(t=>({...t,events:t.events.map(e=>({...e,matches:e.matches.filter(m=>m.date?.slice(5,7)===String(month).padStart(2,'0'))}))})):world.tenants
 const board=networkLeaderboard(scoped,year),awards=world.yearlyAwards?.[key]||null
 const ended=month?Date.UTC(year,month,1)<=Date.now():year<currentYear()
 const candidates=yearlyAwards(board,networkLeaderboard(scoped,year-1)).map(a=>month&&a.title==='Arena Ballon d’Or'?{...a,title:'Arena Player of the Month'}:a)
 if(req.method==='GET')return send({...board,month,ended,candidates,awards,currentYear:currentYear()})
 if(req.method!=='POST'||!platform||!consoleMode)return send('Platform owner access required.',403)
 if(!ended)return send('Awards can be published after the selected period ends.',400)
 if(awards)return send('Awards already published for this year.',409)
 if(loginInput.version!==world.version)return send('Refresh before publishing awards.',409)
 if(!candidates.some(a=>a.winners.length))return send('No eligible verified results for this year.',400)
 ;(world.yearlyAwards??={})[key]={year,month,publishedAt:Date.now(),categories:candidates}
 return await saveCode()?send({published:true}):send('Another change was saved. Refresh and retry.',409)
}
if(route==='/tenant-awards'&&me&&!consoleMode){
 const input=req.method==='GET'?Object.fromEntries(params):loginInput.item||{}
 const year=Number(input.year||currentYear()),month=Number(input.month||0),eventId=String(input.competition||'')
 if(!validYear(year)||!Number.isInteger(month)||month<0||month>12||eventId&&!t.events.some(e=>e.id===eventId))return send('Choose a valid award period.',400)
 const key=[year,month,eventId].join(':'),plan=awardPlan(platform?'Premium':limits.plan),published=t.tenantAwards?.[key]||null
 const periodEnded=month?Date.UTC(year,month,1)<=Date.now():year<currentYear()
 const ended=eventId?!!t.events.find(e=>e.id===eventId).closed&&(!month||periodEnded):periodEnded
 const candidates=[...tenantAwardCandidates(t,year,plan,month,eventId),...(plan==='Premium'?(t.customAwardDrafts?.[key]||[]):[])]
 if(req.method==='GET')return send({year,month,competition:eventId,plan,published,candidates,ended,canPublish:admin&&!balance.locked,events:t.events.map(e=>({id:e.id,title:e.title,closed:!!e.closed})),hall:Object.values(t.tenantAwards||{}).map(x=>({year:x.year,month:x.month,competition:x.competition,categories:x.categories,publishedAt:x.publishedAt}))})
 if(req.method!=='POST'||!admin||!platform&&balance.locked)return send('Active tenant admin access required.',403)
 if(loginInput.version!==world.version)return send('Refresh before publishing.',409)
 if(published)return send('Awards already published.',409)
 if(loginInput.type==='custom'){
  if(plan!=='Premium')return send('Custom awards require Premium.',403)
  const title=String(input.title||'').trim(),criterion=String(input.criterion||'').trim(),winner=t.accounts.find(a=>a.id===input.player&&a.role==='User')
  if(!winner||title.length<3||title.length>80||criterion.length<10||criterion.length>400)return send('Select a player, title and documented criterion.',400)
  const drafts=(t.customAwardDrafts??={})[key]??=[]
  if(drafts.length>=20||candidates.some(a=>a.title.toLowerCase()===title.toLowerCase()))return send('Custom category already exists or the limit is reached.',409)
  drafts.push({title,criterion:'Administrator selection: '+criterion,value:null,winners:[{name:winner.name,community:t.name,slug:t.slug}]})
  return await saveCode()?send(true):send('Refresh and retry.',409)
 }
 if(!ended)return send('Awards can be published once after the period closes.',409)
 if(!candidates.some(a=>a.winners.length))return send('No eligible verified results for this period.',400)
 ;(t.tenantAwards??={})[key]={year,month,competition:eventId,publishedAt:Date.now(),publishedBy:me.name,categories:candidates}
 return await saveCode()?send({published:true}):send('Another change was saved. Refresh and retry.',409)
}
if(['/result-change','/discipline'].includes(route)&&me&&!consoleMode){
 if(!admin||!platform&&balance.locked)return send('Active tenant administrator required.',403)
 if(params.get('event')&&params.get('event')!==event.id)return send('Competition not found.',404)
 if(req.method==='GET')return send(route==='/discipline'?(event.disciplineHistory||[]):(event.resultHistory||[]).map(h=>({match:h.match,action:h.action,reason:h.reason,by:h.by,at:h.at,before:{a:h.before.match.a,b:h.before.match.b},after:{a:h.after.match.a,b:h.after.match.b}})))
 if(req.method!=='POST'||loginInput.version!==world.version)return send('Refresh before making this change.',409)
 const item=loginInput.item||{},issue=route==='/discipline'?changePenalty(event,t.teams,item,me):applyResultChange(event,item,me)
 if(issue)return send(issue,400)
 ;(t.alerts??=[]).push({id:token(),by:me.id,at:Date.now(),text:route==='/discipline'?'Competition disciplinary adjustment':'Match result corrected by '+me.name,target:route==='/discipline'?'standings':'match',targetId:item.id,eventId:event.id,all:true})
 t.alerts=t.alerts.slice(-100)
 return await saveCode()?send(true):send('Another change was saved. Refresh and retry.',409)
}
if(route==='/account-review'&&me){
 if(!admin||consoleMode)return send('Open a community as an administrator.',403)
 const eligible=t.accounts.filter(a=>a.id!==me.id&&(a.role==='User'||platform))
 const reviews=t.accountReviews||[]
 if(req.method==='GET'){
  const identity=a=>[emailId(a.email),usernameOf(a.username),String(a.phone||'')]
  const all=world.tenants.flatMap(league=>league.accounts)
  return send(eligible.map(a=>{
   const values=identity(a)
   const possibleDuplicate=all.some(b=>b.id!==a.id&&identity(b).some((v,i)=>v&&v===values[i]))
   return {id:a.id,name:a.name,username:a.username,role:a.role,active:!!a.active,holdUploads:!!a.holdUploads,muted:!!a.muted,rights:a.rights||{},possibleDuplicate,history:reviews.filter(r=>r.account===a.id)}
  }))
 }
 if(req.method!=='POST'||loginInput.version!==world.version)return send('Refresh before reviewing accounts.',409)
 const item=loginInput.item||{},a=eligible.find(a=>a.id===item.id),reason=String(item.reason||'').trim(),decision=item.decision
 if(!a||reason.length<10||reason.length>800||!['flag','clear','restrict','unrestrict','remove-rights','revoke','restore'].includes(decision))return send('Choose an account, decision and documented reason (10–800 characters).',400)
 if(decision==='restrict'){a.holdUploads=true;a.muted=true}
 if(decision==='unrestrict'){a.holdUploads=false;a.muted=false}
 if(decision==='remove-rights')a.rights={records:false,publisher:false,moderator:false,referee:false}
 if(decision==='revoke'){a.active=false;a.reviewRevoked=true;delete a.otp;delete a.setupInvite}
 if(decision==='restore'){a.active=true;delete a.reviewRevoked}
 ;(t.accountReviews??=[]).push({id:token(),account:a.id,decision,reason,by:me.name,at:Date.now()})
 if(!await saveCode())return send('Another change was saved. Refresh and retry.',409)
 if(decision==='revoke'||decision==='restore')await db('wngn_sessions?account=eq.'+a.id,'DELETE')
 return send({reviewed:true})
}
if(route==='/coop-schedule'&&req.method==='GET'){
 if(!platform||!consoleMode)return send('Platform owner access required.',403)
 return send(coopScheduleOverview(world.tenants))
}
if(consoleMode&&!isOwner&&!['/data','/currency','/platform','/login','/logout','/resume'].includes(route))return send('Select a tenant and sign in.',403)
if(route==='/resume'&&req.method==='GET')return send({authenticated:true})
if(!consoleMode&&me&&!['/login','/logout'].includes(route)){
 if(params.get('event')&&params.get('event')!==event.id)return send('Competition not found.',404)
 if(event.closed&&!platform&&!balance.locked&&!balance.features.history&&past.indexOf(event)>=5)return send('Older history requires Pro or Premium.',403)
}
const test=process.env.VERCEL_ENV!=='production'&&process.env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_')===true
const personal=t.playerUsage?.[limits.month]?.[me?.id]||0
if(balance.metering)limits.scans=0
const shared=balance.metering?(me?.scanCredits||0)+(me?.canPostpay?balance.available:0):0
const scanAllowance=(a)=>Math.max(0,limits.scans-(t.playerUsage?.[limits.month]?.[a.id]||0))+(balance.metering?(a.scanCredits||0)+(a.canPostpay?balance.available:0):0)
const allowance=me?.role==='User'?{month:limits.month,used:personal,total:limits.scans,shared,remaining:scanAllowance(me)}:null
const paidTenant=balance.state==='Subscribed'||balance.state==='Pay as you go'&&(t.paidUsageMonth===limits.month||balance.credits>0)||t.orders.some(o=>o.status==='Approved'&&Object.hasOwn(plans,o.code)&&o.until>Date.now())
const office=admin?{community:t.name,agreements:t.agreements||[],limits,plans:planList,extras,test,config,balance,orders:t.orders.filter(o=>o.code!=='playerStats'||platform),analytics:platform||paid||paidTenant?report(t):null}:null
const canStats=platform||admin&&(paid||paidTenant)
const personalOrders=t.orders.filter(o=>o.code==='playerStats'&&o.member===me?.id)
const myRequests=me?.role==='User'?[...personalOrders.map(({id,code,at,label,amount,usd,status,cycle})=>({id,code,at,label,amount,usd,status,cycle})),...(me.accessHistory||[])]:[]
if(me?.recordsRequested)myRequests.push({id:'access',at:me.recordsRequested,label:'Admin access to records',status:'Pending'})
const pendingPlayer=myRequests.filter(x=>x.status==='Pending').length
const personalOrder=personalOrders.find(o=>o.status==='Approved'&&o.until>Date.now())||personalOrders.find(o=>o.status==='Pending')
const subscriber=me?.role==='User'&&personalOrder?.until>Date.now()
const canPlay=me?.role==='User'
const applications=admin?t.requests||[]:world.tenants.flatMap(dest=>(dest.requests||[]).filter(x=>x.by===me?.id).map(x=>({...x,dest:dest.name})))
const chatRows=prefs.chat&&me?(t.chat||[]).filter(x=>x.at>Date.now()-259200000&&x.at>=(platform?0:me.joinedAt??Infinity)):[]
const from=(t.records||[]).filter(row=>{
 const e=t.events.find(ev=>ev.matches.some(m=>m.id===row.match))
 if(!e?.resultHistory?.some(h=>h.match===row.match&&h.action!=='upload'))return true
 const m=e.matches.find(m=>m.id===row.match)
 return m.a!==''&&row.goals===(row.side===1?m.b:m.a)&&row.against===(row.side===1?m.a:m.b)
})
const statsLog=canStats?from:me?.role==='User'&&(subscriber||me?.rights?.records)?from.filter(x=>x.member===me.id):null
const directEnabled=balance.features.messages&&prefs.chat
const members=t.accounts.filter(a=>a.active&&(a.role!=='Admin'||t.accounts.filter(x=>x.active&&x.role!=='User').indexOf(a)<limits.seats))
const live=me&&!platform&&members.includes(me)
if(live&&['/data','/presence','/hub','/report','/billing','/save','/account','/competition','/scan'].includes(route))await db('rpc/activity','POST',{slug:t.slug})
if(me&&!platform&&route==='/personal'&&req.method==='GET'&&!admin)return send({name:me.name,email:me.email,profile:me.profile||{},records:from.filter(x=>x.member===me.id).map(({at,goals,values})=>({at,goals,values})),friendlies:(t.friendlies||[]).filter(f=>f.home===me.id||f.away===me.id).map(f=>({date:f.date,status:f.status,goals:f.home===me.id?f.a:f.b}))})
if(me&&!platform&&balance.locked&&!joining&&!byCode){
 if(!(canPlay&&route==='/arcade')&&!['/data','/billing','/currency','/logout','/assist'].includes(route)&&!(route==='/hub'&&['friendly','follow','support'].includes(loginInput.type))&&!(route==='/competition'&&admin&&loginInput.type==='archive'&&t.orders.some(o=>Object.hasOwn(plans,o.code)&&o.status==='Approved'&&o.starts<=Date.now())))return send('Friendlies only. Open Plans & billing to renew.',402)
}
if(route==='/presence'&&req.method==='POST'){
 const roster=await db('rpc/hc_online','POST',{room:t.slug,person:live?me.id:'',mode:loginInput.away?'away':'online'})
 return send(roster.filter(x=>members.some(a=>a.id===x.member)))
}
if(route==='/events'&&req.method==='GET'){
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'})
 let closed=false
 res.on('close',()=>{closed=true})
 res.write('retry: 1200\ndata: '+world.version+'\n\n')
 try{
 for(let i=0;i<15&&!closed;i++){
 await new Promise(resolve=>setTimeout(resolve,1000))
 if(closed)break
 const [{revision}]=await db('wngn_league?id=eq.1&select=revision')
 if(Number(revision)!==world.version){res.write('data: '+revision+'\n\n');break}
 }
 }catch{}
 return res.end()
}
if(route==='/history'&&req.method==='GET'){
 if(!prefs.chat)return send('Chat is disabled.',403)
 const size=Math.min(500,Math.max(40,Number(params.get('size'))||40))
 const before=params.get('before')
 const end=before?chatRows.findIndex(x=>x.id===before):chatRows.length
 const stop=end<0?chatRows.length:end
 return send({messages:chatRows.slice(Math.max(0,stop-size),stop),more:stop>size})
}

if(route==='/identity'&&req.method==='GET')return live&&me.role==='User'?send({name:me.name,slug:t.slug}):send('Sign in with a player account.',403)
const directory=members.map(a=>{
 const peer=t.links?.find(x=>x.pair.includes(a.id)&&x.pair.includes(me?.id)&&me?.id!==a.id)
 const state=peer?.accepted?'friends':peer?peer.pair[0]===me?.id?'sent':'received':'none'
 const photo=a.photo&&t.orders.some(o=>o.member===a.id&&o.code==='playerStats'&&o.status==='Approved'&&o.until>Date.now())?a.photo:null
 return {id:a.id,avatar:a.avatar||'⚽',photo,name:a.name,role:a.role==='User'?'User':'Admin',team:t.teams.find(x=>x.id===a.team)?.name,state,profile:peer?.accepted&&a.profile?.visible?a.profile:null,muted:admin?!!a.muted:undefined,messages:peer?.accepted&&directEnabled?peer.messages:[]}
})
const networkBoard=route==='/data'?world.tenants.filter(x=>!x.disabled&&!billingState(x,config).locked).map(x=>{
 const matches=x.events.filter(e=>!e.closed).flatMap(e=>e.matches.filter(m=>['League','Qualifier'].includes(m.stage)&&m.a!==''&&m.b!==''&&Number.isFinite(Number(m.a))&&Number.isFinite(Number(m.b))))
 return {name:x.name,slug:x.slug,played:matches.length,goals:matches.reduce((n,m)=>n+Number(m.a)+Number(m.b),0)}
}).sort((a,b)=>b.played-a.played||b.goals-a.goals||a.name.localeCompare(b.name)).slice(0,100):[]
const hub={activity:tenantActivity(t),awardPlan:awardPlan(limits.plan),resultChanges:admin?(event.resultHistory||[]).map(h=>({match:h.match,action:h.action,reason:h.reason,by:h.by,at:h.at,before:{a:h.before.match.a,b:h.before.match.b},after:{a:h.after.match.a,b:h.after.match.b}})):[],disciplineHistory:admin?event.disciplineHistory||[]:[],divisions:event.closed?[...new Set((event.snapshot||t.teams).map(x=>x.division))]:divisionNames(t),networkBoard,canUploadProfilePhoto:!!subscriber,balance,myRequests,trialNotices:trialNotices(t),config,plan:limits.plan,friendlies:t.friendlies||[],roomTimes:chatRows.filter(x=>x.by!==me?.id).map(x=>x.at),pendingPlayer,applications,featured:t.featured&&active.some(x=>x.id===t.featured)?t.featured:active[0]?.id,arcade:canPlay?boards(world):null,myProfile:me?.profile||{},muted:!!me?.muted,canManageStats:canStats,leaders:statsLog&&route==='/data'?leaders(t,event):null,lineups:canStats?event.lineups:null,members:directory,wa:prefs.wa??'2349058824643',ai:!!process.env.OPENAI_API_KEY,theme:t.theme,features:{direct:directEnabled,chat:prefs.chat,clips:prefs.clips},chat:chatRows.slice(-40),support:(t.support||[]).filter(x=>platform||x.by===me?.id),personalOrder,statsLog:statsLog?.map(({sheet,...r})=>r)??null,format:event.format,winner:event.winner,entries:event.entries,
alerts:[...(admin&&tenantActivity(t).status==='Needs review'?[{id:'activity-'+limits.month,at:Date.now(),text:'Activity review · '+tenantActivity(t).completed+' of 40 verified matches in the past six months',target:'standings'}]:[]),...(t.alerts||[]).filter(x=>x.by!==me?.id&&(x.recipients?(admin&&x.target==='match'||x.recipients.includes(me?.id)):admin||x.to?.includes(me?.team)||x.all)),...t.news.slice(-10).map(n=>({id:n.id,text:n.title,at:n.date,target:'news',targetId:n.id}))].slice(-50)}
const network=platform&&consoleMode?world.tenants.map(x=>({slug:x.slug,name:x.name,activity:tenantActivity(x),agreements:x.agreements||[],pendingJoins:(x.requests||[]).filter(y=>!y.reply).length,archives:x.events.filter(e=>e.closed).map(e=>({id:e.id,title:e.title})),support:x.support||[],alerts:[...(x.alerts||[]).slice(-10),...trialNotices(x)],hasOwner:x.accounts.some(a=>a.role==='Super Admin'),identity:((a)=>a?{username:a.username,phone:a.phone,country:a.country}:{})(x.accounts.find(a=>a.role==='Super Admin')),ownerEmail:x.accounts.find(a=>a.role==='Super Admin')?.email||'',balance:billingState(x,config),limits:caps(x,billingState(x,config).plan,planList),orders:x.orders})):null
const summary=e=>({period:e.period,start:e.start,end:e.end,format:e.format||'Manual',total:e.matches.length,played:e.matches.filter(m=>m.a!=='').length,rules:admin&&!e.closed?e.settings[0].rules:undefined})
const arenaNews=(world.announcements||[]).filter(n=>consoleMode&&platform||!n.withdrawn).slice().reverse()
const catalog={slug:t.slug,selected:event.id,closed:!!event.closed,active:active.map(e=>({...summary(e),id:e.id,title:e.title})),past:past.map((e,i)=>({...(platform||balance.features.history||i<5?summary(e):{}),title:e.title,closed:e.closed,id:platform||balance.features.history||i<5?e.id:null}))}
const allowed=r=>admin||involved(data.matches.find(m=>m.id===r.id),me)
if(route==='/currency'&&me&&req.method==='GET')return send(await quote(platform?ownerCountry||'NG':me.country))
if(route==='/data'&&req.method==='GET'){
if(consoleMode)return send({arenaNews,archives:await db('rpc/archives'),config,network,inbox,deputy:world.deputy?.email,primary:me===owner,allGames:world.tenants.map(x=>({name:x.name,slug:x.slug,friendlies:x.friendlies||[],events:x.events.map(e=>({title:e.title,played:e.matches.filter(m=>m.a!==''&&!isNaN(m.a)).length})),records:x.records?.length||0})),home:prefs,versions:(world.versions||[]).map(({id,at})=>({id,at})),me:safe(me),version:world.version})
if(!platform&&balance.locked){
 const canArchive=admin&&t.orders.some(o=>Object.hasOwn(plans,o.code)&&o.status==='Approved'&&o.starts<=Date.now())
 return send({arenaNews,limited:true,version:data.version,me:safe(me),admin,office:admin?{...office,analytics:null}:null,accounts:admin?members.filter(a=>a.role==='User').map(({id,name,scanCredits,canPostpay,holdUploads})=>({id,name,scanCredits,canPostpay,holdUploads})):[],catalog:{slug:t.slug,active:canArchive?active.map(({id,title})=>({id,title})):[]},hub:{activity:tenantActivity(t),myRequests,arcade:canPlay?boards(world):null,plan:limits.plan,balance,config,friendlies:hub.friendlies,members:directory.map(({id,name,role})=>({id,name,role})),support:hub.support,wa:hub.wa,ai:hub.ai,features:{},applications:[],alerts:[],roomTimes:[]}})
}
const {accounts,reports,...pub}=data
return send({arenaNews,...pub,hub,catalog,allowance,office,network,admin,me:me?safe(me):null,accounts:admin?accounts.filter(a=>root||a.role==='User').map(safe):[],reports:me?reports.filter(allowed).map(({proof,counter,...r})=>({...r,proof:!!proof,counter:!!counter})):[]})}
if(req.method==='POST'&&!platform&&(balance.blocked||me?.holdUploads)&&(route==='/clip'||['/report','/scan','/hub','/coop-scan'].includes(route)&&(loginInput.item?.image||loginInput.item?.video||loginInput.item?.media||loginInput.item?.photo)))return send('Uploads restricted. Contact your administrator or billing support.',403)
if(route==='/clip'&&req.method==='POST'){
 const m=data.matches.find(x=>x.id===loginInput.id)
 if(data.reports.some(x=>x.id===m?.id&&[x.by,x.counterBy].includes(me.id))||!prefs.clips||!m||!involved(m,me)||m.a!==''||event.closed)return send('Recording unavailable.',403)
 const file=String(loginInput.file||'')
 if(!/^data:video\/mp4;base64,[a-zA-Z0-9+/]+=*$/.test(file)||file.length>3900000)return send('Use an MP4 below 2.8 MB.',400)
 const seconds=duration(Buffer.from(file.split(',')[1],'base64'))
 if(!(seconds>=5&&seconds<=10))return send('Use a 5–10 second MP4 with a valid video track.',400)
 if(!await limit('clips',me.id,12,3600))return send('Recording limit reached.',429)
 const id=hash(JSON.stringify([t.slug,event.id,m.id,me.id]))
 await db('rpc/hc_video','POST',{clip_id:id,video:file})
 return send({saved:true})
}
if(route.startsWith('/video/')&&req.method==='GET'){
 const [, ,id,by]=route.split('/')
 const r=data.reports.find(x=>x.id===id)
 if(!me||!r||!allowed(r)||!prefs.clips||![r.by,r.counterBy].includes(by))return send('Unavailable',403)
 const file=(await db('hc_clips?id=eq.'+hash(JSON.stringify([t.slug,event.id,id,by]))))[0]
 if(!file||Date.parse(file.expires)<=Date.now())return send('No recording or recording expired.',404)
 res.setHeader('Content-Type','video/mp4')
 return res.end(Buffer.from(file.video.split(',')[1],'base64'))
}
if(req.method==='GET'&&route.startsWith('/chat-file/')){
 const id=route.split('/')[2]
 const message=chatRows.find(m=>m.id===id)||(directEnabled&&members.includes(me)&&directory.flatMap(x=>x.messages).find(m=>m.id===id))
 if(!message||!['photo','voice'].includes(message.media?.kind)||!/^[a-f0-9]{48}$/.test(id))return send('Unavailable',404)
 const file=(await db('wngn_evidence?id=eq.msg_'+id))[0]?.image
 if(!file)return send('Expired',404)
 const bytes=Buffer.from(file.split(',')[1],'base64')
 res.setHeader('Content-Type',file.slice(5,file.indexOf(';')))
 res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox")
 res.setHeader('Accept-Ranges','bytes')
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
 if(range){
 const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1
 if(start>end)return send('Invalid range',416)
 res.statusCode=206
 res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes.length)
 res.setHeader('Content-Length',end-start+1)
 return res.end(bytes.subarray(start,end+1))
 }
 res.setHeader('Content-Length',bytes.length)
 return res.end(bytes)
}
if(req.method==='GET'&&route.startsWith('/coop-view/')){
 const id=route.split('/')[2],m=event.matches.find(x=>x.id===id),r=event.reports.find(x=>x.id===id)
 if(!me||balance.locked||!m||!r||(!['Confirmed','Resolved'].includes(r.status)&&!(m.rosters&&(admin||involved(m,me)))))return send('Published match with confirmed evidence required.',404)
 return send({matchStats:r.matchStats||null,pages:(r.coop||[]).map(({id,side,status,players,layout})=>({id,side,status,players,layout})),rosters:m.rosters||null,canUpload:!event.closed&&(admin||involved(m,me))&&!balance.blocked&&!me.holdUploads,canReview:admin&&!event.closed})
}
if(req.method==='GET'&&route.startsWith('/coop-proof/')){
 const [,,,id]=route.split('/'),matchId=route.split('/')[2]
 const m=event.matches.find(x=>x.id===matchId),r=event.reports.find(x=>x.id===matchId),page=r?.coop?.find(x=>x.id===id)
 if(!me||balance.locked||!m||!page||(!['Confirmed','Resolved'].includes(r.status)&&!(m.rosters&&(admin||involved(m,me)))))return send('Unavailable',404)
 const blob=(await db('wngn_evidence?id=eq.'+page.id))[0]?.image
 if(!blob)return send('Evidence unavailable',404)
 res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox")
 res.setHeader('Content-Type',blob.split(';')[0].slice(5))
 return res.end(Buffer.from(blob.split(',')[1],'base64'))
}
if(req.method==='GET'&&route==='/coop-history'){
 if(balance.locked||!(canStats||subscriber||me?.rights?.records))return send('Historical player statistics require an eligible plan or approved access.',403)
 const rows=aggregateCoop(event.reports.filter(r=>['Confirmed','Resolved'].includes(r.status)))
 return send(canStats?rows:rows.filter(x=>x.accountId===me.id))
}
if(req.method==='GET'&&route.startsWith('/proof/')){
const [, ,id,k]=route.split('/')
const r=data.reports.find(x=>x.id===id)
if(!me||!r||!allowed(r)||!['proof','counter'].includes(k)||!r[k])return send('Unavailable',403)
const blob=r[k].startsWith('data:')?r[k]:(await db('wngn_evidence?id=eq.'+r[k]))[0].image
res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox")
res.setHeader('Content-Type',blob.split(';')[0].slice(5))
return res.end(Buffer.from(blob.split(',')[1],'base64'))}
if(req.method!=='POST')return send('Unknown route',404)
const {password,type,item={},remove,version}=JSON.parse(body)
if(route==='/login')return send('Use Admin sign in.',403);if(joining||byCode){
let account=verified
if(isOwner&&deputyLogin){account=world.deputy;if(!strong(password)||!equal(await derive(password,account.salt),account.passHash))return send('Check your sign-in details.',403)}else if(isOwner){
 if(!validEmail(ownerEmail)||!ownerName||!strong(ownerPassword))return send('Owner credentials are not configured.',503)
 if(!strong(password)||!(owner.passHash?equal(await derive(password,owner.salt),owner.passHash):equal(password,ownerPassword)))return send('Check your email and password.',403)
 account=owner
}else if(!verified){
 if(!joining)return send('Use the league sign-in form.',403)
 account=t.accounts.find(matches)
 if(!account||(account.role!=='User')!==staffEntry||!account.passHash||!strong(password)||!equal(await derive(password,account.salt),account.passHash))return send('Check your sign-in details.',403)
}
if(account.temporary){
 if(account.temporaryUntil&&Date.now()>account.temporaryUntil)return send('Temporary password expired. Use Forgot password.',403)
 if(!loginInput.newPassword)return send({change:true})
 if(!strong(loginInput.newPassword)||password===loginInput.newPassword)return send('Choose a different password of 12 to 128 characters.',400)
}
const phone=account===owner?ownerPhone:account.phone,country=account===owner?ownerCountry:account.country
const stamp=hash(JSON.stringify([phone,country,account.id,secret]))
if(process.env.ARENA_FREE_PILOT!=='true'&&(!local||process.env.TWILIO_VERIFY_SERVICE_SID)&&((!local&&staffEntry)||(isOwner?world.ownerVerified:account.verified)!==stamp)){
 if(!validPhone(phone,country))return send('A valid country and international number are required.',503)
 const code=String(loginInput.sms||'')
 if(!code&&!loginInput.sendSms)return send({phoneCheck:true,last:phone.slice(-4)})
 if(code&&!/^\d{4,10}$/.test(code))return send('Enter the SMS code.',400)
 if(!code&&!await limit('sms',phone,1,60))return send('Wait one minute before resending.',429)
 try{
 if(!await sms(phone,country,code))return send(code?'Check the SMS code or request another.':'Check the country and phone number or try again later.',400)
 }catch{return send('SMS verification unavailable. Contact support.',503)}
 if(!code)return send({sentSms:true})
 if(isOwner)world.ownerVerified=stamp
 else account.verified=stamp
 if(!await saveCode())return send('Please sign in again.',409)
}
if(account.temporary){
 await changePassword(account,loginInput.newPassword)
 account.temporary=false;delete account.temporaryUntil
 if(!await saveCode())return send('Please try again.',409)
 }
if(account?.role==='Admin'&&t.accounts.filter(a=>a.active&&a.role!=='User').indexOf(account)>=limits.seats)return send('Admin seat limit reached.',403)
if(!account)return send('Inactive account.',403)
if(sid)await db('wngn_sessions?token=eq.'+hash(sid),'DELETE')
if(!isOwner)await db('rpc/activity','POST',{slug:t.slug})
const s=token();await db('wngn_sessions','POST',{token:hash(s),account:account.id,binding:binding(account),expires:Date.now()+604800000});res.setHeader('Set-Cookie',cookieName+'='+s+(local?'':'; Secure')+'; Max-Age=604800; HttpOnly; SameSite=Strict; Path=/');return send(isOwner?{console:true}:(joining||byCode)?{slug:t.slug}:true)}
if(!me)return send('Sign in again.',403)
if(route==='/logout'){if(live)await db('rpc/hc_online','POST',{room:t.slug,person:me.id,mode:'offline'}).catch(()=>{});if(sid)await db('wngn_sessions?token=eq.'+hash(sid),'DELETE');res.setHeader('Set-Cookie',cookieName+'=; Max-Age=0; Path=/');return send(true)}
if(route==='/assist'){
 if(!Array.isArray(item.turns)||!item.turns.length||item.turns.length>8)return send('Enter a support question.',400)
 const turns=item.turns.map(x=>({role:x.role==='assistant'?'assistant':'user',content:String(x.content||'').trim().slice(0,1200)}))
 if(turns.at(-1).role!=='user'||!turns.at(-1).content)return send('Enter your question.',400)
 if(!await limit('help',me.id,20,600))return send('Support limit reached. Try again later.',429)
 return send(await assist(turns))
}
if(!['/arcade','/apply'].includes(route)&&version!==data.version&&!(route==='/hub'&&['friend','direct','chat'].includes(type)))return send('League changed. Close this dialog and refresh before retrying.',409)
const evidence={}
async function commit(value=true){
 for(const community of world.tenants)for(const o of community.orders)if(o.usd==null){o.usd=usdFor(o.amount);o.rateDate='2026-12-24'}
 for(const room of world.tenants)if(room.chat)room.chat=room.chat.filter(x=>x.at>Date.now()-259200000)
 world.version++
 const saved=await db('rpc/wngn_save','POST',{previous:data.version,payload:world,evidence,clear_old:false})
 if(saved&&invitation){
 value.mailed=await sendSetupMessage(invitation.recipient)
 if(invitation.admin)value.adminMailed=await sendSetupMessage({...invitation.admin,text:invitation.admin.text+'\nDelivery to the recipient: '+(value.mailed?'accepted by mail service.':'failed; resend the setup invitation from Arena.')})
 if(value.mailed)delete value.temporary
}
 return saved?send(value):send('Another change was saved. Refresh and retry.',409)
}
if(route==='/coop-scan'||route==='/coop-review'){
 const m=event.matches.find(x=>x.id===item.id),r=event.reports.find(x=>x.id===item.id)
 if(balance.locked||event.closed||active.indexOf(event)>=limits.events||!m||!r||(!['Confirmed','Resolved'].includes(r.status)&&!m.rosters))return send('Select an active match with a submitted result.',403)
 if(route==='/coop-scan'){
 if((!admin&&!involved(m,me))||balance.blocked||me.holdUploads)return send('Only an eligible fixture participant or administrator can upload.',403)
 const uploader=admin?t.accounts.find(a=>a.id===item.onBehalf&&a.active&&involved(m,a)):me
 if(!uploader)return send('Select a fixture participant to upload on their behalf.',400)
 if(!['home','away'].includes(item.side))return send('Select the screenshot side.',400)
 if(typeof item.image!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(item.image)||item.image.length>2800000)return send('Choose an image under 2 MB.',400)
 const digest=hash(item.image)
 if((r.coop||[]).some(p=>p.digest===digest))return send('Screenshot already uploaded. No additional credit charged.',409)
 if((r.coop||[]).length>=8)return send('Maximum eight evaluation screenshots per match.',400)
 if(!scanAllowance(uploader)||uploader.holdUploads)return send('No scan credits available or uploads restricted for this participant.',403)
 if(!await limit('coop-scan',me.id,6,600))return send('Scan limit reached. Try again later.',429)
 let parsed
 try{parsed=await scanCoop(item.image)}catch(e){
 if(!m.rosters)return send('Could not recognize this evaluation screenshot. No credit charged.',400)
 // Preserve original evidence; no values are inferred, and no scan charge is applied.
 parsed={layout:'manual-review',players:m.rosters[item.side].map(id=>({accountId:id,handle:'',gameName:'',check:'Manual review required'}))}
 }
 if(parsed.layout!=='manual-review'){if(balance.metering){const issue=debit(t,config,token,limits.month,uploader,balance);if(issue)return send(issue,403)}
 t.usage[limits.month]=limits.used+1
 t.playerUsage??={};t.playerUsage[limits.month]??={};t.playerUsage[limits.month][uploader.id]=(t.playerUsage[limits.month][uploader.id]||0)+1}
 const id=token()
 evidence[id]=item.image
 ;(r.coop??=[]).push({id,digest,side:item.side,at:Date.now(),by:me.id,onBehalf:uploader.id,status:'Pending',rawPlayers:parsed.players,...parsed})
 return await commit({saved:true})
 }
 if(!admin)return send('Staff only.',403)
 const page=(r.coop||[]).find(p=>p.id===item.page)
 if(!page)return send('Evaluation not found.',404)
 try{
 const players=validateCoopPlayers(item.players,t.accounts,m[page.side],m.rosters?.[page.side])
 const proposed={...page,players,status:'Verified',reviewed:Date.now(),reviewer:me.id}
 const updated=r.coop.map(p=>p===page?proposed:p)
 if(['home','away'].some(side=>new Set(updated.filter(p=>p.side===side&&p.status==='Verified').flatMap(p=>p.players.map(x=>x.accountId).filter(Boolean))).size>3))throw Error('A Co-op side can have no more than three linked players.')
 aggregateCoop([{coop:updated}])
 Object.assign(page,proposed)
 }catch(e){return send(e.message,400)}
 return await commit({saved:true})
}
const text=String(item.text||'').trim()
const memo={id:token(),at:Date.now(),by:me.id,name:me.name,text}
if(route==='/arcade'){
 if(!canPlay)return send('A registered player account is required.',403)
 if(type==='start'&&!await limit('arcade-start',me.id,30,3600))return send('Quick game rate limit reached. Try again later.',429)
 if(!['start','finish'].includes(type))return send('Select a game.',400)
 const result=arcade(world,t,me,type,item)
 return result?await commit(result):send('This round expired or is invalid. Start again.',409)
}
if(route==='/apply'){
 if(!live||me.role!=='User')return send('Sign in with your existing player account.',403)
 const dest=world.tenants.find(x=>x.slug===item.target)
 if(!dest||dest===t)return send('Choose a different community.',400)
 if(!text||text.length>900||item.share!==true)return send('Confirm sharing your match summary and message.',400)
 if(dest.requests?.some(x=>x.by===me.id&&(!x.reply||Date.now()-x.at<86400000)))return send('You already contacted this league. Check Join requests in your dashboard.',409)
 const stats={played:0,won:0,drawn:0,lost:0,goals:0,conceded:0}
 for(const game of t.events.flatMap(e=>e.matches)){
 if(game.a===''||![game.home,game.away].includes(me.team))continue
 const [a,b]=game.home===me.team?[game.a,game.b]:[game.b,game.a]
 stats.played++;stats.goals+=a;stats.conceded+=b
 stats[a>b?'won':a===b?'drawn':'lost']++
 }
 ;(dest.requests??=[]).unshift({...memo,source:t.slug,team:t.teams.find(x=>x.id===me.team)?.name,stats})
 return await commit()
}

if(route==='/hub'){
 if(!await limit('hub-write',me.id,60,60))return send('Please slow down and try again in a minute.',429)
 if(item.media&&!await limit('media',me.id,20,600))return send('Attachment limit reached. Try again later.',429)
if(type==='admit'){
 const x=t.requests?.find(r=>r.id===item.id)
 if(!admin||!x||!['Accepted','Declined'].includes(item.decision)||x.decision&&x.decision!=='Pending')return send('Invalid decision.',403)
 if(x.guest&&item.decision==='Accepted'){
 const person=visitors.find(v=>v.id===x.by)
 if(!person||t.teams.length>=limits.players)return send('No available player slot.',409)
 const name=String(item.teamName||person.teamName).trim()
 if(!name||name.length>70||t.teams.some(q=>q.name.toLowerCase()===name.toLowerCase()))return send('Choose a unique team name.',409)
 const team=token()
 const division=item.division||divisionNames(t)[0]
 if(!divisionNames(t).includes(division))return send('Choose an available division.',400)
 t.teams.push({id:team,name,player:person.name,division,penalty:0,reason:''})
 t.accounts.push({...person,team,role:'User',active:true,joinedAt:Date.now()})
 visitors.splice(visitors.indexOf(person),1)
 }
 Object.assign(x,{decision:item.decision,reply:item.decision+(text?' · '+text.slice(0,500):''),staff:me.name,replied:Date.now()})
 return await commit()
}
if(type==='recordRequest'){
 if(pendingPlayer>=2)return send('Two requests are pending.',409)
 if(me.role!=='User'||subscriber||me.rights?.records||me.recordsRequested)return send('Check current records access.',409)
 me.recordsRequested=Date.now()
 t.alerts=[...(t.alerts||[]),{...memo,target:'records',text:me.name+' requested record access. Review under Settings → Records access.'}].slice(-100)
 return await commit()
}
if(type==='recordDecision'){
 const player=members.find(a=>a.role==='User'&&a.id===item.id)
 if(!admin||!player||typeof item.enabled!=='boolean')return send('Admin required.',403)
 player.rights={...player.rights,records:item.enabled}
 if(player.recordsRequested)(player.accessHistory??=[]).unshift({id:token(),label:'Admin access to records',at:player.recordsRequested,status:item.enabled?'Approved':'Declined'})
 delete player.recordsRequested
 t.alerts=[...(t.alerts||[]),{...memo,target:'billing',text:'Records access '+(item.enabled?'granted':'closed')+' by '+me.name,recipients:[player.id]}].slice(-100)
 return await commit()
}
if(type==='grant'){
 const a=members.find(x=>x.id===item.id&&x.role==='User')
 if(!admin||!a||!['publisher','moderator','referee'].includes(item.right))return send('Admin required.',403)
 a.rights={...a.rights,[item.right]:item.enabled===true}
 return await commit()
}
if(type==='bulletin'){
 if(!(admin||me.rights?.publisher)||!text||text.length>700)return send('Check posting rights and text.',403)
 t.alerts=[...(t.alerts||[]),{...memo,all:true,text:me.name+' · '+text}].slice(-100)
 return await commit()
}
if(type==='follow'){
 me.followFriends=item.enabled===true
 return await commit()
}
if(type==='friendly'){
 const list=t.friendlies??=[]
 const f=list.find(x=>x.id===item.id)
 if(item.step==='invite'){
 const peer=members.find(a=>a.role==='User'&&a.id===item.peer&&a.id!==me.id)
 const date=Date.parse(item.date)
 if(!peer||me.role!=='User'||!Number.isFinite(date)||date<Date.now()-60000||list.filter(x=>x.home===me.id&&x.status==='Invited').length>=10)return send('Choose an opponent and future date. Limit 10 invitations.',400)
 list.unshift({id:token(),date,home:me.id,away:peer.id,names:[me.name,peer.name],status:'Invited'})
 }else{
 if(!f)return send('Match unavailable.',404)
 const participant=[f.home,f.away].includes(me.id)
 if(f.status==='Invited'&&me.id===f.away&&['Scheduled','Declined'].includes(item.step))f.status=item.step
 else if(f.status==='Scheduled'&&participant&&item.step==='score'&&[item.a,item.b].every(n=>/^\d{1,2}$/.test(String(n)))){
 Object.assign(f,{a:+item.a,b:+item.b,by:me.id,status:'Review'})
 }else if(f.status==='Review'&&participant&&me.id!==f.by&&['Confirmed','Disputed'].includes(item.step))f.status=item.step
 else if(f.status==='Disputed'&&(admin||me.rights?.referee&&!participant)&&['Confirmed','Scheduled'].includes(item.step))f.status=item.step
 else return send('Action unavailable.',403)
 }
 const match=f||list[0]
 const recipients=[match.home,match.away]
 for(const l of t.links||[])if(l.accepted&&l.pair.some(id=>recipients.slice(0,2).includes(id)))for(const id of l.pair)if(members.some(a=>a.id===id&&a.followFriends))recipients.push(id)
 t.alerts=[...(t.alerts||[]),{...memo,target:'friendly',targetId:match.id,text:'Friendly · '+match.names.join(' vs ')+' · '+match.status,recipients:[...new Set(recipients)]}].slice(-100)
 return await commit()
}
 if(type==='replyJoin'){
 const application=t.requests?.find(x=>x.id===item.id)
 if(!admin||!application||application.guest)return send('League administrators only.',403)
 if(!text||text.length>900)return send('Write a reply up to 900 characters.',400)
 Object.assign(application,{reply:text,replied:Date.now(),staff:me.name})
 return await commit()
 }
 if(type==='feature'){
 if(!admin)return send('Admins only.',403)
 if(!active.some(e=>e.id===item.id))return send('Select an active competition.',400)
 t.featured=item.id
 return await commit()
 }

 if(type==='profile'){
 if(platform||!members.includes(me))return send('League accounts only.',403)
 const profile={visible:item.visible===true}
 for(const key of ['alias','bio','game','position']){
 const value=String(item[key]||'').trim()
 if(value.length>(key==='bio'?180:40))return send('Shorten the profile text.',400)
 profile[key]=value
 }
 if(item.photo){
 if(!subscriber)return send('Player reports subscription required for photo uploads.',403)
 if(typeof item.photo!=='string'||item.photo.length>42000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(item.photo))return send('Choose a smaller JPEG image.',400)
 const pic=decodePhoto(Buffer.from(item.photo.split(',')[1],'base64'),{maxResolutionInMP:0.1,maxMemoryUsageInMB:24})
 if(pic.width>192||pic.height>192)return send('Invalid picture size.',400)
 me.photo=item.photo
 }else if(item.removePhoto)delete me.photo
 if(['⚽','🦁','🐯','🦊','🐼','🐉','🦅','🦈','🤖','🚀','🏆','🎮'].includes(item.avatar))me.avatar=item.avatar
 me.profile=profile
 return await commit()
 }
 if(type==='mute'){
 const member=members.find(x=>x.id===item.id&&x.role==='User')
 if(!admin||!member)return send('Only a league admin can moderate a player.',403)
 member.muted=!!item.muted
 return await commit()
 }
 if(type==='lineup'){
 if(!canStats||event.closed)return send('Paid league admin access required for an active competition.',403)
 const match=event.matches.find(m=>m.id===item.id)
 const value=lineup(item,match)
 if(!value)return send('Use Name: goals on separate lines. Totals cannot exceed the published score.',400)
 ;(event.lineups??={})[match.id]=value
 return await commit()
 }
 if((type==='direct'||type==='chat')&&item.media){
 const {kind,lat,lon,file}=item.media
 if(kind==='location'){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return send('Invalid location.',400)
 memo.media={kind,lat:+lat.toFixed(3),lon:+lon.toFixed(3)}
 }else{
 if(typeof file!=='string'||file.length>1500000||!/^data:(image\/jpeg|audio\/(webm|mp4|ogg));base64,[a-zA-Z0-9+/]+=*$/.test(file))return send('Use a smaller photo or voice note.',400)
 const bytes=Buffer.from(file.split(',')[1],'base64')
 if(kind==='photo'&&file.startsWith('data:image/jpeg;')){
 const pic=decodePhoto(bytes,{maxResolutionInMP:2,maxMemoryUsageInMB:64})
 if(pic.width>1400||pic.height>1400)return send('Resize the photo.',400)
 }else if(kind!=='voice'||!(file.startsWith('data:audio/webm;')&&bytes.toString('hex',0,4)==='1a45dfa3'||file.startsWith('data:audio/mp4;')&&bytes.toString('ascii',4,8)==='ftyp'||file.startsWith('data:audio/ogg;')&&bytes.toString('ascii',0,4)==='OggS'))return send('Unsupported recording.',400)
 memo.media={kind}
 evidence['msg_'+memo.id]=file
 }
 }
 if(type==='friend'||type==='direct'){
 if(!members.includes(me)||item.id===me.id||!members.some(a=>a.id===item.id))return send('Choose another active league member.',403)
 const links=t.links??=[]
 const link=links.find(x=>x.pair.includes(me.id)&&x.pair.includes(item.id))
 if(type==='direct'){
 if(!directEnabled||me.muted||!link?.accepted)return send('Chat requires an accepted friendship.',403)
 if((!text&&!memo.media)||text.length>1200)return send('Write up to 1,200 characters.',400)
 if(link.messages.some(x=>x.by===me.id&&x.at>Date.now()-1000))return send('Wait a moment before sending again.',429)
 link.messages=[...link.messages,memo].slice(-100)
 }else if(!link&&item.action==='invite'){
 links.push({pair:[me.id,item.id],messages:[],at:Date.now()})
 }else if(link&&!link.accepted&&link.pair[1]===me.id&&item.action==='accept'){
 link.accepted=true
 }else if(link&&item.action==='remove'){
 t.links=links.filter(x=>x!==link)
 }else return send('Refresh the member list and try again.',409)
 return await commit()
 }

 if(type==='divisions'){
 if(!admin)return send('League administrators only.',403)
 if(event.closed)return send('Choose an active competition to edit divisions.',409)
 const count=Number(item.count)
 if(!Number.isInteger(count)||count<1||count>4)return send('Choose one to four divisions.',400)
 const old=divisionNames(t),updated=['Division A','Division B','Division C','Division D'].slice(0,count)
 if(t.teams.some(team=>old.indexOf(team.division)<0||old.indexOf(team.division)>=count))return send('Move teams out of divisions being removed first.',409)
 t.teams.forEach(team=>{team.division=updated[old.indexOf(team.division)]})
 t.divisionCount=count
 return await commit()
 }
 if(type==='theme'&&admin&&/^#[a-fA-F0-9]{6}$/.test(item.color)&&/^#[a-fA-F0-9]{6}$/.test(item.secondary)){
 t.theme={welcome:String(item.welcome||'').slice(0,350),headline:String(item.headline||'').slice(0,72),layout:item.layout==='compact'?'compact':'full',color:item.color,secondary:item.secondary,brand:String(item.brand||'').slice(0,45)}
 return await commit()
 }
 if(type==='subscribe'&&me.role==='User'){
 if(me===owner)return send('Players only.',403)
 if(pendingPlayer>=2)return send('Two requests are pending. Resolve or cancel one first.',409)
 if(!['month','quarter','half','year'].includes(item.cycle))return send('Choose a payment period.',400)
 if(personalOrders.some(o=>o.status==='Pending'&&o.cycle===item.cycle))return send('This period is already pending.',409)
 t.orders.unshift({id:token(),code:'playerStats',member:me.id,amount:item.cycle==='year'?annual(500):item.cycle==='quarter'?1350:item.cycle==='half'?2640:500,cycle:['year','half','quarter'].includes(item.cycle)?item.cycle:'month',label:'Player reports',by:me.name,at:Date.now(),status:'Pending',method:'Manual'})
 return await commit()
 }
 if(type==='moderate'&&(admin||me.rights?.moderator)){t.chat=(t.chat||[]).filter(x=>x.id!==item.id);return await commit()}
 if((!text&&!memo.media)||text.length>1200)return send('Write a message up to 1,200 characters.',400)
 if(type==='chat'&&prefs.chat&&!me.muted){
 if(t.chat?.some(m=>m.by===me.id&&m.at>Date.now()-2000))return send('Wait a moment before sending again.',429)
 // Legacy accounts have no trustworthy signup time. Start their history at the first post after upgrade.
 for(const member of t.accounts)member.joinedAt??=memo.at
 t.chat=[...(t.chat||[]),memo]
 }else if(type==='support'){
 (t.support??=[]).unshift(memo)
 }else return send('Action unavailable.',403)
 return await commit()
}
const email=cleanEmail(item.email)
const problem='Enter a unique username (3–32 letters, digits, dots, underscores or hyphens), email, country and international number. Each number can belong to only one account and cannot be changed.'
async function credentials(a,league=t){
 const value={username:a.username,email:a.email,temporary:randomBytes(16).toString('base64url')}
 delete a.digest
 await changePassword(a,value.temporary)
 a.temporary=true;a.temporaryUntil=Date.now()+86400000
 if(mailReady()){
 const link=newSetupInvite(a)
 invitation={recipient:{to:a.email,subject:'Set up your HighCloudInc Arena account',text:'Hello '+a.name+',\nYour '+a.role+' account for '+league.name+' (tenant ID: '+league.slug+') is ready.\nUsername: '+a.username+'\nSet your private password using this one-time setup link, valid for 24 hours:\n'+link+'\nNever forward the link or share your password. If you did not expect this invitation, contact your administrator.'},admin:me.email&&me.email!==a.email?{to:me.email,subject:'Arena account invitation created',text:'An account invitation was created for '+a.name+' ('+a.role+') in '+league.name+' (tenant ID: '+league.slug+'). The recipient sets their own password. No password or setup token is included in this notification.'}:null}
 value.invited=true
 }
 return value
}
function welcome(target,a){
 const username=usernameOf(item.username),phone=String(item.phone||'').replace(/[ ()-]/g,''),country=String(item.country||'').toUpperCase()
 if(!validEmail(email)||!validPhone(phone,country)||!/^[a-z0-9._-]{3,32}$/.test(username)||a.phone&&(a.phone!==phone||a.country!==country))return false
 const records=[...reserved,{username:usernameOf(ownerName),phone:ownerPhone,email:ownerEmail},...visitors,...(world.deputy?[world.deputy]:[]),...world.tenants.flatMap(x=>x.accounts)]
 if(records.some(x=>x.id!==a.id&&(emailId(x.email)===emailId(email)||x.username===username||x.phone===phone)))return false
 Object.assign(a,{email,username,phone,country})
 return true
}
const label=String(item.name||'').trim().slice(0,70)
if(route==='/platform'){
 if(!platform||!consoleMode)return send('Platform owner only.',403)
 const slug=type==='create'&&!item.slug?tenantAddress(label,new Set([...world.tenants.map(t=>t.slug),...reservations.map(r=>r._id)])):String(item.slug||'').toLowerCase()
 const target=world.tenants.find(x=>x.slug===slug)
if(type==='recoverTenant'){
 if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug))return send('Invalid tenant.',400)
 return await db('rpc/restore','POST',{slug,version})?send(true):send('Archive changed. Refresh and retry.',409)
}
if(type==='announcement'){
 const title=String(item.title||'').trim(),body=String(item.body||'').trim(),kind=item.kind,entry=item.entry,date=String(item.date||'')
 const existing=item.id?(world.announcements||[]).find(n=>n.id===item.id):null
 if(item.id&&!existing)return send('Announcement not found.',404)
 if(item.withdraw===true){
  if(!existing)return send('Announcement not found.',404)
  existing.withdrawn=true;existing.editedAt=Date.now();existing.editedBy=me.name
  return await commit()
 }
 if(title.length<3||title.length>100||body.length<10||body.length>2500||!['Update','Tournament'].includes(kind)||!['All','Free','Paid'].includes(entry)||date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))))return send('Check title, message, type, entry and date.',400)
 const coins=entry==='Paid'?Number(item.coins):0
 if(entry==='Paid'&&(!Number.isSafeInteger(coins)||coins<1||coins>1000000))return send('Enter the planned entry fee in whole Arena Coins.',400)
 const fields={title,body,kind,entry,date,coins,at:Date.now(),editedBy:me.name,withdrawn:false}
 if(existing)Object.assign(existing,fields)
 else (world.announcements??=[]).push({id:token(),...fields})
 return await commit()
}
if(type==='configure'){
 const settings=configure(item)
 if(!settings)return send('Check prices, trial length and plan levels.',400)
 world.billingConfig=settings
 return await commit()
}
if(type==='uploadControl'){
 if(!target||!['allow','block','auto'].includes(item.mode))return send('Invalid upload setting.',400)
 target.uploadControl=item.mode
 return await commit()
}
if(type==='creditAccess'){
 if(!target)return send('Unknown community.',400)
 target.postpaidApproved=item.enable===true
 if(!target.postpaidApproved)delete target.meterLimit
 return await commit()
}
if(type==='extend'){
 if(!target||!Number.isInteger(item.days)||item.days<1||item.days>365)return send('Choose 1–365 days.',400)
 if(target.orders.some(x=>Object.hasOwn(plans,x.code)&&x.status==='Approved'&&x.until>Date.now()))return send('A subscription is already active.',409)
 target.trialEnd=Math.max(Date.now(),target.trialEnd||0)+item.days*86400000
 return await commit()
}
if(type==='plan'){
 if(!target||!Object.hasOwn(plans,item.plan))return send('Select a plan.',400)
 target.manualPlan=item.plan
 for(const sub of target.orders)if(Object.hasOwn(plans,sub.code)&&sub.until>Date.now())sub.assigned=item.plan
 target.alerts=[...(target.alerts||[]),{...memo,target:'billing',text:'Community plan · '+item.plan,all:true}].slice(-100)
 return await commit()
}
if(type==='review'){
 const entry=inbox.find(x=>x.id===item.id)
 if(!entry||!['Reviewed','Declined','Verified'].includes(item.status))return send('Invalid submission.',400)
 if(item.status==='Verified'&&entry.kind==='contact'){
  const reason=String(item.reason||'').trim()
  if(reason.length<25||reason.length>800||item.checked!==true)return send('Independently verify all references, eligibility and ownership and record the evidence before approval.',400)
  entry.verification={reason,by:me.id,at:Date.now()}
 }
 entry.status=item.status;entry.reviewed=Date.now()
 return await commit()
}
if(type==='deputy'){
 if(me!==owner)return send('Owner only.',403)
 if(item.remove===true){delete world.deputy;return await commit()}
 if(world.deputy)return send('Remove the existing appointment first.',409)
 const deputy={id:token(),name:label,role:'Super Admin',active:true,joinedAt:Date.now()}
 if(!label||!welcome(t,deputy))return send(problem,400)
 world.deputy=deputy
 return await commit(await credentials(deputy))
}
if(type==='publish'||type==='restorePage'){
 const next=type==='publish'?item:(world.versions||[]).find(x=>x.id===item.id)?.value
 if(!next||!/^#[0-9a-f]{6}$/i.test(next.accent)||!next.copy||Object.keys(next.copy).length>350)return send('Invalid page.',400)
 const copy=Object.fromEntries(Object.entries(next.copy).filter(([k,v])=>/^c\d+$/.test(k)&&typeof v==='string'&&v.length<=750))
 world.versions=[{id:token(),at:Date.now(),value:prefs},...(world.versions||[])].slice(0,25)
 const wa=String(next.wa??'2349058824643').replace(/[ +()-]/g,'')
 if(wa&&!/^[1-9]\d{6,14}$/.test(wa))return send('Enter a WhatsApp number with country code, or leave it blank.',400)
 world.home={schema:type==='publish'?10:next.schema,copy,wa,accent:next.accent,chat:!!next.chat,clips:!!next.clips}
 return await commit()
}
if(type==='discard'){world.versions=(world.versions||[]).filter(x=>x.id!==item.id);return await commit()}
if(target&&type==='reply'){
 const msg=target.support?.find(x=>x.id===item.id)
 if(!msg||!text||text.length>1200)return send('Check your reply.',400)
 msg.reply=text;msg.replied=Date.now()
 return await commit()
}
if(target&&type==='restoreEvent'){
 const e=target.events.find(e=>e.closed&&e.id===item.id)
 if(!e||caps(target,billingState(target,config).plan,planList).active>=caps(target,billingState(target,config).plan,planList).events)return send('Free an active competition slot first.',409)
 if(e.matches.some(m=>[m.home,m.away].some(id=>!target.teams.some(x=>x.id===id))))return send('A team is missing from this league.',409)
 delete e.closed;delete e.snapshot
 return await commit()
}

 if(type==='create'){
 if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)||!/[a-z]/.test(slug)||target||reservations.some(r=>r._id===slug)||!label)return send('Use a unique address and a community name.',400)
 const fresh=tenant(slug,label)
 fresh.accounts.push({id:token(),role:'Super Admin',name:label+' owner',active:true,joinedAt:Date.now()})
 if(!welcome(fresh,fresh.accounts[0]))return send(problem,400)
 
 fresh.manualPlan=Object.hasOwn(plans,item.plan)?item.plan:'Starter'
 fresh.createdAt=Date.now()
 startTrial(fresh,config)
 world.tenants.push(fresh)
 return await commit(await credentials(fresh.accounts[0],fresh))
 }
 if(target&&type==='ownerKey'){
 const existing=target.accounts.find(a=>a.role==='Super Admin')
 if(existing&&item.rotate!==true)return send('Community admin already exists.',409)
 if(!existing&&(!label||item.rotate))return send('Enter the community admin name.',400)
 if(!existing&&caps(target,billingState(target,config).plan,planList).admins>=caps(target,billingState(target,config).plan,planList).seats)return send('No available admin seat.',403)
 
 if(!existing)target.accounts.push({id:token(),role:'Super Admin',name:label,active:true,joinedAt:Date.now()})
 const member=existing||target.accounts.at(-1)
 if(!welcome(target,member))return send(problem,400)
 return await commit(await credentials(member,target))
 }
 if(!target||type!=='decide')return send('Unknown request.',400)
 const order=target.orders.find(o=>o.id===item.id)
 if(order?.code==='usage'&&item.reject)return send('Usage cannot be cancelled.',403)
 if(!order||order.method!=='Manual')return send('Manual requests only.',400)
 if(!item.reject&&[...world.tenants,...reservations.map(r=>r.value)].some(x=>(x.orders||[]).some(o=>o.ref===String(item.ref||'').trim())))return send('Reference already used.',409)
 const error=decide(target,item)
 if(!error&&!item.reject)settleRewards(target,order)
 if(!error&&!item.reject&&Object.hasOwn(plans,order.code)){delete target.paygo;delete target.meterLimit}
 return error?send(error,400):await commit()
}
if(route==='/billing'){
 if(!admin&&type==='cancel'){
 if(item.id==='access'&&me.recordsRequested){
 ;(me.accessHistory??=[]).unshift({id:token(),label:'Admin access to records',at:me.recordsRequested,status:'Cancelled'})
 delete me.recordsRequested
 }else{
 const order=personalOrders.find(x=>x.status==='Pending'&&x.id===item.id)
 if(!order)return send('Request unavailable.',409)
 order.status='Cancelled'
 }
 return await commit()
 }
 if(!admin)return send('Admin only.',403)
 if(type==='allocate'){
 const issue=allocate(t,item)
 return issue?send(issue,400):await commit()
 }
 if(type!=='request'&&type!=='cancel')return send('Invalid request.',400)
 const error=orderRequest(t,config,{...item,mode:type==='cancel'?'cancel':item.mode},me,token)
 return error?send(error,400):await commit()
}
if(route==='/competition'){
 if(!admin)return send('Admin only.',403)
 if(type==='generate'){
 const existing=active.find(x=>x.id===item.id)
 if(!existing||existing.format||existing.matches.length||existing.reports.length)return send('Only empty competitions can be scheduled.',409)
 const issue=schedule(existing,item,t.teams)
 return issue?send(issue,400):await commit({event:existing.id})
 }
 if(type==='create'&&label){
 if(limits.active>=limits.events)return send('Active competition limit reached. Archive a competition or upgrade.',403)
 const id=token()
 const fresh={id,title:label,settings:[{...data.settings[0],season:label}],matches:[],reports:[]}
 const issue=schedule(fresh,item,t.teams)
 if(issue)return send(issue,400)
 t.events.push(fresh)
 return await commit({event:id})
 }
 const chosen=item.id?active.find(e=>e.id===item.id):event
 if(!chosen||chosen.closed)return send('Choose an active competition in this league.',404)
 if(type==='edit'){
 const rules=String(item.rules||'').trim()
 if(!label||!rules||rules.length>5000||String(item.name).trim().length>70)return send('Check the competition name and rules.',400)
 chosen.title=label
 Object.assign(chosen.settings[0],{season:label,rules})
 return await commit()
 }
 if(type==='archive'){
 if(chosen.reports.some(r=>['Pending','Disputed'].includes(r.status)))return send('Finish pending reviews and disputes first.',400)
 chosen.snapshot=t.teams.map(team=>({...team,...(chosen.penalties?.[team.id]||{penalty:0,reason:''})}))
 chosen.closed=Date.now()
 return chosen.id===event.id?await commit({event:(active.find(e=>e!==chosen)||chosen).id}):await commit()
 }
 return send('Enter a competition name.',400)
}
if(event.closed&&route!=='/account')return send('This competition is archived.',403)
if(active.indexOf(event)>=limits.events&&['/scan','/report'].includes(route))return send('Competition over plan limit.',403)

const next=structuredClone(data),fail=msg=>{throw Error(msg)}
let result=true,revoke,scanned
if(route==='/account'){
if(!admin)return send('Staff only',403)
const a=next.accounts.find(x=>x.id===item.id)
if(type==='create'){
const name=String(item.name||'').trim(),role=item.role
if(!(role==='User'||root&&role==='Admin'))return send('Only Super Admin can create admins.',403)
if(!name||name.length>60)return send('Enter a name.',400)
if(role==='User'&&event.closed)return send('Select an active competition first.',403)
if(role==='User'&&item.team==='new'){
 const teamName=String(item.teamName||'').trim(),player=String(item.player||name).trim()
 if(!teamName||!player||player.length>80||teamName.length>80||!divisionNames(t).includes(item.division))return send('Enter a player, team and division.',400)
 if(next.teams.some(team=>team.name.toLowerCase()===teamName.toLowerCase()))return send('Choose the existing team from the list.',409)
 item.team=token()
 next.teams.push({id:item.team,name:teamName,player,division:item.division,penalty:0,reason:''})
}
if(role==='User'&&(!next.teams.some(t=>t.id===item.team)||next.accounts.some(x=>x.team===item.team)))return send('Select a team without an account.',400)

next.accounts.push({id:token(),name,role,team:role==='User'?item.team:null,active:true,joinedAt:Date.now()})
if(!welcome({...t,accounts:next.accounts},next.accounts.at(-1)))return send(problem,400)
const added=next.accounts.at(-1)
result=await credentials(added)
}else{
if(!a||(a.role==='Super Admin'&&!platform)||(!root&&a.role!=='User'))return send('Access denied',403)
if(type==='email'){
 if(!validEmail(email)||next.accounts.some(x=>x.id!==a.id&&x.email===email))return send('Use a valid, unused email.',400)
 if(!welcome(t,a))return send(problem,400);result=await credentials(a);revoke=a.id
}
else if(type==='toggle'){if(a.reviewRevoked)return send('Restore access through Account review with a documented reason.',403);delete a.otp;delete a.setupInvite;a.active=!a.active;revoke=a.id}
else if(type==='rotate'){if(!a.email||!a.username)return send('Set up the login first.',400);result=await credentials(a);revoke=a.id}
else if(type==='rename'&&typeof item.name==='string'&&item.name.trim()&&item.name.length<=60)a.name=item.name.trim()
else return send('Check account name.',400)
}
}else if(route==='/report'||route==='/scan'){
const m=next.matches.find(x=>x.id===item.id),r=next.reports.find(x=>x.id===item.id)
if(!m||(!admin&&!involved(m,me)))return send('Not your match.',403)
if(m.a!=='')return send('Already published.',409)
const now=new Date().toISOString(),note=String(item.note||'').trim()
if(note.length>800)return send('Note too long.',400)
const scores=()=>{if(![item.a,item.b].every(v=>/^\d{1,3}$/.test(String(v))))fail();return {a:Number(item.a),b:Number(item.b)}}
const image=item.image||''
if(image&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(image)||image.length>2800000))return send('Choose a PNG, JPEG or WebP under 2 MB.',400)
const beneficiary=admin?t.accounts.find(a=>a.id===item.onBehalf&&a.active&&involved(m,a)):me
if(admin&&['submit'].includes(type)&&!beneficiary)return send('Select an active fixture participant.',400)
if(admin&&image&&!beneficiary)return send('Select an active fixture participant.',400)
if(image&&beneficiary?.holdUploads)return send('Uploads restricted for this participant.',403)
const scanKey=hash(m.id+':'+(admin?beneficiary?.id+':':'')+image)
const receipt=image&&balance.metering&&me.lastScan===scanKey
if(image&&!receipt&&(!beneficiary||!scanAllowance(beneficiary)))return send('No scans left. Contact your admin or submit without a screenshot.',403)
const rows=scanned=image?scan(image):[]
if(route==='/scan'){
 const visible=rows // Raw per-screenshot preview only; historical statistics remain entitlement-gated.
 if(!balance.metering)return send(visible)
 if(!image||!beneficiary||!rows.length)return send('No score detected. No scan charged.',400)
 if(platform)return send('Use the tenant administrator account for metered uploads.',403)
 const issue=debit(t,config,token,limits.month,beneficiary,balance)
 if(issue)return send(issue,403)
 me.lastScan=scanKey
 t.usage[limits.month]=limits.used+1
 return await commit({version:world.version+1,rows:visible})
}
if(image&&balance.metering&&!receipt)return send('Scan the screenshot first.',400)
if(receipt)delete next.accounts.find(a=>a.id===me.id).lastScan
let check='No screenshot'
if(image){
 check='Manual review · unreadable score'
 if(rows.length){
 const row=rows[item.pick??0]
 if(!row||!Number.isInteger(item.pick??0)||(rows.length>1&&item.pick===undefined))return send('Select the match history row.',400)
 const [a,b]=item.flip?[row.b,row.a]:[row.a,row.b]
 if(scores().a!==a||scores().b!==b)return send('Score differs from the selected scan. Check the row and home side.',400)
 check='Score matched · '+row.kind+' · '+row.a+'–'+row.b+(item.flip?' · sides reversed':'')
 }
}
if(m.round&&['submit','resolve','dispute'].includes(type)&&scores().a===scores().b)return send('Include the deciding score after penalties.',400)
if(item.video){
 if(!image||!prefs.clips||!['submit','dispute'].includes(type))return send('Attach the screenshot first.',400)
 const clip=(await db('hc_clips?id=eq.'+hash(JSON.stringify([t.slug,event.id,m.id,me.id]))))[0]
 if(!clip||Date.parse(clip.expires)<=Date.now())return send('Upload your recording again.',400)
 if(type==='dispute'&&r)r.counterVideo=clip.expires
 else item.video=clip.expires
}
if(type==='submit'&&!r){
if(!admin&&!next.accounts.some(x=>x.active&&x.id!==me.id&&involved(m,x)))return send('An admin must enable the opponent account first.',400)
next.reports.push({id:m.id,...scores(),matchStats:scanned[item.pick??0]?.stats?Object.fromEntries(Object.entries(scanned[item.pick??0].stats).map(([k,v])=>[k,item.flip?[v[1],v[0]]:v])):null,video:item.video||null,proof:image,check,note,status:admin?'Resolved':'Pending',by:me.id,onBehalf:admin?beneficiary.id:undefined,author:admin?me.name+' (on behalf of '+beneficiary.name+')':me.name,approvals:admin?[]:[me.id],required:approvalsRequired(m),created:now,...(admin?{decision:'Published by administrator on behalf of '+beneficiary.name,official:me.name,closed:now}:{})})
if(admin)Object.assign(m,scores())
}else if(r?.status==='Pending'&&!admin&&!approvalsFor(r).includes(me.id)&&['approve','dispute'].includes(type)){
if(type==='approve')approveResult(m,r,me)
else{if(!note)return send('Explain the dispute.',400);r.status='Disputed';r.objection=note;r.counterBy=me.id;r.counter=image;r.counterCheck=check;r.alternative=scores()}
if(r.status!=='Pending'){r.reviewer=me.name;r.reviewed=now}
}else if(['Disputed','Pending'].includes(r?.status)&&admin&&type==='resolve'&&note){
const ruling=scores();Object.assign(m,ruling);Object.assign(r,{matchStats:r.a===ruling.a&&r.b===ruling.b?r.matchStats:null,status:'Resolved',decision:note,official:me.name,closed:now})
}else return send('This action is not allowed.',403)
}else if(!admin||route!=='/save')return send('Access denied',403)
else if(type==='reset'){
if(!root)return send('Super Admin only',403)
if(event.format)return send('Archive generated competitions instead.',409)
next.matches=[];next.reports=[]
}
else{
if(!['news','teams','matches','settings'].includes(type))fail()
const list=next[type],idx=list.findIndex(x=>x.id===item.id)
const coopFixture=type==='matches'&&(idx<0?item.stage==='Co-op':!!list[idx]?.rosters)
if(type==='matches'&&idx>=0&&list[idx].a!=='')return send('Published results must be changed through audited result controls.',409)
if(type==='matches'&&event.format&&!coopFixture&&(remove||idx<0||list[idx].a!==''||item.stage==='Co-op'||item.home!==list[idx].home||item.away!==list[idx].away))return send('Generated fixtures are fixed. Only reschedule or score unplayed matches.',409)
if(coopFixture&&idx>=0&&list[idx].a!=='')return send('Published Co-op fixtures are locked.',409)
if(type==='matches'&&next.reports.some(r=>r.id===item.id))return send('Reported matches are locked. Handle disputes in Dashboard.',409)
if(type==='matches'&&active.indexOf(event)>=limits.events)return send('Competition over plan limit.',403)
if(type==='teams'&&remove&&t.events.some(e=>!e.closed&&e.entries?.includes(item.id)))return send('Team is in an active competition.',409)
if(type==='teams'&&remove&&t.events.some(e=>!e.closed&&e.matches.some(m=>[m.home,m.away].includes(item.id)||rosterIds(m)?.some(id=>next.accounts.some(a=>a.id===id&&a.team===item.id)))))return send('Remove linked fixtures first.',409)
if(type==='teams'&&remove&&next.accounts.some(a=>a.team===item.id))return send('Team is linked to an account.',409)
if(remove){
if(idx<0||type==='settings')fail()
if(type==='teams'&&next.matches.some(m=>[m.home,m.away].includes(item.id)))return send('Remove linked fixtures first.',400)
list.splice(idx,1)
}else{
const fields={news:'title body date',teams:'name player division',matches:'home away a b date stage',settings:'name season rules'}[type].split(' ')
const row={id:idx<0?token():item.id}
for(const k of fields){
let v=String(item[k]??'').trim()
if((!v&&!['reason','a','b'].includes(k))||v.length>(['body','rules'].includes(k)?5000:80))fail()
if(['a','b','penalty'].includes(k)&&v!==''){if(!/^\d{1,3}$/.test(v))fail();v=Number(v)}
row[k]=v}
if(coopFixture&&row.stage!=='Co-op')return send('Co-op fixture format cannot be changed to solo.',400)
if(type==='matches'&&row.stage==='Co-op'){
 if(!coopFixture)return send('Cannot change a solo fixture into a Co-op fixture.',400)
 if(row.a!==''||row.b!=='')return send('Create Co-op fixtures with blank scores.',400)
 try{row.rosters=validateRoster(item.rosterHome,item.rosterAway,next.accounts)}catch(e){return send(e.message,400)}
 row.rosterNames=Object.fromEntries(rosterIds(row).map(id=>[id,next.accounts.find(a=>a.id===id).name]))
 row.home=next.accounts.find(a=>a.id===row.rosters.home[0]).team
 row.away=next.accounts.find(a=>a.id===row.rosters.away[0]).team
}
if(type==='matches'&&(row.home===row.away||![row.home,row.away].every(id=>next.teams.some(t=>t.id===id))||(row.a==='')!==(row.b==='')))return send('Choose different teams and enter both scores or neither.',400)
if(type==='teams'){if(!divisionNames(t).includes(row.division))fail();Object.assign(row,{penalty:idx<0?0:list[idx].penalty||0,reason:idx<0?'':list[idx].reason||''})}
if(type==='matches'&&row.a!==''&&(idx<0||list[idx].a==='')&&[row.home,row.away].every(id=>next.accounts.some(a=>a.team===id)))return send('Schedule without scores. Both linked players must confirm the result.',409)
if(type==='settings'&&idx<0)fail()
if(type==='matches'&&event.format&&!coopFixture){row.round=list[idx].round;row.stage=list[idx].stage}
if(idx<0)list.push(row);else list[idx]=row
}}
const staffCount=next.accounts.filter(a=>a.active&&a.role!=='User').length
if(staffCount>limits.seats&&staffCount>limits.admins)return send('No admin seats available. Add a seat or upgrade.',403)
if(next.teams.length>limits.players&&next.teams.length>limits.roster&&!event.closed)return send('Player limit reached. Add a player pack or upgrade.',403)
if(route==='/report'&&item.image&&['submit','dispute'].includes(type)){
 const m=next.matches.find(x=>x.id===item.id)
 const stats=scanned[item.pick??0]?.stats||{}
 const person=beneficiaryForReport(next,m,me,item,admin)
 const away=playerSide(m,person)==='away'
 const side=Number(away!==!!item.flip)
 ;(t.records??=[]).unshift({member:person.id,author:me.name,at:Date.now(),match:m.id,event:event.title,team:next.teams.find(x=>x.id===person.team)?.name,opponent:next.teams.find(x=>x.id===(away?m.home:m.away))?.name,goals:Number(away?item.b:item.a),against:Number(away?item.a:item.b),side:Number(away),sheet:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,item.flip?[v[1],v[0]]:v])),values:Object.fromEntries(Object.entries(stats).map(([key,p])=>[key,p[side]])),kind:type})
 if(!balance.metering)t.usage[limits.month]=limits.used+1
 t.playerUsage??={}
 t.playerUsage[limits.month]??={}
 t.playerUsage[limits.month][person.id]=(t.playerUsage[limits.month][person.id]||0)+1

}
for(const r of next.reports)for(const key of ['proof','counter']){
 if(r[key]?.startsWith('data:')){const id=token();evidence[id]=r[key];r[key]=id}
}
if(admin&&route==='/report'){
 const previous=event.matches.find(m=>m.id===item.id),updated=next.matches.find(m=>m.id===item.id)
 if(previous&&updated){
  const before={match:structuredClone(previous),report:structuredClone(event.reports.find(r=>r.id===item.id)||null),lineup:structuredClone(event.lineups?.[item.id]||null)}
  const after={match:structuredClone(updated),report:structuredClone(next.reports.find(r=>r.id===item.id)||null),lineup:structuredClone(event.lineups?.[item.id]||null)}
  ;(event.resultHistory??=[]).push({match:item.id,action:'upload',reason:'Administrator '+type,by:me.name,at:Date.now(),before,after})
 }
}
t.accounts=next.accounts
if(!event.closed){
 event.penalties=Object.fromEntries(next.teams.map(a=>[a.id,{penalty:a.penalty,reason:a.reason}]))
 t.teams=next.teams;t.news=next.news;t.name=next.settings[0].name
 Object.assign(event,{matches:next.matches,reports:next.reports,settings:next.settings,title:next.settings[0].season})
}
if(route==='/report'||type==='matches'){
 const issue=advanceWithoutCoop(event,advance)
 if(issue)return send(issue,400)
 const m=next.matches.find(x=>x.id===item.id)||(!remove&&type==='matches'?next.matches.at(-1):null)
 const r=next.reports.find(x=>x.id===m?.id)
 t.alerts=[...(t.alerts||[]),{id:token(),by:me.id,text:me.name+' · '+(type==='matches'?'Fixture scheduled':r?.status==='Pending'?'Result awaiting approvals ('+approvalsFor(r).length+'/'+approvalsRequired(m)+')':r?.status||type)+' · '+event.title,at:Date.now(),target:m?'match':'fixtures',targetId:m?.id,eventId:event.id,recipients:m?rosterIds(m)||undefined:undefined,to:m?[m.home,m.away]:[],all:route!=='/report'&&!m}].slice(-100)
}
if(revoke)await db('wngn_sessions?account=eq.'+revoke,'DELETE')
return await commit(result)
}catch(e){if(process.env.NODE_TEST_CONTEXT)console.error(e);send(e.message==='Database unavailable'?'Check MongoDB connection.':'Unable to process request. Check fields and database setup.',400)}
}
