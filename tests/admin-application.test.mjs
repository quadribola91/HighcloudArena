import test from 'node:test'
import assert from 'node:assert/strict'
import {validateApplication} from '../lib/admin-application.mjs'
const cleanEmail=v=>String(v||'').trim().toLowerCase()
const emailId=v=>cleanEmail(v).replace(/@googlemail\.com$/,'@gmail.com').replace(/^([^@]+)@gmail\.com$/,(_,name)=>name.split('+')[0].replaceAll('.','')+'@gmail.com')
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
const context={email:'admin@example.org',phone:'+2348011111111',url:'https://example.org/group/',inbox:[],validEmail,emailId,cleanEmail}
const data={memberCount:10,handle:'communityadmin',evidenceUrl:'https://example.org/proof',
 refName1:'Reference one',refEmail1:'one@gmail.com',refPhone1:'+2348011111112',
 refName2:'Reference two',refEmail2:'two@example.org',refPhone2:'+2348011111113',
 refName3:'Reference three',refEmail3:'three@example.org',refPhone3:'+2348011111114'}
const check=(changes={},ctx={})=>validateApplication({...data,...changes},{...context,...ctx})
test('accept valid claims for independent review',()=>assert.equal(check().fields.references.length,3))
test('reject fewer than ten active members or fractional counts',()=>{assert.ok(check({memberCount:9}).error);assert.ok(check({memberCount:10.5}).error)})
test('reject same reference, alias or applicant as reference',()=>{assert.ok(check({refEmail2:'o.ne+tag@gmail.com'}).error);assert.ok(check({refPhone2:data.refPhone1}).error);assert.ok(check({refEmail3:context.email}).error)})
test('reject non-HTTPS and credential-bearing verification links',()=>{assert.ok(check({evidenceUrl:'http://example.org/a'}).error);assert.ok(check({evidenceUrl:'https://user:secret@example.org/a'}).error)})
test('deduplicate active applications by normalized community URL',()=>assert.equal(check({}, {inbox:[{kind:'contact',status:'Pending',email:'different@example.org',phone:'+2348111111111',url:'https://EXAMPLE.org/group'}]}).duplicate,true))
test('declined applicant can correct and reapply',()=>assert.ok(check({}, {inbox:[{kind:'contact',status:'Declined',email:context.email,phone:context.phone,url:context.url}]}).fields))
