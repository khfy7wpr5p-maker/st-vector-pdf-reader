import {test} from 'node:test'
import assert from 'node:assert/strict'
import {timeline} from '../web/score.mjs'
import {locate} from '../web/positions.mjs'
import * as harmony from '../web/harmony.mjs'

const div={op:'divisions',value:2}
const note=(pitch=69,duration=8,extra={})=>({op:'note',staff:'1',pitch,duration,...extra})
const chord=(symbol='Am',offset=0,extra={})=>({op:'harmony',symbol,offset,...extra})
const label=(x,symbol='Am',y=50,page=1)=>({symbol,source:symbol,page,review:false,beat:null,
  box:{x,y,w:18,h:12}})
const bar=(i,page=0)=>({bar:String(i+1),system:page,page,
  frame:[20+130*i,90,150+130*i,130],staves:[['I',90,130]]})
const sheet=(chords,number=1)=>({chords,number,width:500,height:320})
function bind(parts,pages,bars,extra={}) {
  const score=timeline(parts)
  assert.ok(score?.events.length,'the written notes must remain playable')
  const layout={pages:pages.map(()=>[500,320]),bars,marks:[],...extra}
  score.frames=locate(score,layout,pages)
  const linked=harmony.bindHarmony(score,layout,pages)
  return {...linked,events:score.events}
}
function one(row,items,extra={}) {
  return bind([[[div,...row]]],[sheet(items)],[bar(0)],extra)
}
test('two printed occurrences use the cursor and offsets even during a rest',()=>{
  const labels=[label(36),label(99)]
  const result=one([chord(),note(69,2),note(null,4),chord('Am',-2),note(64,2)],labels)
  assert.deepEqual(result.notices,[])
  assert.deepEqual(result.events.map(n=>n.start),[0,3])
  assert.deepEqual(result.markers.map(m=>[m.start,m.box.x]),[[0,36],[2,99]])
  assert.deepEqual(labels.map(c=>[c.quarter,c.measure,c.beat]),[[0,1,null],[2,1,null]])
  const moved=one([chord(),chord('Am',4),note()],[label(31),label(64)])
  assert.deepEqual(moved.markers.map(m=>m.start),[0,2])
})
test('the same names in the wrong measure or on the wrong page are insufficient',()=>{
  const parts=[[[div,chord(),note()],[chord(),note()]]]
  for(const result of [
    bind(parts,[sheet([label(36),label(104)])],[bar(0),bar(1)]),
    bind(parts,[sheet([label(36),label(187)]),sheet([],2)],[bar(0),bar(1,1)]),
    one([chord(),note()],[label(36,'Am',50,2)]),
    one([chord(),note()],[label(36,'Am',200)]),
    one([chord(),note()],[label(142)]),
    one([chord(),note()],[label(36)],{bars:[]}),
  ]) {
    assert.ok(result.notices.length)
    assert.equal(result.markers.filter(m=>!m.clear).length,0)
  }
})
test('only the uncertain measure loses tracking, including an N.C. boundary',()=>{
  const middle=label(201,'Em')
  const result=bind([[[div,chord(),note()],[chord('E'),note()],[chord('N.C.'),chord('Dm',4),note()]]],
    [sheet([label(48),middle,label(309,'N.C.'),label(372,'Dm')])],[bar(0),bar(1),bar(2)])
  assert.ok(result.notices.length)
  assert.deepEqual(result.markers.map(m=>[m.start,m.clear?'clear':m.symbol]),
    [[0,'Am'],[4,'clear'],[8,'clear'],[10,'Dm']])
  assert.equal(middle.quarter,undefined)
  assert.equal(result.events.length,3)
})
test('a conflicting offset cannot mute a valid melody or leak into the next bar',()=>{
  for(const offset of [-1,8,9,NaN,Infinity]) {
    const result=bind([[[div,chord('Am',offset),note()],[chord('Dm'),note()]]],
      [sheet([label(33),label(166,'Dm')])],[bar(0),bar(1)])
    assert.ok(result.notices.length)
    assert.deepEqual(result.events.map(e=>e.start),[0,4])
    assert.deepEqual(result.markers.filter(m=>!m.clear).map(m=>m.symbol),['Dm'])
  }
})
test('root, quality, bass, ambiguity, overlap and conflicting occurrence order are checked',()=>{
  for(const items of [[label(48,'Bbmaj7/F')],[label(48,'Bbm7/D')],[label(48,'Bmaj7/D')],
    [{...label(48,'Bbmaj7/D'),review:true}],[],[label(48,'Bbmaj7/D'),label(81,'Bbmaj7/D')]]) {
    assert.ok(one([chord('Bbmaj7/D'),note()],items).notices.length)
  }
  assert.equal(one([chord('Bbmaj7/D'),note()],[label(48,'BbM7/D')]).notices.length,0)
  assert.ok(one([chord(),chord('E',4),note()],[label(88),label(44,'E')]).notices.length)
  assert.ok(one([chord(),chord('E',4),note()],[label(48),label(49,'E')]).notices.length)
  assert.ok(one([chord(),chord('E'),note()],[label(48),label(99,'E')]).notices.length)
})
test('match the staff in the correct part, not just the measure',()=>{
  const bars=[{...bar(0),frame:[20,90,150,250],staves:[['I',90,130],['II',210,250]]}]
  const parts=[[[div,note()]],[[div,chord(),note(62)]]]
  const wrong=bind(parts,[sheet([label(50)])],bars)
  assert.ok(wrong.notices.length)
  const right=bind(parts,[sheet([label(50,'Am',175)])],bars)
  assert.equal(right.notices.length,0)
  assert.equal(right.markers[0].part,1)
  const piano=[[[div,chord('Am',0,{staff:'2'}),note(),{op:'backup',duration:8},note(62,8,{staff:'2'})]]]
  assert.ok(bind(piano,[sheet([label(50)])],bars).notices.length)
  assert.equal(bind(piano,[sheet([label(50,'Am',175)])],bars).notices.length,0)
})

