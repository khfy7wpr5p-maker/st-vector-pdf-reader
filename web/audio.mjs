// Independent channels share one user-activated audio clock. Harmony is never queued by the score.
let audio
const active = new Map()

export function stop(channel) {
  const previous = active.get(channel)
  if (!previous) return
  active.delete(channel)
  clearInterval(previous.timer)
  previous.group.disconnect()
  for (const source of previous.sources) source.stop()
  previous.onEnd()
}
export function stopAll() { stop('score'); stop('audition') }

function schedule(session, event, when) {
  const tone = audio.createOscillator()
  const gain = audio.createGain()
  const end = when + event.duration
  if (end <= audio.currentTime) return
  const start = Math.max(when,audio.currentTime)
  tone.frequency.value = 440 * 2 ** ((event.pitch-69)/12)
  gain.gain.setValueAtTime(0,start)
  gain.gain.linearRampToValueAtTime(.065,start+Math.min(.016,(end-start)/4))
  gain.gain.exponentialRampToValueAtTime(.0001,end)
  tone.connect(gain).connect(session.group)
  session.sources.add(tone)
  tone.onended = () => session.sources.delete(tone)
  tone.start(start)
  tone.stop(end)
}

async function begin(channel,score,follow,onEnd) {
  stop(channel)
  audio ??= new AudioContext()
  const session = {group:audio.createGain(),sources:new Set(),onEnd}
  active.set(channel,session)
  try {
    await audio.resume()
    if (active.get(channel) !== session) return
    session.group.connect(audio.destination)
    const zero = audio.currentTime + .04
    let note = 0, marker = 0, frame = 0
    function tick() {
      if (active.get(channel) !== session) return
      const t = audio.currentTime-zero
      if (t >= score.end) return stop(channel)
      while (score.events[note]?.start <= t+.2) {
        const item = score.events[note++]
        schedule(session,item,zero+item.start)
      }
      // The 200 ms scheduling window above is for sound only. Paint what is
      // playing now, skipping missed intermediate frames on a delayed tick.
      const last = marker, previous = frame
      while (score.markers[marker]?.start <= t) marker++
      while (score.frames?.[frame]?.start <= t) frame++
      if (last !== marker || previous !== frame)
        follow(score.markers[marker-1],score.frames?.[frame-1])
    }
    tick()
    session.timer = setInterval(tick,25)
  } catch (error) {
    if (active.get(channel) !== session) return
    stop(channel)
    throw error
  }
}

export const playScore = (score,follow,onEnd) => begin('score',score,follow,onEnd)
export function audition(notes) {
  const events = notes.map(pitch=>({pitch,start:0,duration:1.4}))
  return begin('audition',{events,markers:[],end:1.4},()=>{},()=>{})
}
