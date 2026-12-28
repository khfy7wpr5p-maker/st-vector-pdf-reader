import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const moduleBytes = await readFile('engine/target/wasm32-unknown-unknown/release/vpr.wasm')
const {instance} = await WebAssembly.instantiate(moduleBytes)
const engine = instance.exports
assert.equal(engine.prepare(0),0)
const invalid = new TextEncoder().encode('%PDF-1.4')
const at = engine.prepare(invalid.length)
assert.ok(at > 0)
new Uint8Array(engine.memory.buffer,at,invalid.length).set(invalid)
assert.equal(engine.read_score(),0)
console.log('Copyist WASM rejected truncated input.')

import {examplePdf} from '../web/sample.mjs'
function decode(pdf) { return readReview(pdf)?.reading ?? null }
function readReview(pdf) {
  const start = engine.prepare(pdf.length)
  assert.ok(start > 0)
  new Uint8Array(engine.memory.buffer, start,pdf.length).set(pdf)
  const size = engine.read_score()
  if (size === 0) return null
  return JSON.parse(new TextDecoder().decode(new Uint8Array(engine.memory.buffer,engine.output(),size)))
}
assert.ok(readReview(examplePdf())?.marks, "Copyist note positions required")
const result = decode(examplePdf())
assert.deepEqual([result.bars,result.notes,result.unread,result.notices],[3,3,[],[]])
const xml = result.musicxml
assert.deepEqual(Array.from(xml.matchAll(/<root-step>(.*?)<\/root-step>/g), item=>item[1]),['A','E','D'])
assert.deepEqual(Array.from(xml.matchAll(/<kind[^>]*>(.*?)<\/kind>/g), item=>item[1]),['minor','major','minor'])
assert.deepEqual(Array.from(xml.matchAll(/<step>(.*?)<\/step><octave>(\d)<\/octave>/g), item=>item[1]+item[2]),['A4','E4','D5'])
assert.equal(xml.match(/<duration>4<\/duration>/g)?.length,3)
assert.equal(decode(examplePdf({scan:true})),null)
console.log('Copyist WASM verified 3 bars, pitches, durations and written Am, E and Dm. Scan refused.')

const ambiguous = decode(examplePdf({symbols:['Am','e','dm']}))
assert.equal(ambiguous.notes,3)
assert.ok((ambiguous.musicxml.match(/<harmony /g) ?? []).length < 3)
const omitted = new TextDecoder().decode(examplePdf()).replace('290 90 Td (W)','290 90 Td (Z)')
const missing = decode(new TextEncoder().encode(omitted))
assert.equal(missing.notes,2)
assert.match(missing.musicxml,/<forward>/)
const melody = decode(examplePdf({symbols:['','','']}))
assert.equal(melody.notes,3)
assert.ok(!melody.musicxml.includes('<harmony'))
console.log('Silent omissions and a score without harmony are reproducible on the pinned engine.')

const review = readReview(examplePdf({symbols:['','','']}))
assert.deepEqual(review.pages,[[600,230]])
assert.equal(review.bars.length,3)
assert.equal(review.marks.length,3)
assert.equal(review.reading.musicxml,melody.musicxml)
for (const [i,mark] of review.marks.entries()) {
  const bar = review.bars[i]
  assert.equal(mark.page,0)
  assert.equal(mark.bar,bar.bar)
  assert.ok(bar.staves.some(([staff])=>staff===mark.staff))
  assert.ok(mark.at[0]>bar.frame[0] && mark.at[0]<bar.frame[2])
  assert.ok(Math.abs(mark.at[1]-[125,140,110][i]) < 1)
}
console.log('Unaided note locations verified for three unlabelled measures.')

import {studyPdf} from './score-pdf.mjs'
for (const options of [
  {transform:'1 0 0 1 10 10',box:'/MediaBox [0 0 620 250] /CropBox [10 10 610 240]'},
  {transform:'0 1 -1 0 230 0',box:'/MediaBox [0 0 230 600] /Rotate 90'},
]) {
  const transformed=readReview(studyPdf(options))
  assert.deepEqual(transformed.pages,review.pages)
  assert.deepEqual(transformed.marks,review.marks)
  assert.deepEqual(transformed.bars,review.bars)
}
const pair=readReview(studyPdf({pages:2,stack:true}))
assert.deepEqual(pair.bars.map(b=>b.page),[0,0,0,1,1,1])
assert.deepEqual(pair.marks.map(n=>n.page),[0,0,0,0,1,1,1,1])
assert.deepEqual(pair.marks.slice(4,6).map(n=>n.at),[[142.8,125],[142.8,105]])
console.log('Verified crop, rotation, two pages, and two heads sharing one onset.')

// A conflicting rest creates a real unread bar in this pinned Copyist build.
// Keep stream sizes and xref offsets unchanged when swapping the glyph.
const conflict=new TextDecoder().decode(studyPdf()).replace('<E084>','<E4E3>')
  .replace('290 90 Td (W)','290 110 Td(4)')
const uncertain=readReview(new TextEncoder().encode(conflict))
assert.equal(uncertain.bars[0].page,0)
assert.equal(uncertain.reading.unread[0].place.page,1)
assert.equal(uncertain.reading.unread[0].bar,1)
assert.ok(uncertain.reading.notices.length>0)
console.log('The original warning and one-based page of an unread measure are preserved.')

const changes=readReview(studyPdf({changes:true,symbols:['Am','Dm','E']})).reading
assert.deepEqual([changes.bars,changes.notes,changes.unread,changes.notices],[3,5,[],[]])
const measures=changes.musicxml.match(/<measure [\s\S]*?<\/measure>/g)
assert.equal(measures[0].match(/<root-step>A<\/root-step>/g).length,2)
assert.match(measures[1],/<root-step>D<\/root-step>.*<\/harmony>\s*<note><rest\/><duration>2<\/duration>/)
assert.match(measures[1],/<kind [^>]*>none<\/kind>/)
console.log('Verified consecutive identical chords and a chord over a rest followed by N.C.')
