import {execFile} from 'node:child_process'
const fields=['totalPoints','attackingPositioning','shooting','duelling','defensivePositioning','passing','dribbling','goals']
export {fields as coopFields}
const layouts=[
 {id:'desktop-three',ratio:1.717, x:[.136,.435,.732], right:[.322,.621,.917], rows:[.468,.569,.607,.645,.682,.720,.758,.849], names:true},
 {id:'desktop-two-cropped',ratio:2.558,x:[.278,.574],right:[.469,.769],rows:[.239,.392,.447,.504,.56,.615,.672,.813]},
 {id:'compact-three',ratio:2.226,x:[.365,.579,.787],right:[.365,.579,.791],rows:[.279,.72,.827],names:true}
]
const env={...process.env,OMP_THREAD_LIMIT:'1'}
async function command(bin,args,input){
 // Use a pipe rather than filesystem paths supplied by users.
 return await new Promise((resolve,reject)=>{
 const child=execFile(bin,args,{encoding:'buffer',maxBuffer:32*1024*1024,timeout:18000,env},(err,stdout)=>err?reject(err):resolve(stdout))
 child.stdin.on('error',()=>{})
 child.stdin.end(input)
 })
}
const convert=(args,input)=>command('convert',['-limit','memory','128MiB','-limit','map','128MiB','-limit','disk','0','-limit','time','12',...args],input)
const tesseract=(image,args)=>command('tesseract',['stdin','stdout',...args],image)
function pgm(w,h,pixels){return Buffer.concat([Buffer.from('P5\n'+w+' '+h+'\n255\n'),pixels])}
function crop(gray,w,h,cx,cy,ww,hh,threshold=125){
 const left=Math.max(0,Math.floor(cx-ww/2)),top=Math.max(0,Math.floor(cy-hh/2))
 const width=Math.min(w-left,Math.ceil(ww)),height=Math.min(h-top,Math.ceil(hh))
 const W=192,H=72,pixels=Buffer.alloc(W*H,255)
 const scale=Math.min(164/width,54/height)
 const sw=Math.floor(width*scale),sh=Math.floor(height*scale)
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
 const v=gray[(top+Math.floor(y/scale))*w+left+Math.floor(x/scale)]
 pixels[(y+Math.floor((H-sh)/2))*W+x+Math.floor((W-sw)/2)]=v>=threshold?0:255
 }
 return pixels
}
let scanning=false
export async function scanCoop(image){
 if(scanning)throw Error('Scanner busy. Try again shortly.')
 scanning=true
 try{return await recognizeCoop(image)}finally{scanning=false}
}
async function recognizeCoop(image){
 const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(image)
 if(!match||image.length>2800000)throw Error('Choose PNG, JPEG or WebP under 2 MB.')
 const bytes=Buffer.from(match[2],'base64'),format=match[1]
 if(!(format==='png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||format==='jpeg'&&bytes[0]===255&&bytes[1]===216||format==='webp'&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'))throw Error('Invalid image.')
 const spec=format==='jpeg'?'jpeg':format
 const size=(await convert([spec+':-','-format','%w %h','info:'],bytes)).toString().trim().match(/^(\d+) (\d+)$/)
 if(!size)throw Error('Unsupported image.')
 const w=Number(size[1]),h=Number(size[2])
 if(w<500||h<250||w*h>8500000||w>4200||h>4200)throw Error('Use a single screenshot at supported resolution.')
 const layout=[...layouts].sort((a,b)=>Math.abs(a.ratio-w/h)-Math.abs(b.ratio-w/h))[0]
 if(Math.abs(layout.ratio-w/h)>.13)throw Error('Unknown Co-op screenshot format. Upload the Team Evaluation screen.')
 const gray=await convert([spec+':-','-colorspace','Gray','-depth','8','gray:-'],bytes)
 if(gray.length!==w*h)throw Error('Unsupported image.')
 const source=pgm(w,h,gray)
 const raw=(await tesseract(source,['--psm','11'])).toString()
 const rawTSV=(await tesseract(source,['--psm','11','tsv'])).toString().split('\n').map(l=>l.split('\t')).filter(c=>c[0]==='5')
 if(!/Total\s*Points/i.test(raw)||!/Attacking\s*Positioning/i.test(raw)||!/Shooting/i.test(raw))throw Error('Team Evaluation labels not detected.')
 const W=192*layout.x.length,H=72*layout.rows.length,mosaic=Buffer.alloc(W*H,255)
 for(let j=0;j<layout.rows.length;j++)for(let i=0;i<layout.x.length;i++){
 const total=j===0,compact=layout.id==='compact-three',center=total||compact?layout.x[i]:layout.right[i]-.024
 const cell=crop(gray,w,h,center*w,layout.rows[j]*h,(total?.105:compact?.085:.055)*w,(total?.093:compact?.07:.04)*h,145)
 for(let y=0;y<72;y++)cell.copy(mosaic,(j*72+y)*W+i*192,y*192,(y+1)*192)
 }
 const output=(await tesseract(pgm(W,H,mosaic),['--psm','6','-c','tessedit_char_whitelist=0123456789','tsv'])).toString()
 const players=layout.x.map(()=>({handle:'',...Object.fromEntries(fields.map(f=>[f,null]))}))
 for(const line of output.split('\n').slice(1)){
 const c=line.split('\t');if(c[0]!=='5'||!/^\d{1,5}$/.test(c[11]||'')||Number(c[10])<35)continue
 const i=Math.floor((+c[6]+ +c[8]/2)/192),j=Math.floor((+c[7]+ +c[9]/2)/72)
 if(players[i]&&fields[j])players[i][fields[j]]=Number(c[11])
 }
 for(let i=0;i<players.length;i++){
 const p=players[i],compact=layout.id==='compact-three'
 for(let j=0;j<layout.rows.length;j++){
 const center=j===0||compact?layout.x[i]:layout.right[i]-.012
 const candidate=rawTSV.find(c=>/^\d{1,5}$/.test(c[11]||'')&&+c[10]>55&&Math.abs((+c[6]+ +c[8]/2)/w-center)<.033&&Math.abs((+c[7]+ +c[9]/2)/h-layout.rows[j])<.019)
 if(candidate)p[fields[j]]=Number(candidate[11])
 if(p[fields[j]]===null||j===0){
 const cell=crop(gray,w,h,(j===0||compact?layout.x[i]:layout.right[i]-.017)*w,layout.rows[j]*h,(j===0?.105:compact?.085:.05)*w,(j===0?.095:compact?.07:.045)*h,135)
 const value=(await tesseract(pgm(192,72,cell),['--psm','7','-c','tessedit_char_whitelist=0123456789'])).toString().trim()
 if(/^\d{1,5}$/.test(value)&&p[fields[j]]===null)p[fields[j]]=Number(value)
 }
 }
 if(layout.names){
 const words=rawTSV.filter(c=>+c[10]>35&&Math.abs((+c[7]+ +c[9]/2)/h-(compact?.145:.253))<(compact?.022:.016)&&Math.abs((+c[6]+ +c[8]/2)/w-(compact?layout.x[i]:layout.x[i]+.065))<.085)
 p.handle=words.filter(c=>/[A-Za-z0-9]/.test(c[11])).map(c=>c[11]).join(' ').replace(/[,;.]$/,'')
 if(!compact)p.gameName=rawTSV.filter(c=>+c[10]>35&&Math.abs((+c[7]+ +c[9]/2)/h-.287)<.015&&Math.abs((+c[6]+ +c[8]/2)/w-(layout.x[i]+.065))<.085&&/[A-Za-z0-9]/.test(c[11])).map(c=>c[11]).join(' ')
 }
 if(fields.slice(1,7).every(f=>p[f]!==null)&&p.totalPoints!==null&&fields.slice(1,7).reduce((n,f)=>n+p[f],0)!==p.totalPoints&&layout.id!=='compact-three'){
 for(let j=1;j<=6;j++){
 const cell=crop(gray,w,h,(layout.right[i]-.013)*w,layout.rows[j]*h,.043*w,.04*h,105)
 const value=(await tesseract(pgm(192,72,cell),['--psm','7','-c','tessedit_char_whitelist=0123456789'])).toString().trim()
 if(/^\d{1,5}$/.test(value)&&Number(value)!==p[fields[j]]&&fields.slice(1,7).reduce((n,f)=>n+p[f],0)-p[fields[j]]+Number(value)===p.totalPoints){p[fields[j]]=Number(value);break}
 }
 }
 // A complete component sum should equal the evaluation total. Flag discrepancies for review.
 p.check=fields.slice(1,7).every(f=>p[f]!==null)&&p.totalPoints!==null&&fields.slice(1,7).reduce((sum,f)=>sum+p[f],0)!==p.totalPoints?'Component sum differs; verify against screenshot.':null
 }
 if(players.every(p=>p.totalPoints===null))throw Error('No evaluation points detected.')
 // Names are not reliably available on cropped layouts; reviewers explicitly identify players.
 return {layout:layout.id,players}
}
export function validateCoopPlayers(rows,accounts,teamId,roster){
 if(!Array.isArray(rows)||rows.length<1||rows.length>3)throw Error('Review one to three players.')
 const seen=new Set()
 return rows.map(row=>{
 const handle=String(row.handle||'').trim()
 const accountId=String(row.accountId||''),gameName=String(row.gameName||'').trim()
 if(gameName.length>100)throw Error('Game display name is too long.')
 if(!handle||handle.length>100)throw Error('Enter each player name.')
 if(accountId&&(!accounts.some(a=>a.id===accountId&&a.role==='User'&&(roster?roster.includes(a.id):a.team===teamId))||seen.has(accountId)))throw Error('Choose a unique player from this team.')
 if(accountId)seen.add(accountId)
 const stats={}
 for(const f of fields){const v=row[f];if(v===null||v===''){stats[f]=null;continue}
 if(!/^\d{1,5}$/.test(String(v)))throw Error('Enter valid numbers or leave missing fields blank.')
 stats[f]=Number(v)}
 return {handle,gameName,accountId,...stats}
 })
}
export function aggregateCoop(reports){
 const totals=new Map()
 for(const r of reports) {
 const players=new Map()
 for(const page of r.coop||[])if(page.status==='Verified')for(const p of page.players)if(p.accountId){
 const acc=players.get(p.accountId)||{handle:p.handle,accountId:p.accountId,...Object.fromEntries(fields.map(f=>[f,null]))}
 for(const f of fields)if(p[f]!==null&&p[f]!==undefined){if(acc[f]!==null&&acc[f]!==p[f])throw Error('Conflicting verified player data.');acc[f]=p[f]}
 players.set(p.accountId,acc)
 }
 for(const p of players.values()){
 const acc=totals.get(p.accountId)||{accountId:p.accountId,handle:p.handle,matches:0,...Object.fromEntries(fields.map(f=>[f,null]))}
 acc.matches++
 for(const f of fields)if(p[f]!==null)acc[f]=(acc[f]??0)+p[f]
 totals.set(p.accountId,acc)
 }
 }
 return [...totals.values()].sort((a,b)=>(b.totalPoints??-1)-(a.totalPoints??-1))
}
