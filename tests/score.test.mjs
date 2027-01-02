import {test} from 'node:test'
import assert from 'node:assert/strict'
import {timeline,compareEvidence} from '../web/score.mjs'

const note = (pitch,duration,extra={})=>({op:'note',pitch,duration,...extra})
const label = (symbol,offset=0)=>({op:'harmony',symbol,offset})
const div = value=>({op:'divisions',value})

test('octave lines follow each staff across barlines and backups without changing audio',()=>{
  const shift = type=>({op:'octave',type,staff:'1',number:'1',size:'8'})
  for (const [type,amount] of [['up',1],['down',-1]]) {
    const first=[div(1),note(60,1),shift(type),note(64,1)]
    const last=[note(61,1),shift('stop'),note(62,1),
      {op:'backup',duration:2},note(63,1,{voice:'2'}),note(65,1,{staff:'2'})]
    const out=timeline([[first,[note(60,1)],last]])
    assert.deepEqual(out.measures.flatMap(bar=>bar.notes.map(n=>n.printedShift)),
      [undefined,amount,amount,amount,undefined,amount,undefined])
    const plain=[first,[note(60,1)],last].map(row=>row.filter(item=>item.op!=='octave'))
    assert.deepEqual(out.events,timeline([plain]).events)
  }
  assert.equal(timeline([[[div(1),shift('up'),shift('stop'),note(60,1)]]]),null)
  assert.equal(timeline([[[div(1),shift('down'),note(60,1)]]]),null)
})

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

test('a held bass may become the only voice at the barline without stealing the upper unison',()=>{
  const upper={voice:'1',staff:'1'},bass={voice:'2',staff:'1'}
  const first=[div(1),note(72,3,upper),note(60,1,upper),{op:'backup',duration:4},
    note(60,4,{...bass,tieStart:true})]
  const stop={...upper,tieStop:true}
  const out=timeline([[first,[note(60,2,{...stop,tieStart:true}),note(60,2,stop)]]])
  assert.deepEqual(out?.events.filter(n=>n.pitch===60),[
    {pitch:60,start:0,duration:8},{pitch:60,start:3,duration:1},
  ])
  assert.equal(out.measures[1].notes[0].voice,'1')
  for(const second of [
    [note(60,2,{...stop,staff:'2'})],
    [note(61,2,stop)],
    [note(null,1,upper),note(60,2,stop)],
    [note(60,2,stop),{op:'backup',duration:2},note(52,2,bass)],
    [note(60,2,upper)],
  ]) assert.equal(timeline([[first,second]]),null)
  assert.equal(timeline([[[div(1),note(60,4,{...bass,tieStart:true})],[note(60,2,stop)]]]),null)
  assert.equal(timeline([[[...first.slice(0,-1),note(60,3,{...bass,tieStart:true})],[note(60,2,stop)]]]),null)
})
test('a held chord can become the only voice on the lower piano staff',()=>{
  const top={staff:'1',voice:'1'}
  const moving={staff:'2',voice:'5'}
  const bass={staff:'2',voice:'6',tieStart:true}
  const stop={...moving,tieStop:true}
  const back={op:'backup',duration:2}
  const first=[div(1),note(72,2,top),back,note(55,2,moving),back,
    note(48,2,{...bass,spelling:'c3'}),note(55,2,{...bass,chord:true})]
  const last=[note(72,2,top),back,note(48,2,{...stop,spelling:'c3'}),note(55,2,{...stop,chord:true})]
  const out=timeline([[first,last]])
  assert.deepEqual(out?.events.filter(n=>n.pitch<72),[
    {pitch:55,start:0,duration:2},{pitch:48,start:0,duration:4},{pitch:55,start:0,duration:4},
  ])
  assert.deepEqual(out.measures[1].notes.map(n=>n.voice),['1','5','5'])
  for (const change of [{staff:'1'},{voice:'4'},{spelling:'bs2'},{tieStop:false}]) {
    const second=last.with(2,{...last[2],...change})
    assert.equal(timeline([[first,second]]),null)
  }
  assert.equal(timeline([[first,[...last,back,note(50,2,{...moving,voice:'6'})]]]),null)
  const extra=[...first,back,note(50,2,{...moving,voice:'7'})]
  assert.equal(timeline([[extra,last]]),null)
  const other=row=>row.map(n=>n.staff==='2'?{...n,staff:'3'}:n)
  assert.equal(timeline([[other(first),other(last)]]),null)
})

test('a lower beam can tie into an upper chord written first in the same measure',()=>{
  const high={staff:'1',voice:'2'}
  const low={staff:'2',voice:'5'}
  const stop={...high,tieStop:true,spelling:'c4'}
  const start={...low,staff:'1',tieStart:true,spelling:'c4'}
  const row=[div(2),note(67,4,high),note(60,4,stop),note(64,4,{...high,chord:true}),
    {op:'backup',duration:8},note(55,3,low),note(60,1,start),note(52,4,low)]
  const play=bar=>timeline([[bar]])
  const score=play(row)
  assert.deepEqual(score?.events.filter(n=>n.pitch===60),[{pitch:60,start:1.5,duration:2.5}])
  assert.deepEqual(score.measures[0].notes.filter(n=>n.pitch===60).map(n=>n.voice),['2','5'])
  for (const change of [{voice:'6'},{staff:'2'},{duration:2},{pitch:61},{spelling:'bs3'},{cue:true}]) {
    assert.equal(play(row.with(6,{...row[6],...change})),null)
  }
  assert.equal(play(row.with(2,{...row[2],tieStop:false})),null)
  assert.equal(play(row.with(5,note(55,3,{...low,staff:'1'}))),null)
  assert.equal(play(row.with(3,note(60,4,{...stop,chord:true}))),null)
})

test('invalid timing or impossible pitches do not start playback',()=>{
  for (const bar of [[note(60,2)], [div(1),note(61,0)], [div(1),note(60.5,4)],
    [div(1),note(60,1,{chord:true})],[div(2),{op:'backup',duration:1},note(67,4)]]) {
    assert.equal(timeline([[bar]]),null)
  }
})

test('a silent cue keeps the printed position and elapsed time without sounding',()=>{
  const out=timeline([[[div(2),note(60,2,{cue:true}),note(60,2)]]])
  assert.equal(out.measures[0].notes.length,2)
  assert.deepEqual(out.events,[{pitch:60,start:1,duration:1}])
  assert.equal(out.end,2)
})
