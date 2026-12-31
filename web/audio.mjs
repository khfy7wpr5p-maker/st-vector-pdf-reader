// The melody and a requested chord share a clock, but only one can sound.
let audio, active
// Queue sound across short main-thread stalls. The display still follows
// currentTime, and stopAll cancels every queued source on pause or audition.
// Leave a quarter second of margin over a one-second display stall.
const lookaheadSeconds = 1.25

export function stopAll() {
  const session = active
  if (!session) return
  active = null
  clearInterval(session.timer)
  session.group.disconnect()
  // The scheduling window can include notes which have not started yet.
  for (const source of session.sources) source.stop()
}

export function pauseScore() {
  if (active?.channel !== 'score') return null
  const {from,zero,end} = active
  const time = zero == null ? from : Math.max(from,audio.currentTime-zero)
  stopAll()
  return time < end ? time : null
}

function schedule(session,event) {
  const when = session.zero + event.start
  const end = when + event.duration
  const start = Math.max(when,session.ready,audio.currentTime)
  if (end <= start) return
  const tone = audio.createOscillator()
  const gain = audio.createGain()
  tone.frequency.value = 440 * 2 ** ((event.pitch-69)/12)
  // Restore the remaining envelope of a held note instead of a full attack.
  const peak = .065 * (.0001/.065) ** ((start-when)/event.duration)
  gain.gain.setValueAtTime(0,start)
  gain.gain.linearRampToValueAtTime(peak,start+Math.min(.016,(end-start)/4))
  gain.gain.exponentialRampToValueAtTime(.0001,end)
  tone.connect(gain).connect(session.group)
  session.sources.add(tone)
  tone.onended = () => session.sources.delete(tone)
  tone.start(start)
  tone.stop(end)
}

async function begin(channel,score,follow,onEnd,from) {
  stopAll()
  audio ??= new AudioContext()
  const session = {channel,from,end:score.end,group:audio.createGain(),sources:new Set()}
  active = session
  try {
    await audio.resume()
    if (active !== session) return
    session.group.connect(audio.destination)
    session.ready = audio.currentTime + .04
    session.zero = session.ready - from
    let note = 0, marker = 0, frame = 0
    function tick() {
      if (active !== session) return
      const t = audio.currentTime-session.zero
      if (t >= score.end) {
        stopAll()
        onEnd()
        return
      }
      while (score.events[note]?.start <= t+lookaheadSeconds) {
        const item = score.events[note++]
        if (item.start+item.duration>from) schedule(session,item)
      }
      // Catch up to the saved position once, never paint the lookahead.
      if (t<from) return
      const last = marker, previous = frame
      while (score.markers[marker]?.start <= t) marker++
      while (score.frames?.[frame]?.start <= t) frame++
      if (last !== marker || previous !== frame)
        follow(score.markers[marker-1],score.frames?.[frame-1])
    }
    tick()
    if (active === session) session.timer = setInterval(tick,25)
  } catch (error) {
    if (active !== session) return
    stopAll()
    throw error
  }
}

export const playScore = (score,follow,onEnd,from=0) => begin('score',score,follow,onEnd,from)
export function audition(notes,onEnd=()=>{}) {
  const events = notes.map(pitch=>({pitch,start:0,duration:1.4}))
  return begin('audition',{events,markers:[],end:1.4},null,onEnd,0)
}
