import test from 'node:test'
import assert from 'node:assert/strict'
import { chordNotes } from '../web/triad.mjs'
test('isolated triad previews distinguish major and minor and refuse unsupported symbols', () => {
  assert.deepEqual(chordNotes('E'),[64,68,71])
  assert.deepEqual(chordNotes('Em'),[64,67,71])
  assert.deepEqual(chordNotes('Am'),[69,72,76])
  assert.deepEqual(chordNotes('Dm'),[62,65,69])
  assert.deepEqual(chordNotes('Bb'),[70,74,77])
  for (const item of [null,'e','N.C.','C13b9','foo']) assert.equal(chordNotes(item),null)
})


test('tap audition handles seventh chords and an explicit bass',()=>{
  assert.deepEqual(chordNotes('G7'),[67,71,74,77])
  assert.deepEqual(chordNotes('Am7'),[69,72,76,79])
  assert.deepEqual(chordNotes('C/E'),[52,60,64,67])
  assert.deepEqual(chordNotes('F#m7'),[66,69,73,76])
})
