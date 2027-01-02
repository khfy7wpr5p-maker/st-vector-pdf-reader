import { locate } from './positions.mjs'
import { bindHarmony, clearEvidence } from './harmony.mjs'
export { compareEvidence } from './harmony.mjs'

// MusicXML clock in quarter notes. Never schedule a <harmony> as an audible note.
const EPS = 1e-6
const keys = {C:0,D:2,E:4,F:5,G:7,A:9,B:11}
const suffixes = {major:'',minor:'m',dominant:'7','major-seventh':'maj7','minor-seventh':'m7',
  'major-sixth':'6','minor-sixth':'m6','diminished-seventh':'dim7','half-diminished':'m7b5',
  'dominant-ninth':'9','minor-ninth':'m9','major-ninth':'maj9',
  augmented:'aug',diminished:'dim','suspended-fourth':'sus4','suspended-second':'sus2',power:'5'}
const positive = n => Number.isSafeInteger(n) && n > 0
const text = (element,path) => element.querySelector(path)?.textContent.trim()

const uniqueFields = ['offset','staff','root-step','root-alter','bass-step','bass-alter']
function symbolOf(harmony) {
  if (uniqueFields.some(field=>harmony.querySelectorAll(field).length>1)) return null
  if (harmony.querySelectorAll('kind').length!==1 || harmony.querySelectorAll('root').length!==1 ||
      harmony.querySelectorAll('bass').length>1 || harmony.querySelector('degree,numeral,function,inversion')) return null
  const name = prefix => {
    const step = text(harmony,prefix+'-step')
    const alter = text(harmony,prefix+'-alter') ?? '0'
    if (!Object.hasOwn(keys,step) || !['-1','0','1'].includes(alter)) return null
    return step + ({'-1':'b','0':'','1':'#'})[alter]
  }
  const kind = text(harmony,'kind')
  if (kind === 'none') return 'N.C.'
  const root = name('root')
  const bass = harmony.querySelector('bass') ? name('bass') : ''
  if (!root || bass===null || !Object.hasOwn(suffixes,kind)) return null
  const suffix = suffixes[kind]
  return root + suffix + (bass ? '/'+bass : '')
}

function readBar(measure,unreadShifts) {
  const row = []
  for (const el of measure.children) {
    const op = el.localName
    if (op === 'attributes' && el.querySelector('divisions')) {
      row.push({op:'divisions',value:Number(text(el,'divisions'))})
    } else if (op === 'direction' && unreadShifts.size) {
      for (const shift of el.querySelectorAll('direction-type > octave-shift')) {
        unreadShifts.delete(shift)
        row.push({op:'octave',type:shift.getAttribute('type'),staff:text(el,'staff')??'1',
          number:shift.getAttribute('number')??'1',size:shift.getAttribute('size')??'8',
          offset:!!el.querySelector('offset')})
      }
    } else if (op === 'harmony') {
      const raw = text(el,'offset') ?? '0'
      const offset = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? Number(raw) : Number.NaN
      row.push({op,symbol:symbolOf(el),offset,staff:text(el,'staff'),
        placement:el.getAttribute('placement') ?? 'above'})
    } else if (op === 'note') {
      const octave = text(el,'octave')
      const pitch = /^[0-9]$/.test(octave) ? 12*(Number(octave)+1)+keys[text(el,'step')]+Number(text(el,'alter') ?? '0') : Number.NaN
      const spelling = text(el,'step')?.toLowerCase() +
        ({'-2':'ff','-1':'f','0':'','1':'s','2':'ss'}[text(el,'alter') ?? '0']) + octave
      row.push({op,spelling,pitch:el.querySelector('rest') ? null : pitch,
        duration:Number(text(el,'duration')),chord:!!el.querySelector('chord'),
        cue:!!el.querySelector('cue'),voice:text(el,'voice') ?? '1',staff:text(el,'staff') ?? '1',
        tieStart:!!el.querySelector('tie[type="start"]'),tieStop:!!el.querySelector('tie[type="stop"]')})
    } else if (op === 'forward' || op === 'backup') {
      row.push({op,duration:Number(text(el,'duration'))})
    }
  }
  return row
}

// Copyist numbers voices within a measure. The lower piano staff has its
// own block starting at 5. Never search other staves or arbitrary voices.
function secondVoice({staff,voice}) {
  if (voice==='1') return '2'
  if (staff==='2' && voice==='5') return '6'
}

