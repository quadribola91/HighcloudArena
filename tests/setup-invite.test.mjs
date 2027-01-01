import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newSetupInvite,validSetupInvite,setupOrigin} from '../lib/setup-invite.mjs'
test('setup links are one-time secrets with 24-hour expiry and no plaintext token storage',()=>{
 const account={active:true,temporary:true}
 const link=newSetupInvite(account,{origin:setupOrigin('https://arena.example.org'),now:1000})
 const token=new URLSearchParams(new URL(link).hash.slice(1)).get('setup')
 assert.equal(token.length,43)
 assert(!JSON.stringify(account).includes(token))
 assert(validSetupInvite(account,token,2000))
 assert(!validSetupInvite(account,token,86401000))
 assert(!validSetupInvite(account,token+'x',2000))
 account.temporary=false
 assert(!validSetupInvite(account,token,2000))
})
test('reissued links and disabled accounts cannot activate',()=>{
 const account={active:true,temporary:true},old=newSetupInvite(account,{now:1000})
 const fresh=newSetupInvite(account,{now:2000})
 const token=link=>new URLSearchParams(new URL(link).hash.slice(1)).get('setup')
 assert(!validSetupInvite(account,token(old),2001))
 assert(validSetupInvite(account,token(fresh),2001))
 account.active=false
 assert(!validSetupInvite(account,token(fresh),2001))
})
test('canonical link must use trusted HTTPS origin',()=>{assert.throws(()=>setupOrigin('http://arena.example.org'));assert.throws(()=>setupOrigin('https://arena.example.org/?other=1'))})
