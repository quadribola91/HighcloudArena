export function trialNotices(t,now=Date.now()){
 const day=86400000,end=t.trialEnd,start=t.createdAt||end-60*day
 if(!end||now>=end||t.orders.some(o=>o.status==='Approved'&&['Starter','Pro','Premium'].includes(o.code)&&o.until>end))return []
 const list=[]
 function add(at){
 if(at<start||at>now)return
 const remaining=Math.ceil((end-at)/day)
 list.push({id:'trial-'+end+'-'+at,at,text:'Trial reminder · '+remaining+' days remaining on '+new Date(at).toISOString().slice(0,10)+'. Ends '+new Date(end).toISOString().slice(0,10)+'.'})
 }
 for(let at=start+5*day;at<end-14*day;at+=5*day)add(at)
 for(let at=end-14*day;at<end;at+=3*day)add(at)
 return list
}