test('approximate boxes split from a PDF text run allow manual review only',async()=>{
  const {analysePage}=await import('../web/analysis.mjs')
  const {chords}=analysePage({words:[{text:'Am   E',x:25,y:68,w:100,h:12}],
    paths:9,images:0,width:500,height:320,number:1})
  const result=one([chord(),chord('E',4),note()],chords)
  assert.ok(result.notices.length)
  assert.deepEqual(chords.map(c=>[c.symbol,c.review,c.quarter]),[['Am',false,undefined],['E',false,undefined]])
})

test('rechecking the same PDF never leaves a stale verified time on an uncertain symbol',()=>{
  const items=[label(45)]
  assert.equal(one([chord(),note()],items).notices.length,0)
  assert.ok(one([chord('A'),note()],items).notices.length)
  assert.equal(items[0].quarter,undefined)
  assert.equal(items[0].measure,undefined)
})

test('different pages with an identical chord retain separate positions and times',()=>{
  const result=bind([[[div,chord(),note()],[chord(),note()]]],
    [sheet([label(48)]),sheet([label(190,'Am',50,2)],2)],[bar(0),bar(1,1)])
  assert.deepEqual(result.markers.map(m=>[m.start,m.page,m.box.x]),[[0,1,48],[4,2,190]])
  assert.deepEqual(result.notices,[])
})

test('a gap in page evidence permanently ends the old chord even when no new name follows',()=>{
  const damaged={...bar(1),frame:[210,90,150,130]}
  const result=bind([[[div,chord(),note()],[note()],[note()]]],
    [sheet([label(43)])],[bar(0),damaged,bar(2)])
  assert.deepEqual(result.markers.map(m=>[m.start,m.clear?'clear':m.symbol]),[[0,'Am'],[4,'clear']])
  assert.equal(result.events.length,3)
})

test('unreadable review data cannot authorize a harmony',()=>{
  for (const questions of [[null],{},[{bars:['1']}],[{bars:42}]]) {
    const result=one([chord(),note()],[label(44)],{questions})
    assert.ok(result.notices.length)
    assert.equal(result.markers.some(m=>!m.clear),false)
    assert.equal(result.events.length,1)
  }
})

test('two different chords in one bar change at the XML offset without creating sound',()=>{
  const items=[label(33),label(108,'E')]
  const result=one([chord(),note(69,4),chord('E',1),note(64,4)],items)
  assert.deepEqual(result.notices,[])
  assert.deepEqual(result.markers.map(m=>[m.symbol,m.start]),[['Am',0],['E',2.5]])
  assert.deepEqual(result.events.map(n=>n.start),[0,2])
  assert.deepEqual(items.map(c=>c.quarterInMeasure),[0,2.5])
})
