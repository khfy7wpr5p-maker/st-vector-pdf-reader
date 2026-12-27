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
function decode(pdf) {
  const start = engine.prepare(pdf.length)
  assert.ok(start > 0)
  new Uint8Array(engine.memory.buffer, start,pdf.length).set(pdf)
  const size = engine.read_score()
  if (size === 0) return null
  return JSON.parse(new TextDecoder().decode(new Uint8Array(engine.memory.buffer,engine.output(),size)))
}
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
