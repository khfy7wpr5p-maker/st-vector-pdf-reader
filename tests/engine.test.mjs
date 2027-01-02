import test from 'node:test'
import assert from 'node:assert/strict'
import { engineDecision, chooseRoute } from '../web/engine.mjs'

const reading = {notes:3,bars:1,unread:[],notices:[], musicxml:'<score-partwise/>'}

test('do not invoke the vector engine on a scan or a text-only page', () => {
  const route = (...kinds) => chooseRoute(kinds.map(kind=>({kind})))
  assert.equal(route('scan'), 'omr')
  assert.equal(route('vector','scan'), 'review')
  assert.equal(route('vector','mixed'), 'review')
  assert.equal(route('text'), 'text')
  assert.equal(route('unknown'), 'review')
  assert.equal(route('vector','vector'), 'copyist')
  assert.equal(route(), 'review')
})

test('unread measures are review cases, never approved silent measures', () => {
  const problem = {bar:5, staff:'V1', why:'duration', place:{page:1}}
  const result = engineDecision({...reading,unread:[problem]}, () => true)
  assert.equal(result.state,'review')
  assert.equal(result.unread[0].bar,5)
  assert.ok(!result.xml)
})

test('reject malformed or empty results, preserve exact MusicXML only after validation', () => {
  for (const bad of [null, {}, {...reading,notes:0}, {...reading,bars:-1},
    {...reading,unread:null}, {...reading,notices:undefined}, {...reading,musicxml:''}]) {
    assert.equal(engineDecision(bad,()=>true).state,'rejected')
  }
  assert.equal(engineDecision(reading,()=>false).state,'rejected')
  const approved = engineDecision(reading,()=>true)
  assert.equal(approved.state,'ready')
  assert.equal(approved.xml,reading.musicxml)
})

test('a warning cannot silently turn into a complete score', () => {
  const result = engineDecision({...reading, notices:['lost staff']},()=>true)
  assert.equal(result.state,'review')
  assert.ok(!result.xml)
})

import {compareEvidence} from '../web/score.mjs'
const printed = [{chords:[{symbol:'Am'},{symbol:'E'},{symbol:'Dm'}]}]
const extracted = ['Am','E','Dm'].map((symbol,i)=>({symbol,measure:i+1}))
test('missing glyphs and ambiguous or shifted chord labels block export',()=>{
  assert.equal(compareEvidence(printed,extracted,[]).length,0)
  assert.ok(compareEvidence(printed,extracted,[2]).length)
  assert.ok(compareEvidence(printed,extracted.slice(0,1),[]).length)
  assert.ok(compareEvidence(printed,[extracted[1],extracted[0],extracted[2]],[]).length)
  assert.ok(compareEvidence([{chords:[{symbol:'Am',review:true}]}],extracted.slice(0,1),[]).length)
})

test('only an explicit estimate on a validated reading carries the pickup hint', () => {
  const input={...reading,estimatedPickup:true}
  assert.equal(engineDecision(input,()=>true).estimatedPickup,true)
  for(const value of [reading,{...reading,estimatedPickup:'yes'},{...input,notices:['review']}]) {
    assert.equal(engineDecision(value,()=>true).estimatedPickup,undefined)
  }
  assert.equal(engineDecision(input,()=>false).estimatedPickup,undefined)
})

test('a scanned book with text on some pages still needs optical recognition',()=>{
  const scan={kind:'scan',images:1,paths:0}
  const heading={kind:'mixed',images:1,paths:2}
  assert.equal(chooseRoute([scan,heading]),'omr')
  assert.equal(chooseRoute([scan,{...heading,paths:9}]),'review')
  assert.equal(chooseRoute([{kind:'mixed'}]),'review')
  assert.equal(chooseRoute([scan,{kind:'empty'}]),'review')
})

test('review explains blank previews, uncertain TAB measures and chord-only warnings',async()=>{
  const {reviewMessage}=await import('../web/engine.mjs')
  const pages=[{kind:'vector'}]
  assert.match(reviewMessage({},[{kind:'empty'}]),/çözünürlük/)
  const result={bars:8,unread:[{bar:3},{bar:3},{bar:4}],notices:['left out: the tablature (its staves of six lines)']}
  assert.match(reviewMessage(result,pages),/8 ölçüden 2 tanesi.*TAB.*Çalma ve MusicXML indirme kapalı/)
  assert.match(reviewMessage({score:{},notices:['warning']},pages),/Notaları dinleyebilirsiniz.*MusicXML indirme kapalı/)
  assert.doesNotMatch(reviewMessage({},pages),/TAB|dinleyebilirsiniz/)
})
