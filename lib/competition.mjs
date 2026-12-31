import {randomUUID} from 'node:crypto'
const date=(e,n)=>new Date(Date.parse(e.start)+86400000*(e.slots>1?Math.round(n*(e.days-1)/(e.slots-1)):n)).toISOString().slice(0,10)
function windowFor(e,item,slots){
 if(item.length==null)return
 const length=Number(item.length),unit=item.unit
 if(!Number.isInteger(length)||length<1||!['weeks','months'].includes(unit)||length>(unit==='weeks'?104:24))return 'Choose 1–104 weeks or 1–24 months.'
 const end=new Date(e.start)
 if(unit==='weeks')end.setUTCDate(end.getUTCDate()+7*length)
 else{
 const day=end.getUTCDate()
 end.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+length)
 end.setUTCDate(Math.min(day,new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()))
 }
 const days=(+end-Date.parse(e.start))/86400000
 if(days<slots)return 'Select a longer duration. This competition needs at least '+slots+' matchdays.'
 Object.assign(e,{days,slots,period:length+' '+(length===1?unit.slice(0,-1):unit),end:new Date(+end-86400000).toISOString().slice(0,10)})
}
const game=(e,home,away,stage,day,round=0)=>({home,away,id:randomUUID(),stage,date:date(e,day),a:'',b:'',round})
function bracket(e,ids,day){
 if(ids.length===1){e.winner=ids[0];return}
 const size=2**Math.ceil(Math.log2(ids.length))
 const stage=({2:'Final',4:'Semi-final',8:'Quarter-final',16:'Round of 16'})[size]||'Round of '+size
 e.byes=ids.slice(0,size-ids.length)
 e.round=(e.round||0)+1
 for(let i=e.byes.length;i<size/2;i++)e.matches.push(game(e,ids[i],ids[size-1-i],stage,day,e.round))
 e.day=day
}
export function schedule(e,item,teams){
 const ids=[...new Set(Array.isArray(item.entries)?item.entries:[])]
 const n=ids.length
 if(n<2||!ids.every(id=>teams.some(x=>x.id===id)))return 'Select at least two registered teams.'
 if(!['League','Cup','Champions Cup'].includes(item.format)||!/^\d{4}-\d\d-\d\d$/.test(item.start)||!Number.isFinite(Date.parse(item.start)))return 'Choose the competition format and start date.'
 Object.assign(e,{entries:ids,format:item.format,start:item.start,round:0})
 if(e.format==='Cup'){
 const issue=windowFor(e,item,Math.ceil(Math.log2(n)))
 if(issue)return issue
 bracket(e,ids,0);return
 }
 const champ=e.format==='Champions Cup',q=Number(item.games)
 if(champ&&(![3,4,5].includes(q)||n<=q||n*q%2))return 'Use more teams than games. With an odd number of teams, choose four games.'
 if(champ){
 e.games=q
 const max=2**Math.floor(Math.log2(Math.min(16,n)))
 e.qualify=Number(item.qualify)||max
 if(![2,4,8,16].includes(e.qualify)||e.qualify>max)return 'Choose a knockout size no larger than the field.'
 }
 const pool=ids.slice()
 if(n%2)pool.push(null)
 const rounds=pool.length-1
 const issue=windowFor(e,item,champ?(n%2?rounds:q)+Math.log2(e.qualify):rounds*2)
 if(issue)return issue
 for(let r=0;r<rounds;r++){
 for(let i=0;i<pool.length/2;i++){
 let a=pool[i],b=pool.at(-1-i)
 if(!a||!b)continue
 if(champ&&(n%2?Math.min(Math.abs(ids.indexOf(a)-ids.indexOf(b)),n-Math.abs(ids.indexOf(a)-ids.indexOf(b)))>q/2:r>=q))continue
 if((r+i)%2)[a,b]=[b,a]
 e.matches.push(game(e,a,b,champ?'Qualifier':'League',r))
 if(!champ)e.matches.push(game(e,b,a,'League',rounds+r))
 }
 pool.splice(1,0,pool.pop())
 }
 e.matches.sort((a,b)=>a.date.localeCompare(b.date))
 e.day=champ&&!(n%2)?q-1:rounds-1
}
export function advance(e){
 if(!e.format||e.winner)return
 if(e.matches.some(m=>m.round&&m.a!==''&&m.a===m.b))return 'A knockout tie needs a winner. Enter the deciding score after penalties.'
 if(e.matches.some(m=>m.a===''))return
 if(e.round){
 const ids=[...e.byes,...e.matches.filter(m=>m.round===e.round).map(m=>m.a>m.b?m.home:m.away)]
 bracket(e,ids,e.day+1)
 }else{
 const rank=e.entries.map(id=>{
 let points=-(e.penalties?.[id]?.penalty||0),diff=0,goals=0
 for(const m of e.matches)if(m.home===id||m.away===id){
 const [a,b]=m.home===id?[m.a,m.b]:[m.b,m.a]
 points+=a>b?3:a===b?1:0;diff+=a-b;goals+=a
 }
 return {id,points,diff,goals}
 }).sort((a,b)=>b.points-a.points||b.diff-a.diff||b.goals-a.goals)
 if(e.format==='League')e.winner=rank[0].id
 else bracket(e,rank.slice(0,e.qualify).map(x=>x.id),e.day+1)
 }
}
export function duration(buf){
 if(buf.toString('ascii',4,8)!=='ftyp')return 0
 function box(start,end,name){
 for(let p=start;p+8<=end;){
 const n=buf.readUInt32BE(p)
 if(n<8||p+n>end)break
 if(buf.toString('ascii',p+4,p+8)===name)return [p+8,p+n]
 p+=n
 }
 throw Error('Missing media header')
 }
 try{
 const moov=box(0,buf.length,'moov')
 const [p]=box(...moov,'mvhd'),v=buf[p],k=p+(v?20:12)
 const length=(v?Number(buf.readBigUInt64BE(k+4)):buf.readUInt32BE(k+4))/buf.readUInt32BE(k)
 box(0,buf.length,'mdat')
 let pos=moov[0]
 while(pos<moov[1]){
 const track=box(pos,moov[1],'trak'),media=box(...track,'mdia'),[handler]=box(...media,'hdlr')
 if(buf.toString('ascii',handler+8,handler+12)==='vide')return length
 pos=track[1]
 }
 }catch{}
 return 0
}

