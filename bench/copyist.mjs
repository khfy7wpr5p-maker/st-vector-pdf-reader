// Benchmark only. One isolated invocation per PDF, no browser or network.
import {readFileSync, writeFileSync} from 'node:fs'

const [wasm, pdf, destination] = process.argv.slice(2)
const {instance} = await WebAssembly.instantiate(readFileSync(wasm))
const engine = instance.exports
const bytes = readFileSync(pdf)
const start = engine.prepare(bytes.length)
if (!start) process.exit(2)
new Uint8Array(engine.memory.buffer, start, bytes.length).set(bytes)
const size = engine.read_score()
if (!size) process.exit(3)
const output = new Uint8Array(engine.memory.buffer, engine.output(), size)
const review = JSON.parse(new TextDecoder().decode(output))
const reading = review.reading ?? review
if (!reading.musicxml) process.exit(3)
writeFileSync(destination, reading.musicxml, {flag:'wx'})
// Keep the engine's printed bar labels separate from the XML ordinals.
const kinds = new Map()
for (const question of review.questions ?? []) {
  for (const staff of question.staves) {
    const key = JSON.stringify([question.bar, staff])
    const previous = kinds.get(key)
    kinds.set(key, previous && previous !== question.kind ? 'multiple' : question.kind)
  }
}
console.log(JSON.stringify({
  warnings:reading.notices.length,
  unread:reading.unread.length,
  unread_bars:reading.unread.map(({bar,staff,place}) => ({
    bar,staff,page:place?.page ?? null,kind:kinds.get(JSON.stringify([String(bar), staff])) ?? 'unknown'
  })),
  unread_pages:[...new Set(reading.unread.map(b => b.place?.page).filter(Number.isInteger))],
  pages:review.pages?.length ?? null
}))
