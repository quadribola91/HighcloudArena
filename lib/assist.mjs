const guide=[
 [/friend|member|chat/i,'Open Members and select Add friend. Once they accept, open Friends and select Chat. Only the two participants can view that chat in the app.'],
 [/result|match|score|upload|disput/i,'From Dashboard, open Upload result and select the fixture. Check the score and screenshot before submitting. The opponent can approve or dispute it. A league admin resolves disputes.'],
 [/payment|bill|report|subscri|plan/i,'Player reports cost ₦500 per month. Select My reports to request access. League admins use Plans & billing. HighCloud confirms manual payments. Use Message support for payment questions.'],
 [/password|login|sign in|access/i,'Select Forgot password on the sign-in form to request a reset code. If email is unavailable, ask your league admin for a reset. Never share your code or password in chat.'],
 [/competition|league|fixture/i,'Admins can open Competitions to schedule a League, Cup or Champions Cup. Members can see their next games under Fixtures.']
]
export async function assist(turns){
 const text=turns.at(-1).content
 const fallback={ai:false,answer:guide.find(([re])=>re.test(text))?.[1]||'I can explain match uploads, subscriptions, passwords and friends. For other questions, use Message support or WhatsApp.'}
 if(!process.env.OPENAI_API_KEY)return fallback
 try{
 const res=await fetch('https://api.openai.com/v1/responses',{method:'POST',signal:AbortSignal.timeout(20000),
 headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},
 body:JSON.stringify({model:process.env.HIGHCLOUD_AI_MODEL||'gpt-4.1-mini',store:false,max_output_tokens:350,
 instructions:'You are HighCloudInc Arena gaming management support. Answer briefly in the user’s language using these facts. You cannot inspect accounts, send messages, approve payments or change anything. Never ask for credentials or payment details, give external links or invent policies. For other issues suggest Message support or the official WhatsApp button. '+guide.map(g=>g[1]).join(' '),
 input:turns})})
 if(!res.ok)return fallback
 const data=await res.json()
 const answer=data.output.flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join(' ').trim()
 return answer?{ai:true,answer}:fallback
 }catch{return fallback}
}

