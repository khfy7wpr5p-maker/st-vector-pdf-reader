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

test('two voices on a single printed head stay lit until the longer voice releases',()=>{
  const unison=[n(),n(71),{op:'backup',duration:4},n(69,4,{voice:'2'})]
  const short=mark(40,'a4',{up:true}),long=mark(40,'a4',{up:false,length:'2'})
  const repeat=mark(85,'b4')
  const read=(a,b)=>frames(unison,[a,b,repeat])
  assert.deepEqual(read(long,short).map(f=>[f.start,f.heads.map(h=>h.x)]),[[0,[40]],[1,[40,85]]])
  for(const invalid of [mark(40),{...short,up:false},{...short,length:'8'},{...short,at:[40,56]}]) {
    assert.ok(read(invalid,long)[0].barOnly)
  }
  assert.ok(frames(unison,[short,short,long,repeat])[0].barOnly)
})

test('the two heads of a unison in different voices stop independently, in either print order',()=>{
  const row=[n(),n(71),{op:'backup',duration:4},n(69,4,{voice:'2'})]
  for (const [x,y] of [[40,52],[52,40]]) {
    const marks=[mark(y,'a4',{length:'2',up:false}),mark(x,'a4',{up:true}),mark(85,'b4')]
    const states=frames(row,marks)
    assert.deepEqual(states.map(f=>f.heads.map(h=>h.x).sort()),[[40,52],[y,85]])
    for(const bad of [{up:false},{at:[79,55]},{at:[x,60]},{length:'2'}]) {
      assert.ok(frames(row,[marks[0],{...marks[1],...bad},marks[2]])[0].barOnly)
    }
    const sameVoice=row.with(-1,n(69,4))
    assert.ok(frames(sameVoice,marks)[0].barOnly)
  }
})

test('only a verified fractional duration follows each head of a triplet',()=>{
  const row=[{op:'divisions',value:3},n(69,1),n(69,1),n(69,1)]
  const notes=[40,70,100].map(x=>mark(x,'a4',{length:'q1/3'}))
  assert.deepEqual(frames(row,notes).map(f=>[f.start,f.heads[0]?.x]),[[0,40],[1/3,70],[2/3,100]])
  for(const length of ['','grace','8','q1/2','1/3','q0/3','q1/0','q1/3x','q-1/3',['q1/3']]) {
    assert.ok(frames(row,[{...notes[0],length},...notes.slice(1)])[0].barOnly)
  }
})

test('a ledger head just beyond the midpoint needs a returning stem and consistent staff pitches',()=>{
  const both={...bar(),frame:[20,40,270,170],staves:[['U',40,80],['L',130,170]]}
  const run=(overrides={},anchor=70,up=true,separate=false)=>{
    const upper=[div,n(64),n(67),n(54)]
    const score=timeline(separate ? [[upper],[[div,n(48,6)]]] :
      [[[...upper,{op:'backup',duration:6},n(48,6,{staff:'2'})]]])
    const marks=[
      mark(40,'e4',{staff:'U',at:[40,80]}),
      mark(80,'g4',{staff:'U',at:[80,anchor]}),
      mark(120,'fs3',{staff:'U',at:[120,110],up,...overrides}),
      mark(40,'c3',{staff:'L',at:[40,155],length:'2.'})]
    return tracking.locate(score,{pages:[[300,200]],bars:[both],marks},[paper()])
  }
  assert.deepEqual(run().at(-1).heads.map(h=>h.y).sort(),[110,155])
  for(const invalid of [run({at:[120,107]}),run({at:[120,130]}),run({up:undefined}),
    run({},70,false),run({},75),run({staff:'L'}),run({pitch:'gf3'}),run({},70,true,true)]) {
    assert.ok(invalid[0].barOnly)
  }
})

test('rounding at a triplet boundary never inserts a blank or a double highlight',()=>{
  const score=timeline([[[{op:'divisions',value:3},n(69,12)],[n(69,1),n(69,1),n(69,1)]]])
  const marks=[mark(40,'a4',{length:'1'}),...[40,70,100].map(x=>mark(x,'a4',{bar:'2',page:1,length:'q1/3'}))]
  const layout={pages:[[300,200],[300,200]],bars:[bar(),bar('2',1)],marks}
  const result=tracking.locate(score,layout,[paper(),paper(2)])
  assert.deepEqual(result.map(f=>f.heads.map(h=>h.x)),[[40],[40],[70],[100]])
})
