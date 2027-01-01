const {test}=require('node:test')
const assert=require('node:assert/strict')
const mongoose=require('mongoose')
const {MongoMemoryReplSet}=require('mongodb-memory-server-core')
test('Arena API with MongoDB',async t=>{
 const mongo=await MongoMemoryReplSet.create({replSet:{count:1}})
 t.after(async()=>{await mongoose.disconnect();await mongo.stop()})
 const email='owner@example.org',password='Test-only-start-321',newPassword='Changed-only-321'
 Object.assign(process.env,{MONGODB_URI:mongo.getUri(),MONGO_DB:'testArena',WNGN_ADMIN_KEY:'z'.repeat(48),ARENA_FREE_PILOT:'true',HIGHCLOUD_OWNER_EMAIL:email,HIGHCLOUD_OWNER_USERNAME:'owner',HIGHCLOUD_OWNER_PHONE:'+12025550100',HIGHCLOUD_OWNER_COUNTRY:'US',HIGHCLOUD_OWNER_PASSWORD:password})
 const app=await require('../server.js')()
 const server=app.listen(0,'127.0.0.1')
 await new Promise(r=>server.once('listening',r))
 t.after(()=>server.close())
 const origin='http://127.0.0.1:'+server.address().port
 let cookie=''
 async function call(url,body,status=200){
  const res=await fetch(origin+url,{method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},body:body&&JSON.stringify(body)})
  const data=await res.json()
  assert.equal(res.status,status,url+' '+(typeof data==='string'?data:res.status))
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
  return data
 }
 assert((await (await fetch(origin)).text()).includes('HighCloudInc Arena'))
 assert.equal((await call('/health')).database,'connected')
 assert.equal((await call('/api/tenants/wngn')).data.name,'WNGN')
 await call('/api/tenants/unknown',null,404)
 const api='/api/league?route=/'
 await call(api+'data&console=1',null,401)
 assert((await call(api+'staff',{email,password})).change)
 assert((await call(api+'staff',{email,password,newPassword})).console)
 const view=await call(api+'data&console=1')
 const ownerCookie=cookie
 const item={slug:'alpha',name:'Alpha',email:'alpha@example.org',username:'alpha',country:'US',phone:'+12025550101'}
 const account=await call(api+'platform&console=1',{version:view.version,type:'create',item})
 assert(account.temporary)
 await mongoose.disconnect()
 await mongoose.connect(mongo.getUri(),{dbName:'testArena'})
 assert.equal((await call('/api/tenants')).total,2)
 assert.equal((await call(api+'data&console=1')).network.length,2)
 cookie=''
 const login={email:item.email,password:account.temporary}
 assert((await call(api+'staff',login)).change)
 assert.equal((await call(api+'staff',{...login,newPassword})).slug,'alpha')
 await call(api+'data&tenant=wngn',null,401)
 const admin=await call(api+'data&tenant=alpha')
 assert(admin.admin)
 const adminCookie=cookie
 const user={username:'player',name:'Player',email:'player@example.org',team:'new',teamName:'First FC',role:'User',division:'Elite',country:'US',phone:'+12025550102'}
 const player=await call(api+'account&tenant=alpha',{version:admin.version,type:'create',item:user})
 cookie=''
 assert.equal((await call(api+'join',{email:user.email,password:player.temporary,newPassword})).slug,'alpha')
 await call(api+'hub&tenant=alpha',{type:'chat',item:{text:'Team chat'}})
 assert.equal((await call(api+'history&tenant=alpha')).messages.at(-1).text,'Team chat')
 const {state,save}=await import('../lib/store.mjs')
 const first=cookie
 cookie=''
 const other={...user,confirmed:true,username:'second',email:'second@example.org',phone:'+12025550103',name:'Second',teamName:'Second FC',password}
 await call(api+'newsletter',{email:other.email,confirmed:true})
 await call(api+'signup',other)
 assert((await call(api+'join',other)).waiting)
 await call(api+'waiting',{slug:'alpha',message:'Hi'})
 await call(api+'data&tenant=alpha',null,401)
 const data=()=>call(api+'data&tenant=alpha')
 const hub=async(type,item,status)=>call(api+'hub&tenant=alpha',{type,item,version:(await data()).version},status)
 cookie=adminCookie
 const request=(await data()).hub.applications.find(x=>x.guest)
 await hub('admit',{id:request.id,decision:'Accepted'})
 cookie=''
 assert.equal((await call(api+'join',other)).slug,'alpha')
 const second=cookie,peer=(await data()).me.id
 cookie=first
 await hub('friendly',{step:'invite',peer,date:new Date(Date.now()+3600000).toISOString()})
 const id=(await data()).hub.friendlies[0].id
 cookie=second
 await hub('friendly',{id,step:'Scheduled'})
 await hub('friendly',{id,step:'score',a:1,b:2})
 await hub('friendly',{id,step:'Confirmed'},403)
 cookie=first
 await hub('friendly',{id,step:'Confirmed'})
 cookie=ownerCookie
 const consoleView=await call(api+'data&console=1')
 assert.equal(consoleView.allGames.find(x=>x.slug==='alpha').friendlies[0].status,'Confirmed')
 assert.equal(consoleView.inbox[0].email,other.email)
 const platform=async(type,item,status)=>call(api+'platform&console=1',{version:(await call(api+'data&console=1')).version,type,item},status)
 await platform('plan',{slug:'alpha',plan:'Pro'})
 const deputy={name:'Assistant',email:'assistant@example.org',country:'US',phone:'+12025550104',username:'assistant'}
 const invite=await platform('deputy',deputy)
 cookie=''
 assert((await call(api+'join',{email:deputy.email,password:invite.temporary,newPassword})).console)
 await platform('deputy',{remove:true},403)
 const deputyCookie=cookie
 cookie=ownerCookie
 await platform('deputy',{remove:true})
 cookie=deputyCookie
 await call(api+'data&console=1',null,401)
 cookie=adminCookie
 assert.equal((await data()).hub.plan,'Pro')
 assert((await data()).office.analytics)
 const application={confirmed:true,authorized:'on',phone:'+12025550105',name:'Test Admin',email:'contact@example.org',platform:'Discord',url:'https://example.org',community:'Gaming',message:'I manage this public gaming group.',memberCount:10,handle:'test-admin',evidenceUrl:'https://example.org/verify',refName1:'First Reference',refEmail1:'first-reference@example.org',refPhone1:'+12025550110',refName2:'Second Reference',refEmail2:'second-reference@example.org',refPhone2:'+12025550111',refName3:'Third Reference',refEmail3:'third-reference@example.org',refPhone3:'+12025550112'}
 await call(api+'contact',{...application,memberCount:9},400)
 await call(api+'contact',{...application,refEmail3:application.refEmail2},400)
 await call(api+'contact',application)
 await call(api+'contact',{...application,email:'duplicate@example.org'})
 cookie=ownerCookie
 const submitted=(await call(api+'data&console=1')).inbox.filter(x=>x.kind==='contact'&&x.url===application.url)
 assert.equal(submitted.length,1)
 assert.equal(submitted[0].references.length,3)
 assert.equal(submitted[0].memberCount,10)
 const {terms,defaults}=await import('../lib/commerce.mjs')
 cookie=ownerCookie
 await platform('configure',{...defaults,ProPlayers:55})
 cookie=adminCookie
 assert.equal((await data()).office.limits.players,55)
 const trial=await state(),alpha=trial.tenants.find(x=>x.slug==='alpha')
 assert(Math.abs(alpha.trialEnd-Date.now()-60*86400000)<120000)
 alpha.trialEnd=Date.now()-1000
 const revision=trial.version++
 assert(await save(revision,trial))
 assert((await data()).office.balance.locked)
 assert.equal((await data()).matches,undefined)
 assert.equal((await data()).office.analytics,null)
 assert.deepEqual((await call(api+'standings&tenant=alpha')).tables,[])
 await call(api+'personal&tenant=alpha',null,402)
 cookie=second
 assert.equal((await call(api+'personal&tenant=alpha')).email,other.email)
 assert((await data()).limited)
 await hub('friendly',{step:'invite',peer:(await data()).hub.members.find(x=>x.id!==peer&&x.role==='User').id,date:new Date(Date.now()+3600000).toISOString()})
 cookie=adminCookie
 await hub('chat',{text:'Blocked'},402)
 await hub('support',{text:'Renewal help'})
 const bill=async(type,item,status)=>call(api+'billing&tenant=alpha',{version:(await data()).version,type,item},status)
 await bill('request',{mode:'meter',model:'prepaid'},400)
 await bill('request',{mode:'meter',model:'prepaid',accepted:'on',signature:'Alpha Admin',agreement:terms(alpha,defaults,'prepaid',0)})
 await bill('request',{code:'scans',usd:0})
 const pack=(await data()).office.orders[0]
 assert.equal(pack.usd,1)
 cookie=ownerCookie
 await platform('decide',{slug:'alpha',id:pack.id,ref:'pack-test'})
 cookie=adminCookie
 assert.equal((await data()).office.balance.state,'Pay as you go')
 await bill('allocate',{id:peer,credits:101},400)
 await bill('allocate',{id:peer,credits:4})
 assert.equal((await data()).office.balance.unassigned,96)
 cookie=second
 assert.equal((await data()).allowance.remaining,4)
 await bill('allocate',{id:peer,credits:1},403)
 cookie=adminCookie
 await bill('request',{code:'Starter'})
 const sub=(await data()).office.orders[0]
 cookie=ownerCookie
 await platform('decide',{slug:'alpha',id:sub.id,ref:'pack-test'},409)
 await platform('decide',{slug:'alpha',id:sub.id,ref:'monthly-test'})
 cookie=adminCookie
 assert.equal((await data()).office.balance.state,'Subscribed')
 assert((await data()).office.analytics)
 assert((await data()).hub.leaders)
 cookie=second
 assert.equal((await data()).hub.arcade.length,5)
 assert.equal((await data()).hub.statsLog,null)
 await hub('recordRequest',{})
 await hub('recordDecision',{id:peer,enabled:true},403)
 cookie=adminCookie
 assert((await data()).accounts.find(a=>a.id===peer).recordsRequested)
 await hub('recordDecision',{id:peer,enabled:true})
 cookie=second
 assert(Array.isArray((await data()).hub.statsLog))
 cookie=adminCookie
 await hub('recordDecision',{id:peer,enabled:false})
 cookie=second
 await hub('subscribe',{cycle:'month'})
 const records=(await data()).hub.personalOrder
 assert.equal(records.status,'Pending')
 await hub('subscribe',{cycle:'quarter'})
 await hub('subscribe',{cycle:'year'},409)
 const mine=(await data()).hub.myRequests
 assert.equal(mine.filter(x=>x.status==='Pending').length,2)
 assert(mine.some(x=>x.status==='Approved'&&x.label==='Admin access to records'))
 const quarter=mine.find(x=>x.cycle==='quarter')
 cookie=first
 assert.deepEqual((await data()).hub.myRequests,[])
 await bill('cancel',{id:quarter.id},409)
 cookie=second
 await bill('cancel',{id:quarter.id})
 assert((await data()).hub.myRequests.some(o=>o.id===quarter.id&&o.status==='Cancelled'))
 await hub('subscribe',{cycle:'year'})
 cookie=ownerCookie
 await platform('decide',{slug:'alpha',id:records.id,ref:'reports-payment'})
 cookie=second
 assert(Array.isArray((await data()).hub.statsLog))
 cookie=adminCookie
 await bill('request',{code:'Pro'})
 await bill('request',{code:'Premium'})
 await bill('request',{code:'Starter'},400)
 assert.equal((await data()).office.orders.filter(o=>o.status==='Pending').length,2)
 await hub('divisions',{count:4})
 assert.deepEqual((await data()).hub.divisions,['Division A','Division B','Division C','Division D'])
 assert((await data()).teams.every(x=>['Division A','Division B','Division C','Division D'].includes(x.division)))
 assert.equal((await call(api+'resume&tenant=alpha')).authenticated,true)
 cookie=second
 await hub('divisions',{count:2},403)
 cookie=''
 await call(api+'resume&tenant=alpha',null,401)
 cookie=adminCookie
 // Co-op roster and majority approvals, backed by genuine tenant accounts.
 const existing=(await data()).accounts.filter(x=>x.role==='User')
 const extraCookies=[],extraIds=[]
 for(let i=0;i<4;i++){
  cookie=adminCookie
  const item={...user,username:'coop'+i,name:'Coop '+i,email:'coop'+i+'@example.org',phone:'+1202555020'+i,teamName:'Coop FC '+i,division:'Division A'}
  const added=await call(api+'account&tenant=alpha',{version:(await data()).version,type:'create',item})
  cookie=''
  await call(api+'join',{email:item.email,password:added.temporary,newPassword})
  extraCookies.push(cookie);extraIds.push((await data()).me.id)
 }
 cookie=adminCookie
 const firstId=existing.find(a=>a.name==='Player').id
 const secondId=peer
 const fixture={stage:'Co-op',home:'derived',away:'derived',a:'',b:'',date:(new Date().getUTCFullYear()-1)+'-12-01',rosterHome:[firstId,extraIds[0]],rosterAway:[secondId,extraIds[1],extraIds[2]]}
 const createMatch=async(item,status)=>call(api+'save&tenant=alpha',{type:'matches',version:(await data()).version,item},status)
 await createMatch({...fixture,rosterAway:[firstId,extraIds[1]]},400)
 await createMatch(fixture)
 const match=(await data()).matches.find(m=>m.stage==='Co-op')
 const report=async(type,item,status)=>call(api+'report&tenant=alpha',{version:(await data()).version,type,item:{id:match.id,...item}},status)
 cookie=extraCookies[3]
 await report('submit',{a:2,b:0},403)
 cookie=first
 await report('submit',{a:2,b:0})
 assert.equal((await data()).reports.find(r=>r.id===match.id).status,'Pending')
 await report('approve',{},403)
 cookie=second
 assert((await data()).hub.alerts.some(a=>a.targetId===match.id&&a.target==='match'))
 await report('approve',{})
 await report('approve',{},403)
 cookie=extraCookies[0]
 await report('approve',{})
 assert.equal((await data()).matches.find(m=>m.id===match.id).a,'')
 cookie=extraCookies[1]
 await report('approve',{})
 assert.equal((await data()).matches.find(m=>m.id===match.id).a,2)
 cookie=adminCookie
 await createMatch({...fixture,rosterAway:[secondId,extraIds[1]]})
 const delegated=(await data()).matches.filter(m=>m.stage==='Co-op').at(-1)
 await report('submit',{id:delegated.id,onBehalf:extraIds[3],a:1,b:0},400)
 await report('submit',{id:delegated.id,onBehalf:firstId,a:1,b:0})
 const published=(await data()).reports.find(r=>r.id===delegated.id)
 assert.equal(published.status,'Resolved');assert.equal(published.onBehalf,firstId)
 // Every authenticated player can see cross-tenant rankings without a paid records entitlement.
 const awardYear=new Date().getUTCFullYear()-1
 cookie=first
 const leaderboard=await call(api+'leaderboard&tenant=alpha&year='+awardYear)
 assert.equal(leaderboard.communities.find(x=>x.slug==='alpha').played,2)
 assert.equal(leaderboard.coop.find(x=>x.name==='Player').played,2)
 assert(!JSON.stringify(leaderboard).includes(user.email))
 await call(api+'leaderboard&tenant=alpha',{version:(await data()).version,type:'publish',item:{year:awardYear}},403)
 await call(api+'coop-schedule&tenant=alpha',null,403)
 cookie=''
 await call(api+'leaderboard&tenant=alpha&year='+awardYear,null,401)
 cookie=ownerCookie
 const schedule=await call(api+'coop-schedule&console=1')
 assert(schedule.some(m=>m.id===match.id&&m.format==='2v3'))
 const ownerData=()=>call(api+'data&console=1')
 const publish=async(year,status)=>call(api+'leaderboard&console=1',{version:(await ownerData()).version,type:'publish',item:{year}},status)
 await publish(new Date().getUTCFullYear(),400)
 await publish(awardYear)
 await publish(awardYear,409)
 assert((await call(api+'leaderboard&console=1&year='+awardYear)).awards.categories.some(a=>a.winners.length))
 cookie=adminCookie
 // Community governance is tenant-scoped and version checked.
 const correction=async(action,fields={},status)=>call(api+'result-change&tenant=alpha',{version:(await data()).version,type:action,item:{id:delegated.id,action,reason:'Documented score correction for testing.',...fields}},status)
 const deductionTeam=(await data()).teams[0]
 const discipline=async(points,status)=>call(api+'discipline&tenant=alpha',{version:(await data()).version,type:'adjust',item:{id:deductionTeam.id,points,reason:'Documented competition discipline.'}},status)
 cookie=first
 await correction('edit',{a:3,b:1},403)
 await discipline(2,403)
 const tenantAwards=await call(api+'tenant-awards&tenant=alpha&year='+awardYear)
 assert(tenantAwards.candidates.every(a=>a.winners.every(w=>w.slug==='alpha')))
 await call(api+'tenant-awards&tenant=alpha',{version:(await data()).version,type:'publish',item:{year:awardYear}},403)
 cookie=adminCookie
 await correction('edit',{a:3,b:1})
 assert.equal((await data()).matches.find(m=>m.id===delegated.id).a,3)
 await correction('undo')
 assert.equal((await data()).matches.find(m=>m.id===delegated.id).a,1)
 assert.equal((await data()).hub.resultChanges.filter(h=>h.match===delegated.id).length,3)
 await discipline(2)
 assert.equal((await data()).teams.find(t=>t.id===deductionTeam.id).penalty,2)
 await discipline(0)
 assert.equal((await data()).teams.find(t=>t.id===deductionTeam.id).penalty,0)
 assert.equal((await data()).hub.activity.target,40)
 const cup=await call(api+'competition&tenant=alpha',{type:'create',version:(await data()).version,item:{name:'Co-op alongside Cup',format:'Cup',start:new Date().toISOString().slice(0,10),length:4,unit:'weeks',entries:(await data()).teams.slice(0,4).map(x=>x.id)}})
 const eventPath='&event='+cup.event
 const cupData=()=>call(api+'data&tenant=alpha'+eventPath)
 const pre=(await cupData()).matches
 await call(api+'save&tenant=alpha'+eventPath,{type:'matches',version:(await cupData()).version,item:{...fixture,date:new Date().toISOString().slice(0,10)}})
 const after=(await cupData()).matches
 assert.equal(after.length,pre.length+1)
 assert.deepEqual(after.filter(m=>!m.rosters),pre)
 assert(after.some(m=>m.rosters))
 // Moderation is evidence-based, tenant scoped, auditable and revocable.
 const targetId=extraIds[3]
 const reviews=()=>call(api+'account-review&tenant=alpha')
 const review=async(decision,status,reason='Reviewed match evidence and account identity.')=>call(api+'account-review&tenant=alpha',{version:(await data()).version,type:'review',item:{id:targetId,decision,reason}},status)
 cookie=first
 await call(api+'account-review&tenant=alpha',null,403)
 await review('revoke',403)
 cookie=adminCookie
 assert((await reviews()).some(a=>a.id===targetId))
 await review('flag',400,'Short')
 await review('flag')
 await review('remove-rights')
 await review('revoke')
 assert.equal((await reviews()).find(a=>a.id===targetId).active,false)
 cookie=extraCookies[3]
 await call(api+'data&tenant=alpha',null,401)
 cookie=adminCookie
 await review('restore')
 assert.equal((await reviews()).find(a=>a.id===targetId).active,true)
 assert.equal((await reviews()).find(a=>a.id===targetId).history.length,4)
 // Network announcements have owner-only publication and are visible across tenant plans.
 cookie=ownerCookie
 await platform('announcement',{title:'Arena Cup',body:'Registration opens when payment processing is enabled.',kind:'Tournament',entry:'Paid',coins:10,date:''})
 const announcement=(await ownerData()).arenaNews[0]
 assert.equal(announcement.coins,10)
 cookie=first
 assert.equal((await data()).arenaNews[0].id,announcement.id)
 cookie=ownerCookie
 await platform('announcement',{id:announcement.id,withdraw:true})
 cookie=first
 assert(!(await data()).arenaNews.some(n=>n.id===announcement.id))
 cookie=adminCookie


 // Mail delivery is mocked at the external provider boundary; setup still uses
 // real database state, same-origin API, expiry and password authentication.
 const mail=[],realFetch=global.fetch
 process.env.RESEND_API_KEY='test-only'
 process.env.HIGHCLOUD_FROM='Arena <setup@example.org>'
 global.fetch=async(url,opts)=>{
  if(String(url)==='https://api.resend.com/emails'){mail.push(JSON.parse(opts.body));return new Response('{}',{status:200})}
  return realFetch(url,opts)
 }
 try{
  cookie=adminCookie
  const setupUser={...user,username:'inviteuser',name:'Invited Player',email:'invite@example.org',phone:'+12025550220',teamName:'Invite FC',division:'Division A'}
  const response=await call(api+'account&tenant=alpha',{version:(await data()).version,type:'create',item:setupUser})
  assert.equal(response.mailed,true);assert.equal(response.adminMailed,true);assert.equal(response.temporary,undefined)
  assert.equal(mail.length,2);assert.deepEqual(mail[0].to,[setupUser.email]);assert.deepEqual(mail[1].to,[item.email])
  const setupToken=/#[s]etup=([A-Za-z0-9_-]{43})/.exec(mail[0].text)[1]
  assert(!mail[1].text.includes(setupToken));assert(!(await data()).accounts.find(a=>a.email===setupUser.email).setupInvite)
  cookie=''
  await call(api+'setup-account',{email:setupUser.email,setupToken,newPassword})
  await call(api+'setup-account',{email:setupUser.email,setupToken,newPassword},403)
  assert.equal((await call(api+'join',{email:setupUser.email,password:newPassword})).slug,'alpha')
 }finally{global.fetch=realFetch;delete process.env.RESEND_API_KEY;delete process.env.HIGHCLOUD_FROM}
 cookie=adminCookie
 const snap=await state()
 const old=snap.version++
 assert(await save(old,snap))
 assert.equal(await save(old,snap),false)
 const {archiveInactive}=await import('../lib/store.mjs')
 const stale=await state()
 for(const t of stale.tenants)t.trialEnd=1
 const before=stale.version++
 await save(before,stale)
 const collection=mongoose.connection.db.collection('tenants')
 await collection.updateMany({},{$set:{lastActive:Date.UTC(2020,0,1)}})
 await archiveInactive()
 assert.equal((await call('/api/tenants')).total,1)
 cookie=ownerCookie
 assert.equal((await call(api+'data&console=1')).archives[0]._id,'wngn')
 await platform('recoverTenant',{slug:'wngn'})
 assert.equal((await call('/api/tenants')).total,2)
 assert.equal((await call(api+'data&console=1')).archives.length,0)
})
