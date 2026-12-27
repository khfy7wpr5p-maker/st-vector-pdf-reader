import {test} from 'node:test'
import assert from 'node:assert/strict'
import {timeline,compareEvidence} from '../web/score.mjs'

const note = (pitch,duration,extra={})=>({op:'note',pitch,duration,...extra})
const label = (symbol,offset=0)=>({op:'harmony',symbol,offset})
const div = value=>({op:'divisions',value})

test('only notes sound, harmony markers use the XML cursor and offsets',()=>{
  const out = timeline([[
    [div(2),label('Am'),note(69,4),label('E',-1),note(64,4)],
    [label('Dm'),note(74,8)],
  ]])
  assert.deepEqual(out.events,[
    {pitch:69,start:0,duration:2},{pitch:64,start:2,duration:2},{pitch:74,start:4,duration:4},
  ])
  assert.deepEqual(out.markers.map(m=>[m.symbol,m.start,m.measure]),[['Am',0,1],['E',1.5,1],['Dm',4,2]])
  assert.equal(out.end,8)
})

test('9/8 without chord symbols, rests and changes of division keep their duration',()=>{
  const out = timeline([[
    [div(2),note(62,3),note(null,3),note(64,3)],
    [div(4),note(69,18)],
  ]])
  assert.deepEqual(out.markers,[])
  assert.deepEqual(out.events.map(e=>e.start),[0,3,4.5])
  assert.equal(out.end,9)
})

test('voices and simultaneous written notes share time without adding accompaniment',()=>{
  const out=timeline([[
    [div(4),note(60,8),note(64,8,{chord:true}),{op:'backup',duration:8},note(48,8)],
    [label('Dm'),note(62,4)],
  ]])
  assert.deepEqual(out.events.map(e=>e.start),[0,0,0,2])
  assert.equal(out.markers[0].start,2)
})

test('an empty measure or forward-only gap cannot be exported as a silent rest',()=>{
  const score=timeline([[[div(1),note(60,4)],[label('G'),{op:'forward',duration:4}]]])
  assert.deepEqual(score.gaps,[2])
  assert.ok(compareEvidence([],score.markers,score.gaps).length)
})
test('tying and multiple parts preserve note starts',()=>{
  const out=timeline([
    [[div(1),note(60,4,{tieStart:true})],[note(60,4,{tieStop:true})]],
    [[div(2),note(null,8)],[note(67,8)]],
  ])
  assert.deepEqual(out.events,[{pitch:60,start:0,duration:8},{pitch:67,start:4,duration:4}])
})
test('invalid timing or impossible pitches do not start playback',()=>{
  for (const bar of [[note(60,2)], [div(1),note(61,0)], [div(1),note(60.5,4)],
    [div(1),note(60,1,{chord:true})],[div(2),{op:'backup',duration:1},note(67,4)]]) {
    assert.equal(timeline([[bar]]),null)
  }
})
