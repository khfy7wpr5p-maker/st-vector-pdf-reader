import test from 'node:test'
import assert from 'node:assert/strict'
import {timeline} from '../web/score.mjs'
import * as tracking from '../web/positions.mjs'

const div = {op:'divisions',value:2}
const n = (pitch=69,duration=2,extra={}) => ({op:'note',pitch,duration,staff:'1',voice:'1',...extra})
const bar = (id='1',page=0)=>({bar:id,page,system:page,frame:[20,40,270,80],staves:[['V1',40,80]]})
const mark = (x,pitch='a4',options={})=>({bar:'1',staff:'V1',page:0,at:[x,55],pitch,length:'4',...options})
const paper = (number=1)=>({number,width:300,height:200})
function frames(row,marks,overrides={}) {
  const score = timeline([[[div,...row]]])
  return tracking.locate(score,{pages:[[300,200]],bars:[bar()],marks,...overrides},[paper()])
}
test('the written timeline keeps separate tied heads while the sound is sustained',()=>{
  const score = timeline([[[div,n(69,2,{tieStart:true})],[n(69,2,{tieStop:true})]]])
  assert.equal(score.events.length,1)
  assert.equal(score.measures?.length,2)
  const layout = {pages:[[300,200],[300,200]],bars:[bar(),bar('2',1)],
    marks:[mark(36),mark(77,'a4',{bar:'2',page:1})]}
  const states = tracking.locate(score,layout,[paper(),paper(2)])
  assert.deepEqual(states.map(f=>[f.start,f.page,f.heads[0].x]),[[0,1,36],[1,2,77]])
})

test('a rest clears the preceding note, repeated pitches follow musical and horizontal order',()=>{
  const states = frames([n(),n(null),n()],[mark(122),mark(40)])
  assert.deepEqual(states.map(f=>[f.start,f.heads.map(h=>h.x)]),[[0,[40]],[1,[]],[2,[122]]])
})

test('multiple voices keep their own ends, including simultaneous and dotted notes',()=>{
  const row=[n(69,4),n(72,2,{chord:true}),{op:'backup',duration:4},n(64,3,{voice:'2'}),n(null,1,{voice:'2'})]
  const states=frames(row,[mark(40,'e4',{length:'4.',at:[40,70]}),mark(40,'a4',{length:'2'}),mark(40,'c5',{at:[40,45]})])
  assert.deepEqual(states.map(f=>[f.start,f.heads.length]),[[0,3],[1,2],[1.5,1]])
})

test('missing, conflicting or ambiguous heads only highlight the verified measure',()=>{
  for(const marks of [[], [mark(40),mark(90)], [mark(40,'b4')], [mark(400)], [mark(40,'a4',{length:'8'})],
    [mark(35,'a4',{staff:'V2'})], [mark(30,'a4',{page:1})]]) {
    const [state]=frames([n()],marks)
    assert.deepEqual(state.heads,[])
    assert.deepEqual(state.frame,[20,40,270,80])
  }
  assert.deepEqual(frames([n(),n()],[mark(40),mark(40)])[0].heads,[])
  assert.deepEqual(frames([n(),n(69,2,{chord:true})],[mark(40),mark(42)])[0].heads,[])
  assert.deepEqual(frames([n()],[mark(40)],{questions:[{bars:['1']}]})[0].heads,[])
})

