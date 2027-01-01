import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'
const hash=v=>createHash('sha256').update(v).digest('hex')
export function setupOrigin(input=process.env.ARENA_PUBLIC_URL||'https://highcloudinc-arena.onrender.com'){
 const url=new URL(input)
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Use a canonical HTTPS Arena origin.')
 return url.origin
}
export function newSetupInvite(account,{now=Date.now(),origin=setupOrigin()}={}){
 const token=randomBytes(32).toString('base64url')
 account.setupInvite={digest:hash(token),expires:now+86400000}
 return origin+'/#setup='+token
}
export function validSetupInvite(account,token,now=Date.now()){
 const invite=account?.setupInvite
 return !!(account?.active&&account.temporary&&invite&&invite.expires>now&&typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token)&&/^[a-f0-9]{64}$/.test(invite.digest)&&timingSafeEqual(Buffer.from(invite.digest,'hex'),Buffer.from(hash(token),'hex')))
}
