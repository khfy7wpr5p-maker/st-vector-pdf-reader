import {test} from 'node:test'
import assert from 'node:assert/strict'
import {timeline} from '../web/score.mjs'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
const div={op:'divisions',value:2}
const note=(pitch,duration,ties={})=>({op:'note',pitch,duration,...ties})
const triad=[60,64,67]
const noop=()=>{}
const change=(symbol)=>({op:'harmony',symbol,offset:0})
function exercise() {
  const score=timeline([[
    [div,change('Am'),note(69,4,{tieStart:true})],
    [change('Am'),note(69,2,{tieStop:true}),note(null,2)],
    [change('E'),note(64,4)],
  ]])
  score.frames=[0,2,3,4].map(start=>({start}))
  return score
}

// Drive the same scheduler that runs in the browser with a deterministic
// currentTime. Capture all scheduled oscillators, including the lookahead.
async function clock(t) {
  const player=await import('../web/audio.mjs?case='+encodeURIComponent(t.name))
  const timers=new Set(), voices=[]
  let now=100
  const ctx={
    get currentTime(){return now},
    resume:async()=>{},
    createGain:()=>({connect(){return this},disconnect(){},
      gain:{setValueAtTime:noop,linearRampToValueAtTime:noop,exponentialRampToValueAtTime:noop}}),
    createOscillator(){
      const voice={frequency:{},connect(node){return node},start(when){this.startAt=when},
        stop(when){this.endAt=when??now}}
      voices.push(voice)
      return voice
    },
  }
  globalThis.AudioContext=class {constructor(){return ctx}}
  t.mock.method(globalThis,'setInterval',fn=>{timers.add(fn);return fn})
  t.mock.method(globalThis,'clearInterval',fn=>timers.delete(fn))
  t.after(()=>{player.stopAll();delete globalThis.AudioContext})
  return {player,ctx,voices,timers,at(time){now=time;for(const fn of [...timers]) fn()}}
}

test('a delayed timer cannot skip short notes or advance the display to a queued note',async t=>{
  const {player,voices,at}=await clock(t)
  const events=[0,.375,.5,.75,2].map(start=>({start,pitch:60,duration:.125}))
  const shown=[]
  await player.playScore({events,markers:events,frames:events,end:2.125},
    (m,f)=>shown.push([m.start,f.start]),noop)
  const zero=voices[0].startAt
  at(zero+.125)
  assert.deepEqual(shown,[[0,0]])
  // The main thread stalls for 450 ms while the audio clock keeps running.
  at(zero+.575)
  assert.deepEqual(shown,[[0,0],[.5,.5]])
  assert.equal(voices.length,4)
  for (const [i,voice] of voices.entries()) {
    close(voice.startAt-zero,events[i].start)
    close(voice.endAt-voice.startAt,.125)
  }
  close(player.pauseScore(),.575)
  assert.ok(voices[3].endAt<voices[3].startAt)
})

