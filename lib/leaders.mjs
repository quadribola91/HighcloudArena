// Only published matches contribute. Prefer a single score-matched screenshot per match.
export function leaders(t,event){
 const teams=new Map((event.snapshot||t.teams).map(x=>[x.id,x.name]))
 const tables=new Map(),scorers=new Map(),keepers=new Map()
 const rows=new Map()
 for(const row of t.records||[]){
 if(!rows.has(row.match))rows.set(row.match,[])
 rows.get(row.match).push(row)
 }
 function add(map,id,name,team,value){
 const key=JSON.stringify([id,name.toLowerCase()])
 const entry=map.get(key)||{name,team,value:0}
 entry.value+=value;map.set(key,entry)
 }
 for(const m of event.matches){
 if(m.a===''||m.b==='')continue
 const evidence=rows.get(m.id)||[]
 const verified=evidence.filter(r=>{
 const home=r.side!=null?r.side===0:r.team===teams.get(m.home)
 return r.goals===(home?m.a:m.b)&&r.against===(home?m.b:m.a)
 })
 const sheet=verified.find(r=>r.sheet&&Object.keys(r.sheet).length)
 for(const [i,id] of [m.home,m.away].entries()){
 const name=teams.get(id)||'Former team'
 const team=tables.get(id)||{name,games:0,goals:0,wins:0,clean:0}
 tables.set(id,team)
 team.games++
 const goals=i?m.b:m.a,against=i?m.a:m.b
 team.goals+=goals;team.wins+=Number(goals>against);team.clean+=Number(against===0)
 const details=event.lineups?.[m.id]?.[i]
 for(const player of details?.players||[])add(scorers,id,player.name,name,player.goals)
 const values=sheet?Object.fromEntries(Object.entries(sheet.sheet).map(([k,pair])=>[k,pair[i]])):verified.find(x=>x.team===name)?.values||{}
 for(const key of ['Possession %','Successful passes','Saves','Shots','Shots on target','Tackles','Interceptions','Passes','Corner kicks','Fouls','Free kicks','Offsides','Crosses']){
 if(!Number.isFinite(values[key]))continue
 team[key]??={sum:0,count:0}
 team[key].sum+=values[key];team[key].count++
 }
 if(Number.isFinite(values.Saves))add(keepers,id,details?.keeper||'Team goalkeeper',name,values.Saves)
 }
 }
 const sort=list=>[...list].sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name))
 const result={'Top scorers':sort(scorers.values()),'Goalkeepers · saves':sort(keepers.values())}
 for(const [key,label] of Object.entries({goals:'Goals by team','Possession %':'Average possession %','Successful passes':'Successful passes',wins:'Wins',clean:'Clean sheets',Shots:'Shots','Shots on target':'Shots on target',Tackles:'Tackles',Interceptions:'Interceptions',Passes:'Passes','Corner kicks':'Corner kicks',Fouls:'Fouls','Free kicks':'Free kicks',Offsides:'Offsides',Crosses:'Crosses'})){
 result[label]=sort([...tables.values()].filter(t=>t[key]!=null).map(t=>({name:t.name,count:t[key].count||t.games,value:key==='Possession %'?Number((t[key].sum/t[key].count).toFixed(1)):t[key].sum??t[key]})))
 }
 return result
}
export function lineup(item,m){
 if(!m||m.a===''||!Array.isArray(item.sides)||item.sides.length!==2)return
 const out=[]
 for(const [i,s] of item.sides.entries()){
 const keeper=String(s.keeper||'').trim()
 const players=String(s.scorers||'').split('\n').map(x=>x.trim()).filter(Boolean).map(line=>{
 const match=line.match(/^(.{1,60}?)\s*:\s*([1-9]\d{0,2})$/)
 return match&&{name:match[1].trim(),goals:Number(match[2])}
 })
 if(keeper.length>60||players.some(p=>!p?.name)||players.reduce((sum,p)=>sum+p.goals,0)>(i?m.b:m.a))return
 out.push({keeper,players})
 }
 return out
}