// An independently held bass can become the only voice at the barline.
function soloBass(item,part,previous,row) {
  const upper = item.voice, bass = secondVoice(item)
  if (!previous || !bass || !item.staff) return
  const id = [item.staff,bass,item.pitch].join('/')
  if (!part.ties.has(id)) return
  const staff = part.index+'/'+item.staff
  const notes = previous.notes.filter(n=>n.staff===staff)
  if (notes.some(n=>n.voice!==upper && n.voice!==bass) || !notes.some(n=>n.voice===upper)) return
  if (row.some(n=>n.op==='note' && n.staff===item.staff && n.voice!==upper)) return
  if (notes.some(n=>n.voice===bass && n.pitch===item.pitch && n.spelling===item.spelling &&
      Math.abs(n.start+n.duration-previous.end)<=EPS)) return id
}

function placeNote(item,start,duration,part,out,row) {
  if (item.pitch === null) return true
  if (!Number.isInteger(item.pitch) || item.pitch < 0 || item.pitch > 127) return false
  if (item.cue) return !item.tieStart && !item.tieStop
  const id = [item.staff,item.voice,item.pitch].join('/')
  const source = item.tieStop && start===out.end && !part.ties.has(id)
    ? soloBass(item,part,out.measures.at(-1),row) : id
  let event = part.ties.get(source)
  if (item.tieStop) {
    if (!event || Math.abs(event.start + event.duration - start) > EPS) return false
    event.duration += duration
    part.ties.delete(source)
  } else {
    if (event) return false
    event = {pitch:item.pitch,start,duration}
    out.events.push(event)
  }
  if (item.tieStart) part.ties.set(id,event)
  return true
}

// The end of a lower-staff beam can be drawn on staff 1. Its tie stop
// may precede the start in XML because the upper chord is written first.
function crossingStop(notes) {
  const lower=notes.filter(n=>n.item.voice==='5')
  const moved=lower.filter(n=>n.item.staff==='1')
  if (moved.length!==1) return
  const from=moved[0], item=from.item
  if (!item.tieStart || item.tieStop || item.cue || item.chord || item.pitch===null) return
  const i=lower.indexOf(from)
  const before=lower[i-1], after=lower[i+1]
  if (before?.item.staff!=='2' || after?.item.staff!=='2' ||
      before.item.pitch===null || after.item.pitch===null ||
      Math.abs(before.start+before.duration-from.start)>EPS ||
      Math.abs(from.start+from.duration-after.start)>EPS) return
  const same=notes.filter(n=>n.item.staff==='1' && n.item.pitch===item.pitch &&
    Math.abs(n.start-after.start)<=EPS)
  if (same.length!==1) return
  const stop=same[0].item
  if (stop.tieStop && !stop.tieStart && !stop.cue && stop.spelling===item.spelling &&
      (stop.voice==='1' || stop.voice==='2')) return stop
}

function soundBar(notes,part,out,row) {
  const stop=notes.some(n=>n.item.tieStart && n.item.staff==='1' && n.item.voice==='5')
    ? crossingStop(notes) : undefined
  if (stop) notes.sort((a,b)=>a.start-b.start)
  return notes.every(({item,start,duration})=>{
    // Resolve only the sound. The printed notes keep their original voices.
    const sound=item===stop ? {...item,voice:'5'} : item
    return placeNote(sound,start,duration,part,out,row)
  })
}

function timeBar(row,part,out,measure,bar) {
  const directions=[], first=bar.notes.length
  const sounds=[]
  let cursor = 0, previous = null, length = 0, written = false
  for (const item of row) {
    if (item.op === 'divisions') {
      if (!positive(item.value)) return null
      part.divisions = item.value
      continue
    }
    if (item.op === 'octave') {
      if (item.size!=='8' || item.offset || !/^[1-9]\d*$/.test(item.staff) || !/^[1-9]\d*$/.test(item.number)) return null
      directions.push({...item,start:out.end+cursor,staff:part.index+'/'+item.staff})
      continue
    }
    if (item.op === 'harmony') {
      // Invalid harmony timing is reviewed separately. Never move the note cursor.
      const local = cursor + item.offset / part.divisions
      const start = Number.isFinite(local) && local>=0 ? out.end+local : null
      out.markers.push({measure,start,symbol:item.symbol,part:part.index,
        staff:item.staff,placement:item.placement ?? 'above'})
      continue
    }
    if (!part.divisions) return null
    if (!positive(item.duration)) return null
    const lengthQ = item.duration / part.divisions
    if (item.op === 'note') {
      const at = item.chord ? previous : cursor
      if (at == null) return null
      sounds.push({item,start:out.end+at,duration:lengthQ})
      const staff = part.index + '/' + (item.staff ?? '1')
      bar.staves.add(staff)
      // Retain printed segments separately: a tie can cross a system or a page.
      if (item.pitch !== null) {
        const note={staff, voice:item.voice ?? '1', pitch:item.pitch, spelling:item.spelling,
          start:out.end+at, duration:lengthQ}
        const first=bar.notes.at(-1)
        if (item.chord && first?.pitch===note.pitch && first.staff===staff &&
            first.voice===note.voice && first.start===note.start && first.duration===lengthQ &&
            first.spelling===note.spelling) note.doubled=true
        bar.notes.push(note)
      }
      written = true
      length = Math.max(length,at+lengthQ)
      previous = at
      if (!item.chord) cursor += lengthQ
    } else {
      previous = null
      cursor += item.op === 'backup' ? -lengthQ : lengthQ
      if (cursor < -EPS) return null
    }
    length = Math.max(cursor,length)
  }
  if (!soundBar(sounds,part,out,row)) return null
  if ((directions.length || part.octave) && !applyOctaves(part,directions,bar.notes.slice(first))) return null
  if (!written) out.gaps.push(measure)
  return length
}

