import mongoose from 'mongoose'
import {tenant} from './plans.mjs'
const {Schema}=mongoose
const model=(name,fields)=>mongoose.model(name,new Schema({_id:String,...fields},{versionKey:false,minimize:false}),name)
const ttl={type:Date,expires:0}
const Platform=model('platform',{version:Number,meta:Schema.Types.Mixed})
const Tenant=model('tenants',{value:Schema.Types.Mixed})
const Session=model('sessions',{account:{type:String,index:true},binding:String,expires:Number,until:ttl})
const File=model('evidence',{image:String,until:ttl})
const Clip=model('clips',{video:String,expires:ttl})
const Rate=model('limits',{count:Number,until:ttl})
const Presence=model('presence',{room:{type:String,index:true},member:String,seen:Number,activity:String})
const period=72*3600000

export async function connect(){
 await mongoose.connect(process.env.MONGODB_URI,{dbName:process.env.MONGO_DB||'arena',maxPoolSize:10,serverSelectionTimeoutMS:10000})
 await Promise.all([Platform,Tenant,Session,File,Clip,Rate,Presence].map(m=>m.init()))
 await mongoose.connection.transaction(async session=>{
  if(await Platform.exists({_id:'arena'}).session(session))return
  await Platform.create([{_id:'arena',version:1,meta:{}}],{session})
  await Tenant.create([{_id:'wngn',value:tenant('wngn','WNGN')}],{session})
 })
 await purge()
 setInterval(()=>purge().catch(()=>console.error('Chat cleanup failed')),60000).unref()
}

async function purge(){
 const cutoff=Date.now()-period
 await mongoose.connection.transaction(async session=>{
  const result=await Tenant.updateMany({'value.chat.at':{$lte:cutoff}},{$pull:{'value.chat':{at:{$lte:cutoff}}}},{session,strict:false})
  if(result.modifiedCount)await Platform.updateOne({_id:'arena'},{$inc:{version:1}},{session})
 })
}

export async function state(){
 return mongoose.connection.transaction(async session=>{
  const head=await Platform.findById('arena').session(session).lean()
  const rows=await Tenant.find().sort({_id:1}).session(session).lean()
  return {...head.meta,version:head.version,tenants:rows.map(r=>r.value)}
 },{readConcern:{level:'snapshot'}})
}
function media(tenants){
 const ids=new Map()
 for(const t of tenants){
  for(const m of t.chat||[])if(m.media)ids.set('msg_'+m.id,new Date(m.at+period))
  for(const l of t.links||[])for(const m of l.messages||[])if(m.media)ids.set('msg_'+m.id,null)
 }
 return ids
}
export async function save(previous,payload,evidence={}){
 const {tenants,version,...meta}=JSON.parse(JSON.stringify(payload))
 if(version!==previous+1)throw Error('Invalid revision')
 return mongoose.connection.transaction(async session=>{
  const updated=await Platform.updateOne({_id:'arena',version:previous},{$set:{version,meta}},{session})
  if(!updated.matchedCount)return false
  const old=(await Tenant.find().session(session).lean()).map(r=>r.value)
  const prior=new Map(old.map(t=>[t.slug,JSON.stringify(t)]))
  for(const t of tenants){
   if(prior.get(t.slug)!==JSON.stringify(t))await Tenant.replaceOne({_id:t.slug},{_id:t.slug,value:t},{session,upsert:true})
  }
  const keep=media(tenants)
  const removed=[...media(old).keys()].filter(k=>!keep.has(k))
  if(removed.length)await File.deleteMany({_id:{$in:removed}},{session})
  const files=Object.entries(evidence).map(([_id,image])=>({_id,image,until:keep.get(_id)}))
  if(files.length)await File.insertMany(files,{session})
  return true
 })
}
export async function store(path,method='GET',body){
 const id=path.split('eq.')[1]
 switch(path){
 case 'wngn_league?id=eq.1&select=state':return [{state:await state()}]
 case 'wngn_league?id=eq.1&select=revision':return [{revision:(await Platform.findById('arena').select('version').lean()).version}]
 case 'rpc/wngn_save':return save(body.previous,body.payload,body.evidence)
 case 'rpc/hc_limit':{
  const span=body.seconds*1000,slot=Math.floor(Date.now()/span)
  const row=await Rate.findByIdAndUpdate(body.bucket+':'+slot,{$inc:{count:1},$setOnInsert:{until:new Date((slot+1)*span)}},{upsert:true,returnDocument:'after'})
  return row.count<=body.maximum
 }
 case 'rpc/hc_online':
  if(body.person)await Presence.updateOne({_id:body.room+':'+body.person},{$set:{room:body.room,member:body.person,activity:body.mode,seen:Date.now()}},{upsert:true})
  return Presence.find({room:body.room}).select('member activity seen -_id').lean()
 case 'rpc/hc_video':
  await Clip.replaceOne({_id:body.clip_id},{_id:body.clip_id,video:body.video,expires:new Date(Date.now()+172200000)},{upsert:true})
  return true
 case 'wngn_sessions':return Session.create({...body,_id:body.token,until:new Date(body.expires)})
 }
 if(path.startsWith('hc_clips?'))return [await Clip.findOne({_id:id,expires:{$gt:new Date()}}).lean()]
 if(path.startsWith('wngn_evidence?'))return [await File.findById(id).lean()]
 if(path.startsWith('wngn_sessions?')){
  if(method==='GET')return [await Session.findById(id).lean()]
  if(method==='DELETE')return Session.deleteMany(path.includes('account=')?{account:id}:{_id:id})
 }
 throw Error('Unsupported storage operation')
}
