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
