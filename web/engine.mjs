export function chooseRoute(pages) {
  if (!pages.length) return 'review'
  if (pages.every(page => page.kind === 'vector')) return 'copyist'
  if (pages.every(page => page.kind === 'scan')) return 'omr'
  if (pages.every(page => page.kind === 'text')) return 'text'
  return 'review'
}

// Structural checks only. A teacher still has to verify the musical content.
export function isScore(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return doc.documentElement.localName === 'score-partwise'
    && !doc.querySelector('parsererror')
    && !!doc.querySelector('score-partwise > part-list > score-part')
    && !!doc.querySelector('score-partwise > part > measure > note > pitch')
}

export function engineDecision(value, validate = isScore) {
  if (!value || !Number.isSafeInteger(value.notes) || value.notes < 1 ||
      !Number.isSafeInteger(value.bars) || value.bars < 1 ||
      !Array.isArray(value.unread) || !Array.isArray(value.notices) ||
      !value.musicxml || typeof value.musicxml !== 'string') return { state:'rejected' }
  const {notes,bars,unread,notices} = value
  if (unread.length || notices.length) return {state:'review',notes,bars,unread,notices}
  if (!validate(value.musicxml)) return {state:'rejected'}
  const result={state:'ready',notes,bars,xml:value.musicxml}
  if (value.estimatedPickup===true) result.estimatedPickup=true
  return result
}

export function convert(bytes, signal) {
  return new Promise(resolve => {
    const worker = new Worker(new URL('./copyist-worker.mjs', import.meta.url), {type:'module'})
    const finish = result => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      worker.terminate()
      resolve(result)
    }
    const abort = () => finish({state:'cancelled'})
    const timer = setTimeout(() => finish({state:'timeout'}), 30000)
    signal.addEventListener('abort', abort, { once:true })
    worker.onerror = () => finish({state:'error'})
    worker.onmessage = ({data}) => {
      if (data.state) finish({state:data.state})
      else {
        const decision = engineDecision(data.reading)
        if (decision.state === 'ready' && data.layout) decision.layout = data.layout
        finish(decision)
      }
    }
    worker.postMessage(bytes, [bytes.buffer])
  })
}
