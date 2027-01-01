import {aggregateCoop} from './coop-ocr.mjs'
const metrics=['totalPoints','attackingPositioning','shooting','duelling','defensivePositioning','passing','dribbling','goals']
export const matchMetrics=['Possession %','Shots','Shots on target','Fouls','Offsides','Corner kicks','Free kicks','Passes','Successful passes','Crosses','Interceptions','Tackles','Saves']
const validScore=v=>Number.isInteger(v)&&v>=0&&v<=999
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
export const currentYear=()=>new Date().getUTCFullYear()
export const validYear=y=>Number.isInteger(y)&&y>=2000&&y<=currentYear()
const confirmed=r=>['Confirmed','Resolved'].includes(r?.status)
const rank=(rows,key,secondary=()=>0)=>[...rows].sort((a,b)=>(b[key]??-1)-(a[key]??-1)||secondary(a,b)||a.name.localeCompare(b.name)||a.community.localeCompare(b.community))
const playerRow=(a,t)=>({name:a.name,community:t.name,slug:t.slug,played:0,wins:0,draws:0,losses:0,points:0,goals:0,against:0,cleanSheets:0})
const addResult=(p,a,b)=>{p.played++;p.goals+=a;p.against+=b;p.cleanSheets+=Number(b===0);p.wins+=Number(a>b);p.draws+=Number(a===b);p.losses+=Number(a<b);p.points+=a>b?3:a===b?1:0}
export function networkLeaderboard(tenants,year,today=new Date().toISOString().slice(0,10)){
 const communities=[],solo=[],coop=[]
 for(const t of tenants.filter(t=>!t.disabled)){
  const players=new Map((t.accounts||[]).filter(a=>a.role==='User').map(a=>[a.id,a]))
  const league={name:t.name,slug:t.slug,played:0,goals:0,solo:0,coop:0},singles=new Map(),doubles=new Map()
  const seen=new Set()
  const get=(map,id,make)=>{if(!players.has(id))return null;if(!map.has(id)){const row=make(players.get(id));Object.defineProperty(row,'awardIdentity',{value:id,enumerable:false});map.set(id,row)}return map.get(id)}
  for(const e of t.events||[]){
   const reports=new Map((e.reports||[]).map(r=>[r.id,r]))
   for(const m of e.matches||[]){
    const r=reports.get(m.id)
    if(seen.has(m.id)||!validDate(m.date)||m.date.slice(0,4)!==String(year)||m.date>today||!validScore(m.a)||!validScore(m.b)||!confirmed(r))continue
    seen.add(m.id)
    league.played++;league.goals+=m.a+m.b
    if(m.rosters){
     league.coop++
     for(const side of ['home','away'])for(const id of new Set(m.rosters[side]||[])){
      const p=get(doubles,id,a=>({...playerRow(a,t),goals:null,evaluated:0,...Object.fromEntries(metrics.filter(k=>k!=='goals').map(k=>[k,null]))}))
      if(!p)continue
      const [a,b]=side==='home'?[m.a,m.b]:[m.b,m.a]
      p.played++;p.wins+=Number(a>b);p.draws+=Number(a===b);p.losses+=Number(a<b);p.points+=a>b?3:a===b?1:0
     }
     // Only verified, linked evaluations count; conflicting evidence cannot earn awards.
     let evaluations=[]
     try{evaluations=aggregateCoop([r])}catch{}
     for(const v of evaluations){
      if(![...(m.rosters.home||[]),...(m.rosters.away||[])].includes(v.accountId))continue
      const p=doubles.get(v.accountId);if(!p)continue
      if(v.totalPoints!=null)p.evaluated++
      for(const k of metrics)if(Number.isFinite(v[k])&&v[k]>=0)p[k]=(p[k]??0)+v[k]
     }
    }else{
     league.solo++
     for(const [team,a,b,side] of [[m.home,m.a,m.b,0],[m.away,m.b,m.a,1]]){
      const linked=[...players.values()].filter(p=>p.team===team)
      if(linked.length!==1)continue
      const p=get(singles,linked[0].id,a=>({...playerRow(a,t),stats:{},samples:{}}))
      addResult(p,a,b)
      for(const k of matchMetrics){
       const n=r.matchStats?.[k]?.[side]
       if(!Number.isFinite(n)||n<0||k==='Possession %'&&n>100)continue
       p.stats[k]=(p.stats[k]??0)+n;p.samples[k]=(p.samples[k]??0)+1
      }
     }
    }
   }
  }
  for(const p of singles.values())if(p.samples['Possession %'])p.stats['Possession %']=Math.round(p.stats['Possession %']/p.samples['Possession %']*10)/10
  communities.push(league);solo.push(...singles.values());coop.push(...doubles.values())
 }
 return {year,communities:communities.sort((a,b)=>b.played-a.played||b.goals-a.goals||a.name.localeCompare(b.name)),solo:rank(solo,'points',(a,b)=>(b.goals-b.against)-(a.goals-a.against)||b.goals-a.goals),coop:rank(coop,'totalPoints',(a,b)=>b.points-a.points)}
}
export function yearlyAwards(board,prior=null){
 const eligible=board.solo.filter(p=>p.played>=3)
 const award=(title,metric,rows,criterion=metric)=>{
  const list=rows.filter(p=>Number.isFinite(p[metric])&&p[metric]>0)
  const best=Math.max(0,...list.map(p=>p[metric]))
  return {title,criterion,value:best||null,winners:list.filter(p=>p[metric]===best).map(({name,community,slug})=>({name,community,slug}))}
 }
 return [
  award('Arena Ballon d’Or','points',eligible,'Solo points (3 points per win, 1 per draw; at least 3 matches)'),
  award('Golden Boot','goals',eligible,'Solo goals (at least 3 matches)'),
  award('Player of the Season','wins',eligible,'Most solo wins (at least 3 matches)'),
  award('Most Improved Player','improvement',eligible.map(p=>{const previous=prior?.solo.find(q=>q.slug===p.slug&&q.awardIdentity===p.awardIdentity&&p.awardIdentity!=null&&q.played>=3);return {...p,improvement:previous?Math.round((p.points/p.played-previous.points/previous.played)*100):null}}),'Increase in points per game vs previous year (×100; at least 3 matches in both)'),
  (()=>{const rows=eligible.filter(p=>(p.samples.Fouls||0)>=3).map(p=>({...p,rate:p.stats.Fouls/p.samples.Fouls}));const best=rows.length?Math.min(...rows.map(p=>p.rate)):null;return {title:'Fair Play Award',criterion:'Lowest recorded fouls per match (at least 3 captured matches)',value:best===null?null:Math.round(best*100)/100,winners:rows.filter(p=>p.rate===best).map(({name,community,slug})=>({name,community,slug}))}})(),
  award('Defensive Excellence','cleanSheets',eligible,'Solo clean sheets (at least 3 matches)'),
  award('Golden Glove','cleanSheets',eligible,'Solo clean sheets (at least 3 matches)'),
  award('Best Defender','defence',eligible.filter(p=>(p.samples.Tackles||0)>=3&&(p.samples.Interceptions||0)>=3).map(p=>({...p,defence:p.stats.Tackles+p.stats.Interceptions})),'Verified tackles plus interceptions (at least 3 samples of each)'),
  ...[['Playmaker','Successful passes'],['Shot Specialist','Shots on target'],['Safe Hands','Saves'],['Ball Winner','Tackles']].map(([title,key])=>award(title,'stat',eligible.filter(p=>(p.samples[key]||0)>=3).map(p=>({...p,stat:p.stats[key]})),'Verified solo '+key.toLowerCase()+' (at least 3 captured matches)')),
  award('Co-op MVP','totalPoints',board.coop.filter(p=>p.evaluated>=3),'Verified evaluation points (at least 3 evaluated matches)'),
  ...[['Attacking Positioning','attackingPositioning'],['Shooting','shooting'],['Duelling','duelling'],['Defensive Positioning','defensivePositioning'],['Passing','passing'],['Dribbling','dribbling'],['Co-op Golden Boot','goals']].map(([title,key])=>award(title,key,board.coop.filter(p=>p.evaluated>=3),'Verified Co-op '+title.toLowerCase()+' (at least 3 evaluated matches)')),
  award('Community of the Year','played',board.communities.map(c=>({...c,community:c.name})),'Most confirmed fixtures')
 ]
}
export function coopScheduleOverview(tenants){
 return tenants.filter(t=>!t.disabled).flatMap(t=>(t.events||[]).flatMap(e=>(e.matches||[]).filter(m=>m.rosters).map(m=>({
  slug:t.slug,community:t.name,event:e.id,competition:e.title,id:m.id,date:m.date,archived:!!e.closed,format:m.rosters.home.length+'v'+m.rosters.away.length,
  home:m.rosters.home.map(id=>m.rosterNames?.[id]||t.accounts.find(a=>a.id===id)?.name||'Player'),
  away:m.rosters.away.map(id=>m.rosterNames?.[id]||t.accounts.find(a=>a.id===id)?.name||'Player'),
  a:m.a,b:m.b,status:(e.reports||[]).find(r=>r.id===m.id)?.status||(m.a===''?'Scheduled':'Published')
 })))).sort((a,b)=>String(a.date).localeCompare(String(b.date)))
}
// Generated competitions must never count supplementary Co-op fixtures in brackets or title races.
export function advanceWithoutCoop(event,advance){
 if(!event.format)return advance(event)
 const coop=event.matches.filter(m=>m.rosters)
 if(!coop.length)return advance(event)
 event.matches=event.matches.filter(m=>!m.rosters)
 try{return advance(event)}finally{event.matches.push(...coop);event.matches.sort((a,b)=>a.date.localeCompare(b.date))}
}
