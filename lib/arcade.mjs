import {randomInt,randomUUID} from 'node:crypto'
const games=['Sum sprint','Word scramble','Next in line','Memory flash','Odd one out']
const pick=list=>list[randomInt(list.length)]
const mix=list=>{for(let i=list.length-1;i>0;i--){let j=randomInt(i+1);[list[i],list[j]]=[list[j],list[i]]}return list}
function question(game){
 const a=randomInt(5,48),b=randomInt(3,13)
 let answer,prompt,choices,flash
 if(game===0){
 const minus=a>b&&randomInt(2)
 answer=minus?a-b:a+b
 prompt=a+(minus?' − ':' + ')+b+' = ?'
 }else if(game===1){
 const words=pick([['STORM','STRUM','STORE','SPORT'],['CLOUD','COULD','COLD','CLUB'],['FIELD','FINAL','FLIES','FIRED'],['THROW','WORTH','NORTH','WORLD'],['SCORE','CORES','SCOUT','COURT'],['GAMES','GEARS','TEAMS','GOALS'],['SPEED','SHEEP','SLEEP','STEEL'],['POWER','TOWER','PROUD','POINT']])
 choices=words.filter((w,i)=>!words.slice(0,i).some(x=>[...w].sort().join('')===[...x].sort().join('')))
 answer=pick(choices)
 do{prompt=mix([...answer]).join(' ')}while(prompt.split(' ').join('')===answer)
 }else if(game===2){
 const step=randomInt(2,12)
 prompt=[a,a+step,a+2*step,a+3*step,'?'].join(' · ')
 answer=a+4*step
 }else if(game===3){
 answer=randomInt(10000,99998)
 flash=String(answer);prompt='Which code did you see?'
 }else{
 const pair=pick([['◆','◇'],['◉','◎'],['▲','△'],['▣','□'],['✦','✧']])
 const i=randomInt(12)
 prompt=Array.from({length:12},(_,j)=>pair[Number(j===i)]).join(' ')
 answer=i+1
 choices=mix([answer,...mix(Array.from({length:12},(_,k)=>k+1).filter(k=>k!==answer)).slice(0,3)])
 }
 if(!choices)choices=[answer,answer+1,answer-randomInt(1,4),answer+randomInt(2,7)]
 mix(choices)
 return {prompt,flash,choices,index:choices.indexOf(answer)}
}
export function arcade(world,t,me,type,item){
 const game=item.game
 if(!Number.isInteger(game)||!games[game])return
 world.arcade??={}
 const board=world.arcade[game]??=[]
 if(type==='start'){
 const turns=Array.from({length:8},()=>question(game))
 me.round={id:randomUUID(),game,start:Date.now(),answers:turns.map(x=>x.index)}
 return {id:me.round.id,turns:turns.map(({index,...turn})=>turn)}
 }
 const round=me.round
 if(!round||item.id!==round.id||game!==round.game||!Array.isArray(item.answers)||item.answers.length!==8)return
 const elapsed=Date.now()-round.start
 if(elapsed<1000||elapsed>120000)return
 const correct=round.answers.filter((answer,i)=>answer===item.answers[i]).length
 const score=correct*100+(correct?Math.max(0,90-Math.floor(elapsed/1000)):0)
 const old=board.find(x=>x.member===me.id)
 if(!old||old.score<score){
 const row={member:me.id,name:me.name,league:t.name,score}
 if(old)Object.assign(old,row);else board.push(row)
 board.sort((a,b)=>b.score-a.score)
 board.splice(50)
 }
 delete me.round
 return {score,correct}
}
export function boards(world){return games.map((title,id)=>({title,rows:(world.arcade?.[id]||[]).map(({member,...x})=>x)}))}

