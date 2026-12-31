import {PNG} from './png/lib/png.js'
import decode from './jpg/lib/decoder.js'
import fs from 'node:fs'
const templates=JSON.parse(fs.readFileSync(new URL('./digits.json',import.meta.url)))
const statTemplates=JSON.parse(fs.readFileSync(new URL('./stats.json',import.meta.url)))
const labels=['Possession %','Shots','Shots on target','Fouls','Offsides','Corner kicks','Free kicks','Passes','Successful passes','Crosses','Interceptions','Tackles','Saves']
export function scan(image){
try{
 const buf=Buffer.from(image.split(',')[1],'base64')
 let bitmap
 if(buf[0]===137){
 if(buf.readUInt32BE(16)*buf.readUInt32BE(20)>12000000)return []
 bitmap=PNG.sync.read(buf)
 }else bitmap=decode(buf,{maxResolutionInMP:12,maxMemoryUsageInMB:160})
 const {width:w,height:h,data}=bitmap,mid=Math.floor(w/2)
 const red=(x,y)=>data[4*(Math.round(x)+Math.round(y)*w)]
 const yellow=(x,y)=>red(x,y)>155&&data[4*(Math.round(x)+Math.round(y)*w)+1]>150&&data[4*(Math.round(x)+Math.round(y)*w)+2]<110
 function digits(x0,x1,y0,y1,light,stat=-1){
 let start=-1,out=''
 const ink=(x,y)=>light?red(x,y)>180:red(x,y)<115
 for(let x=Math.round(x0);x<=Math.round(x1);x++){
 let hit=false
 for(let y=Math.round(y0);y<y1;y++)if(ink(x,y)){hit=true;break}
 if(hit&&start<0)start=x
 if((!hit||x===Math.round(x1))&&start>=0){
 let a=start,b=x-1,c=h,d=0
 start=-1
 for(let i=a;i<=b;i++)for(let j=Math.round(y0);j<y1;j++)if(ink(i,j)){c=Math.min(c,j);d=Math.max(d,j)}
 if(d-c<(y1-y0)*.33||b-a<2)continue
 const bits=Array.from({length:216},(_,p)=>Number(ink(a+(b-a)*Math.floor(p/18)/11,c+(d-c)*(p%18)/17)))
 let best=Infinity,value
 if(stat===0&&out.length===2)break
 for(const {digit,glyph} of stat>=0?statTemplates:templates){
 let dist=50*Math.abs(glyph.ratio-(b-a+1)/(d-c+1))
 for(let p=0;p<216;p++)dist+=bits[p]^glyph.bits[p]
 if(dist<best){best=dist;value=digit}
 }
 if(best>(stat>=0?42:58))return NaN
 out+=value
 }
 }
 return (stat>=0?/^\d{1,3}$/:/^\d{1,2}$/).test(out)?Number(out):NaN
 }
 const rows=[]
 function add(a,b,kind){if(Number.isFinite(a+b))rows.push({a,b,kind})}
 let s=h/828
 if(yellow(mid-50*s,131*s)&&yellow(mid+50*s,131*s)&&yellow(mid-160*s,206*s)&&yellow(mid+160*s,206*s)){
 const side=(l,r)=>digits(mid+l*s,mid+r*s,130*s,181*s,false)
 add(side(-94,-34),side(34,94),'Full time')
 if(rows.length){
 const stats={}
 for(const [i,key] of labels.entries()){
 const y=245+i*36.8
 const pair=[-217,217].map(x=>digits(mid+(x-41)*s,mid+(x+41)*s,(y-14)*s,(y+14)*s,true,i))
 if(pair.every(Number.isFinite)&&(i!==0||pair[0]+pair[1]===100))stats[key]=pair
 }
 rows[0].stats=stats
 }
 }else{
 s=w/1600
 for(let y=0;y<h;y++){
 if(red(mid,y)<185)continue
 let l=mid,r=mid
 while(l>0&&red(l-1,y)>180)l--
 while(r<w&&red(r+1,y)>180)r++
 if(r-l<10*s||r-l>21*s||Math.abs(l+r-2*mid)>5*s)continue
 let end=y
 while(end<h&&red(mid,end)>180)end++
 if(end-y>8*s||y<19*s||end+19*s>=h)continue
 const side=(a,b)=>digits(mid+a*s,mid+b*s,y-19*s,end+19*s,true)
 add(side(-72,-14),side(14,72),'Match history')
 y=end
 }
 }
 return rows
}catch{return []}
}
