import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {scanCoop,validateCoopPlayers,aggregateCoop,coopFields} from '../lib/coop-ocr.mjs'
const accounts=[{id:'p1',role:'User',team:'home'},{id:'p2',role:'User',team:'away'}]
const row=(extra={})=>Object.assign({handle:'Player',accountId:'p1'},Object.fromEntries(coopFields.map(f=>[f,null])),extra)
test('accepts missing stats but preserves real zero',()=>{
 const [p]=validateCoopPlayers([row({goals:0})],accounts,'home')
 assert.equal(p.goals,0);assert.equal(p.shooting,null)
})
test('rejects cross-team, duplicate, and invalid statistics',()=>{
 assert.throws(()=>validateCoopPlayers([row({accountId:'p2'})],accounts,'home'))
 assert.throws(()=>validateCoopPlayers([row(),row()],accounts,'home'))
 assert.throws(()=>validateCoopPlayers([row({goals:-1})],accounts,'home'))
})
test('verified data only, deduplicates supplemental pages per match',()=>{
 const p=row({totalPoints:100,goals:0})
 const results=aggregateCoop([{coop:[{status:'Verified',players:[p]},{status:'Verified',players:[row({shooting:25})]},{status:'Pending',players:[row({goals:8})]}]},{coop:[{status:'Verified',players:[row({totalPoints:200})]}]}])
 assert.equal(results.length,1);assert.equal(results[0].matches,2);assert.equal(results[0].totalPoints,300);assert.equal(results[0].goals,0);assert.equal(results[0].shooting,25);assert.equal(results[0].duelling,null)
})
test('conflicting verified pages cannot be merged',()=>assert.throws(()=>aggregateCoop([{coop:[{status:'Verified',players:[row({goals:1})]},{status:'Verified',players:[row({goals:2})]}]}])))
test('invalid image rejected before native OCR',async()=>assert.rejects(scanCoop('data:image/png;base64,YQ==')))
const cases=[
 ['COOP_FULL_SAMPLE',[[1820,408,115,708,188,173,228,1],[1494,352,114,541,294,64,129,1],[1759,323,240,554,276,217,149,2]]],
 ['COOP_COMPACT_SAMPLE',[[1700,294,360,null,null,null,null,null],[1495,242,21,null,null,null,null,null],[1212,215,138,null,null,null,null,null]]],
 ['COOP_TWO_SAMPLE',[[1559,240,96,748,228,68,179,1],[798,175,37,279,206,26,75,0]]]
]
for(const [key,expected] of cases)test('reference screenshot '+key,{skip:!process.env[key]},async()=>{
 const content=await readFile(process.env[key])
 const {players}=await scanCoop('data:image/webp;base64,'+content.toString('base64'))
 assert.deepEqual(players.map(p=>coopFields.map(f=>p[f])),expected)
})
