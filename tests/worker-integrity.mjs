import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

export async function checkWorkerIntegrity(page) {
  const read = () => page.evaluate(async () => {
    const {convert} = await import('./engine.mjs')
    const {examplePdf} = await import('./sample.mjs')
    return (await convert(examplePdf(), new AbortController().signal)).state
  })
  const original = await readFile('dist/reader.wasm')
  // An inert custom section changes the bytes but leaves a working reader.
  const changed = Buffer.concat([original, Buffer.from([0, 2, 1, 120])])
  assert.ok(WebAssembly.validate(changed))
  const path = '**/reader.wasm'
  const replace = route => route.fulfill({body:changed, contentType:'application/wasm'})
  await page.route(path, replace)
  try {
    assert.equal(await read(), 'error')
  } finally {
    await page.unroute(path, replace)
  }
  assert.equal(await read(), 'ready')
}
