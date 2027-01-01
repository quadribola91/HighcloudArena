// Validate claims, not proof of identity. The platform team independently reviews evidence.
export function validateApplication(input,{email,phone,url,inbox,validEmail,emailId,cleanEmail}){
 const val=k=>String(input[k]??'').trim()
 const memberCount=Number(input.memberCount),handle=val('handle'),evidenceUrl=val('evidenceUrl')
 const refs=[1,2,3].map(i=>({name:val('refName'+i),email:cleanEmail(val('refEmail'+i)),phone:val('refPhone'+i)}))
 const httpsLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&value.length<=350?u:null}catch{return null}}
 if(!Number.isSafeInteger(memberCount)||memberCount<10||memberCount>1000000||handle.length<2||handle.length>100||!httpsLink(evidenceUrl))return {error:'At least 10 active members, a public admin handle and HTTPS evidence are required.'}
 if(refs.some(r=>r.name.length<2||r.name.length>90||!validEmail(r.email)||r.email.length>254||!/^\+[1-9]\d{6,14}$/.test(r.phone)||emailId(r.email)===emailId(email)||r.phone===phone)||new Set(refs.map(r=>emailId(r.email))).size!==3||new Set(refs.map(r=>r.phone)).size!==3)return {error:'Provide three distinct consenting administrator references other than yourself.'}
 const fingerprint=u=>{const a=httpsLink(u);return a?a.hostname.toLowerCase()+a.pathname.replace(/\/+$/,'')+a.search:''}
 if(inbox.some(x=>x.kind==='contact'&&x.status!=='Declined'&&(emailId(x.email)===emailId(email)||x.phone===phone||fingerprint(x.url)===fingerprint(url))))return {duplicate:true}
 return {fields:{memberCount,handle,evidenceUrl,references:refs}}
}
