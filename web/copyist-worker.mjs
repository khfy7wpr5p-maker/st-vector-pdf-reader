import integrity from './reader-integrity.mjs'

self.onmessage = async ({data: bytes}) => {
  try {
    if (!integrity) return self.postMessage({state:'missing'})
    // The build pins the local module. A PDF only enters the instance's data memory.
    const response = await fetch('./reader.wasm', {mode:'same-origin', redirect:'error', integrity})
    if (!response.ok) {
      self.postMessage({state:response.status === 404 ? 'missing' : 'error'})
      return
    }
    const {instance} = await WebAssembly.instantiateStreaming(response)
    const engine = instance.exports
    const input = engine.prepare(bytes.length)
    if (!input) throw new Error('size')
    new Uint8Array(engine.memory.buffer, input, bytes.length).set(bytes)
    const size = engine.read_score()
    if (!size) {
      self.postMessage({state:'rejected'})
      return
    }
    // The conversion can grow the memory, so always get a fresh view.
    const output = engine.output()
    const data = new Uint8Array(engine.memory.buffer, output, size)
    const result = JSON.parse(new TextDecoder().decode(data))
    // An older engine can still play the score without drawing guesses.
    if (!result.reading) return self.postMessage({reading:result})
    const {reading,pages,bars,marks,questions} = result
    self.postMessage({reading,layout:{pages,bars,marks,questions}})
  } catch {
    self.postMessage({state:'error'})
  }
}