test('a doubled chord pitch lights both distinct heads, then advances to the repeat',()=>{
  const pair=[n(),n(69,2,{chord:true})]
  const result=frames([...pair,n()],[mark(80),mark(52),mark(40)])
  assert.deepEqual(result.map(f=>f.heads.map(h=>h.x)),[[40,52],[80]])
  const regular=[mark(40),mark(52)]
  for(const [row,marks] of [
    [[n(),n(69,2,{voice:'2',chord:true})],regular],
    [[n(),{op:'backup',duration:2},n()],regular],
    [[n(),n(69,4,{chord:true})],[mark(40),mark(52,'a4',{length:'2'})]],
    [[...pair,n(69,2,{chord:true})],[...regular,mark(64)]],
    [pair,[mark(40),mark(52,'a4',{at:[52,60]})]],
    [pair,[mark(40),mark(68)]],
    [pair,[mark(40),mark(40)]],
  ]) assert.equal(frames(row,marks)[0].barOnly,true)
})
test('unknown pages, ambiguous measures or incompatible layouts never guess a position',()=>{
  for (const bars of [[],[bar('2')],[bar(),bar()],[bar('1',1)],[{...bar(),frame:[200,80,20,40]}]]) {
    assert.equal(frames([n()],[mark(40)],{bars})[0]?.page,undefined)
  }
  assert.equal(frames([n()],[mark(40)],{pages:[[200,300]]})[0]?.page,undefined)
  const score=timeline([[[div,n()]]])
  assert.deepEqual(tracking.locate(score,undefined,[paper()]),[])
  assert.equal(score.events.length,1)
})

test('the same pitch on two staves binds to the correct staff and voice',()=>{
  const score=timeline([[[div,n(69,4)]],[[div,n(),n(null)]]])
  const both={...bar(),frame:[20,40,270,170],staves:[['I',40,80],['II',130,170]]}
  const marks=[mark(40,'a4',{staff:'II',at:[40,145]}),mark(40,'a4',{staff:'I',length:'2'})]
  const locate=()=>tracking.locate(score,{pages:[[300,200]],bars:[both],marks},[paper()])
  assert.deepEqual(locate().map(f=>f.heads.map(h=>h.y)),[[55,145],[55]])
  marks[0].at=[40,60]
  assert.equal(locate()[0].barOnly,true)
})

test('conflicting spelling, physical order, or a position far outside the system falls back to the bar',()=>{
  assert.ok(frames([n(70,2,{spelling:'bf4'})],[mark(40,'as4')])[0].barOnly)
  assert.ok(frames([n(),n(71)],[mark(90),mark(40,'b4')])[0].barOnly)
  assert.ok(frames([n()],[mark(40,'a4',{at:[40,195]})])[0].barOnly)
  assert.ok(frames([n()],[mark(40)],{questions:[null]})[0]?.heads.length===0)
})

test('a trusted bar still turns pages if head coordinates are absent',()=>{
  const score=timeline([[[div,n()],[n()]]])
  const layout={pages:[[300,200],[300,200]],bars:[bar(),bar('2',1)]}
  const states=tracking.locate(score,layout,[paper(),paper(2)])
  assert.deepEqual(states.map(f=>[f.start,f.page,f.barOnly]),[[0,1,true],[1,2,true]])
})

test('conflicting bar frames or systems cannot send the cursor to the wrong place',()=>{
  const score=timeline([[[div,n()],[n()]]])
  const first={...bar(),frame:[120,40,210,80]}
  const second={...bar('2'),frame:[20,40,110,80]}
  for (const next of [second, {...second,frame:[190,40,250,80]}, {...second,page:1},
    {...second,system:1}, {...second,frame:[220,120,290,160]}]) {
    const layout={pages:[[300,200],[300,200]],bars:[first,next],
      marks:[mark(150),mark(next.frame[0]+15,'a4',{bar:'2',page:next.page})]}
    const frames=tracking.locate(score,layout,[paper(),paper(2)])
    assert.ok(frames.every(f=>!f.page && !f.heads.length))
  }
  assert.equal(score.events.length,2)
})

test('different pitches sharing a center or spread across the bar do not identify a chord',()=>{
  const row=[n(),n(72,2,{chord:true})]
  for (const at of [[40,55],[240,45]]) {
    const [state]=frames(row,[mark(40),mark(at[0],'c5',{at})])
    assert.ok(state.barOnly)
    assert.deepEqual(state.heads,[])
  }
})
