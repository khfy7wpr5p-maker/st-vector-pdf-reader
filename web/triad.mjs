const pitches = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}

export function triad(symbol) {
  const parts = /^([A-G])([#b]?)(m|min|maj|M)?$/.exec(symbol)
  if (!parts) return null
  const [,name,alter,suffix] = parts
  const base = 60 + pitches[name] + ({'#':1, b:-1, '':0})[alter]
  const third = suffix === 'm' || suffix === 'min' ? 3 : 4
  return [base, base + third, base + 7]
}


// Durations are measured in quarter notes. Only a short, unambiguous solo preview.
export function singleVoice(notes) {
  const events = []
  let start = 0
  for (const item of notes) {
    if (item.unsupported || !Number.isInteger(item.divisions) || item.divisions <= 0 ||
        !Number.isInteger(item.duration) || item.duration <= 0) return null
    const duration = item.duration / item.divisions
    if (!item.rest) {
      if (!Object.hasOwn(pitches,item.step) || !/^[0-9]$/.test(item.octave)
          || !/^-?[0-2]$/.test(item.alter ?? '0')) return null
      const pitch = 12*(Number(item.octave)+1) + pitches[item.step] + Number(item.alter ?? 0)
      if (pitch < 21 || pitch > 108) return null
      events.push({pitch,start,duration})
    }
    start += duration
    if (start > 240 || events.length > 512) return null
  }
  return events.length ? events : null
}

export function scorePreview(xml) {
  const doc = new DOMParser().parseFromString(xml,'application/xml')
  if (doc.querySelectorAll('score-partwise > part').length !== 1 ||
      doc.querySelector('parsererror, backup, forward, chord, grace, cue, tie, tied, repeat, ending, transpose, unpitched, octave-shift, sound[segno], sound[coda]'))
    return null
  const notes = []
  let divisions
  for (const el of doc.querySelectorAll('measure > attributes > divisions, measure > note')) {
    if (el.localName === 'divisions') { divisions = Number(el.textContent); continue }
    const value = key => el.querySelector(key)?.textContent.trim()
    notes.push({step:value('step'), alter:value('alter'),octave:value('octave'),
      duration:Number(value('duration')),divisions,rest:!!el.querySelector('rest')})
  }
  return singleVoice(notes)
}

let audio, active, pending
export function stop() {
  if (active) {
    for (const source of active.sources) source.stop()
    active.group.disconnect()
    active = null
  }
  pending?.()
  pending = null
}

export async function listen(events,onEnd) {
  audio ??= new AudioContext()
  stop()
  const session = {group:audio.createGain(),sources:[]}
  active = session
  pending = onEnd
  await audio.resume()
  if (active !== session) return
  session.group.connect(audio.destination)
  const zero = audio.currentTime + .04
  for (const {pitch,start,duration} of events) {
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    const when = zero + start
    tone.frequency.value = 440 * 2 ** ((pitch - 69)/12)
    gain.gain.setValueAtTime(0,when)
    gain.gain.linearRampToValueAtTime(.095,when+Math.min(.02,duration/4))
    gain.gain.exponentialRampToValueAtTime(.0001,when+duration)
    tone.connect(gain).connect(session.group)
    tone.start(when)
    tone.stop(when+duration)
    session.sources.push(tone)
  }
  session.sources.at(-1).onended = () => {
    if (active === session) stop()
  }
}
