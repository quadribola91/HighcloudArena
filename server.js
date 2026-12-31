require('dotenv').config({quiet:true})
const express = require('express')
const mongoose = require('mongoose')
const path = require('node:path')
const headers = require('./vercel.json').headers[0].headers

async function createApp() {
  const {connect,state} = await import('./lib/store.mjs')
  const {default:league} = await import('./lib/league.mjs')
  const app = express()
  app.disable('x-powered-by')
  if (process.env.RENDER) app.set('trust proxy', 1)
  app.use((req,res,next)=>{
    for (const {key,value} of headers) res.setHeader(key,value)
    next()
  })
  app.get('/health', async (req,res)=>{
    await mongoose.connection.db.admin().ping()
    res.json({success:true,message:'HighCloudInc Arena API',database:'connected'})
  })
  app.use('/api',express.json({limit:'4mb'}))
  app.all('/api/league', league)
  // This public directory deliberately omits account details and subscriptions.
  app.get(['/api/tenants','/api/tenants/:id'],async(req,res)=>{
    const rows=(await state()).tenants.filter(t=>!t.disabled).map(t=>({id:t.slug,name:t.name}))
    if (!req.params.id) return res.json({success:true,total:rows.length,data:rows})
    const data=rows.find(t=>t.id===req.params.id.toLowerCase())
    if (!data) return res.status(404).json({success:false,message:'Tenant not found'})
    res.json({success:true,data})
  })
  app.use(express.static(path.join(__dirname,'public')))
  app.use((req,res)=>res.status(404).json({success:false,message:'Route not found'}))
  app.use((error,req,res,next)=>{
    if(res.headersSent)return next(error)
    res.status(error.status===413?413:error.status===400?400:500).json({success:false,message:'Request failed'})
  })
  await connect()
  return app
}
module.exports = createApp
if(require.main===module){
  const port=Number(process.env.PORT||5000)
  const host=process.env.RENDER?'0.0.0.0':'127.0.0.1'
  const required=['MONGODB_URI','HIGHCLOUD_OWNER_EMAIL','HIGHCLOUD_OWNER_USERNAME','HIGHCLOUD_OWNER_COUNTRY','HIGHCLOUD_OWNER_PHONE','HIGHCLOUD_OWNER_PASSWORD','WNGN_ADMIN_KEY']
  for(const key of required)if(!process.env[key])throw Error('Missing '+key)
  if(process.env.WNGN_ADMIN_KEY.length<32||process.env.HIGHCLOUD_OWNER_PASSWORD.length<12) throw Error('Use longer credentials')
  createApp().then(app=>app.listen(port,host,()=>console.log('Arena listening on port '+port)))
    .catch(err=>{console.error('Startup failed. Check Atlas credentials, access list and replica set.',err.name);process.exit(1)})
}