export function timeline(parts, labels = []) {
  if (!parts.length || parts.some(part=>part.length !== parts[0].length)) return null
  const clock = parts.map((_,index)=>({index,divisions:null,ties:new Map()}))
  const out = {events:[],markers:[],gaps:[],measures:[],end:0}
  for (let i=0; i<parts[0].length; i++) {
    const bar = {id:labels[i] ?? String(i+1),start:out.end,staves:new Set(),notes:[]}
    const lengths = parts.map((part,p) => timeBar(part[i],clock[p],out,i+1,bar))
    if (lengths.some(n=>n === null || Math.abs(n-lengths[0]) > EPS)) return null
    out.end += lengths[0]
    bar.end = out.end
    out.measures.push(bar)
    if (out.end > 1800 || out.events.length > 20000) return null
  }
  if (!out.events.length || clock.some(part=>part.ties.size || part.octave)) return null
  out.events.sort((a,b)=>a.start-b.start)
  out.markers.sort((a,b)=>a.start-b.start)
  return out
}

// Match lines by the staff's clock: a backup can put another voice under
// a line that has already ended in document order. Only drawing uses this.
function applyOctaves(part,directions,notes) {
  directions.sort((a,b)=>a.start-b.start)
  notes.sort((a,b)=>a.start-b.start)
  let i=0
  for (const direction of [...directions,null]) {
    // At a boundary apply the direction first. The final pass drains the bar.
    const boundary=direction ? direction.start-EPS : Number.POSITIVE_INFINITY
    while (i<notes.length && notes[i].start<boundary) {
      const note=notes[i++]
      if (part.octave?.staff===note.staff) {
        part.octave.hasNote=true
        note.printedShift=part.octave.type==='up' ? 1 : -1
      }
    }
    if (!direction) break
    const {type,staff,number}=direction
    if (!part.octave && (type==='up' || type==='down')) part.octave=direction
    else if (type==='stop' && part.octave?.hasNote &&
             part.octave.staff===staff && part.octave.number===number) part.octave=null
    else return false
  }
  return true
}

export function inspectScore(result,pages) {
  if (!result.xml) {
    clearEvidence(pages)
    return result
  }
  const doc = new DOMParser().parseFromString(result.xml,'application/xml')
  if (doc.querySelector('note > grace')) {
    clearEvidence(pages)
    return {state:'review',notes:result.notes,bars:result.bars,
      notices:['Süsleme notasının çalma zamanı doğrulanamadı.']}
  }
  const rows = [...doc.querySelectorAll('score-partwise > part')].map(part =>
    [...part.querySelectorAll('measure')])
  const labels = rows[0]?.map((m,i) => {
    const id = m.getAttribute('number')
    return id && rows.every(r => r[i]?.getAttribute('number') === id) ? id : ''
  })
  const unreadShifts=new Set(doc.querySelectorAll('octave-shift'))
  const parts=rows.map(row=>row.map(m=>readBar(m,unreadShifts)))
  const score = doc.querySelector('transpose, unpitched') || unreadShifts.size ? null : timeline(parts,labels)
  const {notes,bars} = result
  if (!score || score.measures.length!==bars) {
    clearEvidence(pages)
    const message = score ? 'Okunan ölçü sayısı MusicXML ile uyuşmuyor.' :
      'Nota zamanlaması veya ses yüksekliği desteklenmiyor.'
    return {state:'review',notes,bars,notices:[message]}
  }
  score.frames = locate(score,result.layout,pages)
  const partIds = [...doc.querySelectorAll('score-partwise > part')].map(p=>p.getAttribute('id'))
  const order = [...doc.querySelectorAll('part-list > score-part')].map(p=>p.getAttribute('id'))
  const partsMatch = partIds.length===order.length && new Set(partIds).size===partIds.length &&
    partIds.every((id,i)=>id && id===order[i])
  const {markers,notices} = bindHarmony(score,result.layout,pages,partsMatch)
  score.markers = markers
  if (notices.length) {
    return {state:'review',notes,bars,notices,score:score.gaps.length ? null : score}
  }
  const cues=doc.querySelectorAll('note > cue').length
  return cues ? {...result,score,cues} : {...result,score}
}
