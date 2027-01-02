import test from 'node:test'
import assert from 'node:assert/strict'
import { analysePage, parseSymbol } from '../web/analysis.mjs'

function word(text, x = 20, y = 45) {
  return { text, x, y, w: text.length * 8, h: 14 }
}
function page(words, paths = 10, images = 0) {
  return analysePage({ words, paths, images, width: 500, height: 700, number: 2 })
}

test('roots, accidentals, qualities and a slash bass are distinct', () => {
  for (const [text, symbol] of [['Am','Am'],['E','E'],['Em','Em'],['Dm','Dm'],
    ['F♯m7','F#m7'],['B♭/D','Bb/D'],['Dmaj7','Dmaj7'],['C/E','C/E'],['N.C.','N.C.']]) {
    assert.equal(parseSymbol(text).symbol, symbol)
  }
  for (const text of ['Andante', 'Amari', 'Etüt', 'Dm/','C#b', 'Eve', 'G#/8', 'A.B.', '1']) {
    assert.equal(parseSymbol(text), null)
  }
})

test('a lower-case solo root and a potential section label do not imply major', () => {
  const result = page([word('Am'), word('e', 100), word('dm', 150), word('B', 20, 180)])
  assert.deepEqual(result.chords.map(c => c.symbol), ['Am', null, 'Dm', null])
  assert.deepEqual(result.chords.map(c => c.review), [false, true, true, true])
  assert.equal(result.chords[1].source, 'e')
})

test('order by visual row then x, preserve repeats and avoid inferring beats', () => {
  const {chords} = page([word('Dm', 280, 46), word('E', 135), word('Am'), word('Am', 50, 180)])
  assert.deepEqual(chords.map(c => c.symbol), ['Am', 'E', 'Dm', 'Am'])
  assert.equal(chords[0].page, 2)
  assert.equal(chords[0].box.x, 20)
  assert.ok(chords.every(c => c.beat === null))
})

test('keep multi-token runs, skip lyrics, headings and section signs', () => {
  const {chords} = page([word('A minor study'),word('Bir E sesi', 30, 80),
                         word('Am  E   Dm', 40, 180),word('D.C.', 40, 250)])
  assert.deepEqual(chords.map(c => c.symbol), ['Am','E','Dm'])
  assert.ok(chords[0].box.x < chords[1].box.x)
})

test('recover split suffixes but do not glue spaced chords', () => {
  const {chords} = page([word('A'), word('m', 28), word('D', 150), word('7', 158, 42),word('E', 240)])
  assert.deepEqual(chords.map(c => c.symbol), ['Am','D7','E'])
})

test('separate vector candidate, text, scan, mixed, unknown and blank pages', () => {
  assert.equal(page([word('E')]).kind,'vector')
  assert.equal(page([word('Am  Dm')],0).kind,'text')
  assert.equal(page([],0,1).kind,'scan')
  assert.equal(page([],4,2).kind,'scan') // two clipped scan strips with backgrounds
  assert.equal(page([],5,2).kind,'mixed')
  assert.equal(page([word('Dm')],4,2).kind,'mixed')
  assert.equal(page([word('E')],0,1).kind,'mixed')
  assert.equal(page([],10,1).kind,'mixed')
  assert.equal(page([],2).kind,'unknown')
  assert.equal(page([],0).kind,'empty')
})

test('skip unusable coordinates and clamp boxes at the page edge', () => {
  const {chords} = page([word('Am',NaN),word('C#',550),word('Dm',495)])
  assert.equal(chords.length, 1)
  assert.equal(chords[0].box.w, 5)
})

test('a text layer over a scan cannot authorize chord audition',()=>{
  assert.ok(page([word('Am E Dm')],0,1).chords.every(c=>c.review))
})

test('split slash bass is recovered and off-page tokens have no clickable area',()=>{
  const {chords}=page([word('Am',20), word('/',36),word('E',44),word('Dm',155)])
  assert.deepEqual(chords.map(c=>c.symbol),['Am/E','Dm'])
  const cropped=page([word('Am E Dm',-28)])
  assert.ok(cropped.chords.every(c=>c.box.w>0 && c.box.h>0))
})
