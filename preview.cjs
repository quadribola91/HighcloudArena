// Start by explicit command only. Never load production configuration.
const {randomBytes}=require('node:crypto')
const {MongoMemoryReplSet,MongoBinary}=require('mongodb-memory-server-core')
const path=require('node:path')
const fs=require('node:fs')
const build=process.argv.includes('--build')
const binary={version:'7.0.24',downloadDir:process.env.MONGOMS_DOWNLOAD_DIR||path.resolve('.preview-mongo')}
async function main(){
 if(process.env.RENDER_GIT_BRANCH && process.env.RENDER_GIT_BRANCH!=='staging')throw Error('Wrong branch')
 if(build){
  await MongoBinary.getPath(binary)
  return
 }
 if(process.env.MONGODB_URI||process.env.HIGHCLOUD_OWNER_PASSWORD||fs.existsSync('.env'))throw Error('Use an isolated preview environment')
 const password=process.env.ARENA_PREVIEW_PASSWORD
 if(!password||password.length<16||password.length>128)throw Error('Set a dedicated preview password')
 for(const k of Object.keys(process.env))if(/^(TWILIO|PAYSTACK|RESEND|OPENAI|SMTP|MONGOMS_SYSTEM_BINARY)/.test(k))delete process.env[k]
 const db=await MongoMemoryReplSet.create({binary,replSet:{count:1,ip:'127.0.0.1',args:['--wiredTigerCacheSizeGB','0.25','--oplogSize','32']}})
 Object.assign(process.env,{MONGODB_URI:db.getUri(),MONGO_DB:'arena_preview',WNGN_ADMIN_KEY:randomBytes(48).toString('hex'),ARENA_FREE_PILOT:'true',HIGHCLOUD_OWNER_USERNAME:'preview',HIGHCLOUD_OWNER_EMAIL:'preview@example.org',HIGHCLOUD_OWNER_COUNTRY:'US',HIGHCLOUD_OWNER_PHONE:'+12025550100',HIGHCLOUD_OWNER_PASSWORD:password})
 const app=await require('./server.js')()
 const outer=require('express')()
 outer.use((req,res,next)=>{res.set('X-Robots-Tag','noindex, nofollow');res.set('X-Arena-Environment','staging');next()})
 const html=fs.readFileSync('public/index.html','utf8').replace('<div id="hc"', '<div style="background:#ffdd83;color:#12213a;text-align:center;padding:7px;font:600 14px system-ui">PREVIEW · Test data only · Resets on restart · Never use your live password</div><div id="hc"')
 if(!html.includes('PREVIEW · Test data'))throw Error('Missing preview banner')
 outer.get(['/','/index.html'],(req,res)=>{
  for(const h of require('./vercel.json').headers[0].headers)res.set(h.key,h.value)
  res.send(html)
 })
 outer.use(app)
 const server=outer.listen(Number(process.env.PORT||5020),process.env.RENDER?'0.0.0.0':'127.0.0.1',()=>console.log('Isolated preview ready'))
 process.once('SIGTERM',async()=>{server.close();await require('mongoose').disconnect();await db.stop();process.exit(0)})
}
main().catch(err=>{console.error('Preview startup failed',err.message);process.exit(1)})
