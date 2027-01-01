import {isDeepStrictEqual} from 'node:util'
import {advance} from './competition.mjs'
import {advanceWithoutCoop,networkLeaderboard,yearlyAwards} from './network-leaderboard.mjs'

const day=86400000
export function shiftMonths(at,months){
 const d=new Date(at),n=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months)
 d.setUTCDate(Math.min(n,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()))
 return +d
}
export function tenantActivity(t,now=Date.now()){
 const cutoff=shiftMonths(now,-6),start=Number(t.createdAt)||now,deadline=shiftMonths(start,6),seen=new Set()
 for(const e of t.events||[]){
  const reports=new Map((e.reports||[]).map(r=>[r.id,r]))
  for(const m of e.matches||[]){
   const r=reports.get(m.id),date=Date.parse(m.date)
   if(typeof m.date==='string'&&Number.isFinite(date)&&new Date(date).toISOString().slice(0,10)===m.date&&date>=Math.max(cutoff,Math.floor(start/day)*day)&&date<=now&&Number.isInteger(m.a)&&Number.isInteger(m.b)&&m.a>=0&&m.b>=0&&['Confirmed','Resolved'].includes(r?.status))seen.add(m.id)
  }
 }
 const completed=seen.size
 return {completed,target:40,remaining:Math.max(0,40-completed),from:new Date(cutoff).toISOString().slice(0,10),deadline,status:completed>=40?'Active':now<deadline?'Grace period':'Needs review'}
}
const basic=new Set(['Arena Ballon d’Or','Golden Boot','Defensive Excellence','Player of the Season','Player of the Month'])
export function awardPlan(plan){return plan==='Premium'?'Premium':plan==='Pro'?'Pro':'Starter'}
export function tenantAwardCandidates(t,year,plan,month=0,eventId=''){
 const events=eventId?t.events.filter(e=>e.id===eventId):t.events
 const selected={...t,events:month?events.map(e=>({...e,matches:e.matches.filter(m=>m.date?.slice(5,7)===String(month).padStart(2,'0'))})):events}
 const board=networkLeaderboard([selected],year)
 const prior=networkLeaderboard([t],year-1)
 return yearlyAwards(board,prior).filter(a=>a.title!=='Community of the Year'&&(plan!=='Starter'||basic.has(a.title))).map(a=>({...a,title:a.title==='Arena Ballon d’Or'?(month?'Player of the Month':'Ballon d’Or'):a.title}))
}
export const same=isDeepStrictEqual
const resultFields=m=>({a:m.a,b:m.b})
const snapshot=(event,m)=>({match:structuredClone(m),report:structuredClone(event.reports.find(r=>r.id===m.id)||null),lineup:structuredClone(event.lineups?.[m.id]||null)})
export function applyResultChange(event,item,actor,now=Date.now()){
 if(event.closed)return 'Archived competitions are read-only.'
 const m=event.matches.find(x=>x.id===item.id)
 if(!m)return 'Match not found.'
 const reason=String(item.reason||'').trim()
 if(reason.length<10||reason.length>800)return 'Document the reason (10–800 characters).'
 const history=event.resultHistory||[],before=snapshot(event,m),last=history.filter(h=>h.match===m.id).at(-1)
 let after
 if(item.action==='undo'){
  if(!last||last.action==='undo'||!same(before,last.after))return 'No unchanged correction to undo. Use Edit result or Reopen match.'
  after=structuredClone(last.before)
 }else if(item.action==='reopen'){
  if(m.a===''&&!before.report)return 'No result to reopen.'
  after={match:{...m,a:'',b:''},report:null,lineup:null}
 }else if(item.action==='edit'){
  if(![item.a,item.b].every(v=>/^\d{1,3}$/.test(String(v))))return 'Enter both scores (0–999).'
  const a=Number(item.a),b=Number(item.b)
  if(m.round&&a===b)return 'Knockout fixtures require a winner.'
  const old=before.report
  after={match:{...m,a,b},lineup:m.a===a&&m.b===b?before.lineup:null,report:{...old,id:m.id,a,b,status:'Resolved',author:actor.name,by:actor.id,official:actor.name,decision:reason,created:old?.created||new Date(now).toISOString(),closed:new Date(now).toISOString(),approvals:[],matchStats:old&&old.a===a&&old.b===b?old.matchStats:null,coop:old&&old.a===a&&old.b===b?old.coop:[],proof:old&&old.a===a&&old.b===b?old.proof:undefined,counter:undefined,video:null,counterVideo:null,check:'Administrator correction'}}
 }else return 'Unknown result action.'
 // Never invalidate a downstream bracket that already exists; administrators may correct its current round.
 if(!m.rosters&&event.format&&((m.round||0)<(event.round||0)))return 'A later knockout round already exists. Earlier results are locked to protect the bracket.'
 after=JSON.parse(JSON.stringify(after))
 const clone=structuredClone(event),idx=clone.matches.findIndex(x=>x.id===m.id)
 clone.matches[idx]=after.match
 clone.reports=clone.reports.filter(r=>r.id!==m.id)
 if(after.report)clone.reports.push(after.report)
 if(after.lineup)(clone.lineups??={})[m.id]=after.lineup;else if(clone.lineups)delete clone.lineups[m.id]
 if(!m.rosters)delete clone.winner
 const issue=advanceWithoutCoop(clone,advance)
 if(issue)return issue
 clone.resultHistory=[...history,{match:m.id,action:item.action,reason,by:actor.name,at:now,before,after}]
 Object.assign(event,clone)
}
export function changePenalty(event,teams,item,actor,now=Date.now()){
 if(event.closed)return 'Archived competitions are read-only.'
 if(!teams.some(t=>t.id===item.id)||!/^\d{1,3}$/.test(String(item.points)))return 'Choose a team and points (0–999).'
 const reason=String(item.reason||'').trim(),points=Number(item.points)
 if(reason.length<10||reason.length>800)return 'Document the reason (10–800 characters).'
 if(event.format==='Champions Cup'&&event.round)return 'Qualifiers already advanced; deductions are locked.'
 const before=event.penalties?.[item.id]||{penalty:0,reason:''}
 ;(event.penalties??={})[item.id]={penalty:points,reason}
 ;(event.disciplineHistory??=[]).push({team:item.id,before:before.penalty,points,reason,by:actor.name,at:now})
 if(event.format==='League'){delete event.winner;advanceWithoutCoop(event,advance)}
}