test('resume keeps the remaining tied duration and restores the correct repeated occurrence',async t=>{
  const {player,voices,at,timers}=await clock(t)
  const score=exercise(), positions=[]
  const follow=(m,f)=>positions.push([m.measure,f.start])
  await player.playScore(score,follow,noop)
  const zero=voices[0].startAt
  at(zero+2.25)
  const position=player.pauseScore()
  close(position,2.25)
  close(voices[0].endAt,zero+2.25)
  assert.equal(timers.size,0)
  let finished=0
  await player.audition(triad,()=>finished++)
  const chord=voices[1].startAt
  at(chord+1.45)
  assert.equal(finished,1)
  assert.equal(timers.size,0)
  at(chord+25)
  assert.equal(voices.length,4)
  await player.playScore(score,follow,noop,position)
  const resumed=voices[4]
  close(resumed.endAt-resumed.startAt,.75)
  at(resumed.startAt+.01)
  assert.deepEqual(positions.at(-1),[2,2])
  at(resumed.startAt+1.7)
  close(voices[5].startAt-resumed.startAt,1.75)
  assert.equal(timers.size,1)
})
test('resume during a rest preserves its remaining silence, cancelling prequeued notes',async t=>{
  const {player,voices,at}=await clock(t)
  const score=exercise()
  await player.playScore(score,noop,noop)
  const stop=voices[0].startAt+3.88
  at(stop)
  assert.equal(voices.length,2)
  const saved=player.pauseScore()
  close(voices[1].endAt,stop)
  at(120)
  await player.playScore(score,noop,noop,saved)
  assert.equal(voices.length,3)
  close(voices[2].startAt,120.04+.12)
  close(voices[2].endAt-voices[2].startAt,2)
})
test('only the latest preview can finish and the old chord is silenced immediately',async t=>{
  const {player,voices,timers,at}=await clock(t)
  const ended=[]
  await player.audition(triad,()=>ended.push(1))
  at(100.5)
  await player.audition(triad,()=>ended.push(2))
  assert.ok(voices.slice(0,3).every(v=>v.endAt===100.5))
  assert.equal(timers.size,1)
  at(102)
  assert.deepEqual(ended,[2])
  assert.equal(timers.size,0)
})
test('a pause while audio unlocks does not lose saved time or revive a stale session',async t=>{
  const {player,ctx,voices,timers}=await clock(t)
  let release
  ctx.resume=()=>new Promise(resolve=>{release=resolve})
  const pending=player.playScore(exercise(),noop,noop,3.5)
  close(player.pauseScore(),3.5)
  release()
  await pending
  assert.equal(voices.length,0)
  assert.equal(timers.size,0)
})
test('polyphonic voices keep different ends and a late resume cannot replay the piece',async t=>{
  const {player,voices,at,timers}=await clock(t)
  const score={events:[{pitch:69,start:0,duration:2},{pitch:60,start:0,duration:4}],markers:[],end:4}
  let ended=0
  await player.playScore(score,noop,()=>ended++,1.5)
  close(voices[0].endAt-voices[0].startAt,.5)
  close(voices[1].endAt-voices[1].startAt,2.5)
  at(voices[1].endAt-.05)
  const saved=player.pauseScore()
  close(saved,3.95)
  await player.playScore(score,noop,()=>ended++,saved)
  assert.equal(voices.length,3)
  close(voices[2].endAt-voices[2].startAt,.05)
  at(voices[2].endAt+.01)
  assert.equal(ended,1)
  assert.equal(timers.size,0)
})

test('cancelling a pending preview cannot clear or restart a later document',async t=>{
  const {player,ctx,voices,timers}=await clock(t)
  let reject
  ctx.resume=()=>new Promise((_,fail)=>{reject=fail})
  const pending=player.audition(triad,()=>assert.fail('outdated preview finished'))
  player.stopAll()
  ctx.resume=async()=>{}
  await player.playScore(exercise(),noop,noop)
  reject(new Error('cancelled'))
  await pending
  assert.equal(voices.length,1)
  assert.equal(timers.size,1)
  close(player.pauseScore(),0)
})

test('a failed audio unlock is recoverable and cannot leave scheduled voices',async t=>{
  const {player,ctx,voices,timers}=await clock(t)
  ctx.resume=async()=>{throw new Error('unavailable')}
  await assert.rejects(player.audition(triad),/unavailable/)
  assert.equal(timers.size,0)
  assert.equal(voices.length,0)
  ctx.resume=async()=>{}
  await player.audition(triad)
  assert.equal(voices.length,3)
  assert.equal(timers.size,1)
})

test('a one-second display stall preserves the onset of all voices without showing the next measure early',async t=>{
  const {player,voices,at}=await clock(t)
  const group=[48,55,64,69,72,76].map(pitch=>({pitch,start:1,duration:.25}))
  const score={events:[{start:0,pitch:60,duration:1},...group],
    markers:[],frames:[{start:0,measure:1},{start:1,measure:2}],end:1.25}
  const shown=[]
  await player.playScore(score,(_,f)=>shown.push(f.measure),noop)
  const zero=voices[0].startAt
  at(zero+.075)
  assert.deepEqual(shown,[1])
  // The display timer next runs 1.025 s later. The audio clock kept running.
  at(zero+1.1)
  assert.deepEqual(shown,[1,2])
  assert.equal(voices.length,7)
  for(const voice of voices.slice(1)) {
    close(voice.startAt-zero,1)
    close(voice.endAt-zero,1.25)
  }
})
