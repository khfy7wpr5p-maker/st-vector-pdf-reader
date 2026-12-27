import test from 'node:test'
import assert from 'node:assert/strict'
import { triad } from '../web/triad.mjs'
test('isolated triad previews distinguish major and minor and refuse unsupported symbols', () => {
  assert.deepEqual(triad('E'),[64,68,71])
  assert.deepEqual(triad('Em'),[64,67,71])
  assert.deepEqual(triad('Am'),[69,72,76])
  assert.deepEqual(triad('Dm'),[62,65,69])
  assert.deepEqual(triad('Bb'),[70,74,77])
  for (const item of [null,'e','A7','C/E','N.C.','Dm7','foo']) assert.equal(triad(item),null)
})

import { singleVoice } from '../web/triad.mjs'
test('single voice timeline uses MusicXML divisions and rests, never position or chord text', () => {
  assert.deepEqual(singleVoice([
    {step:'A',octave:'4',duration:2,divisions:2},
    {rest:true,duration:1,divisions:2},
    {step:'F',alter:'1',octave:'4',duration:2,divisions:4},
  ]),[{pitch:69,start:0,duration:1},{pitch:66,start:1.5,duration:.5}])
})
test('ambiguous voices, invalid pitches, missing divisions and empty music cannot play', () => {
  const good={step:'C',octave:'4',duration:2,divisions:2}
  for (const field of [{step:'Z'},{alter:'.5'},{octave:''},{divisions:0},{duration:0},{unsupported:true}])
    assert.equal(singleVoice([good,{...good,...field}]),null)
  assert.equal(singleVoice([]),null)
})
