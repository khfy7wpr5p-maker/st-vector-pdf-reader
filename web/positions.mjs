// Copyist's review and PDF.js's scale-1 viewport both use the visible page,
// after rotation and cropping, measured from the top left. Do not rotate again.
const EPS = 1e-6
const point = (p, size) => Array.isArray(p) && p.length===size && p.every(Number.isFinite)

function sourcePage(bar, sizes, pages) {
  if (!bar || !Number.isSafeInteger(bar.page) || bar.page<0 ||
      !Number.isSafeInteger(bar.system) || bar.system<0 || !point(bar.frame,4)) return
  const size = sizes[bar.page], page = pages[bar.page]
  if (!page || page.number!==bar.page+1 || !point(size,2)) return
  const [w,h] = size
  // Allow only rounding of page points, not an alternate crop or orientation.
  if (![page.width,page.height].every(Number.isFinite) || Math.abs(w-page.width)>.5 || Math.abs(h-page.height)>.5) return
  const [x,y,right,bottom] = bar.frame
  if (x>=0 && y>=0 && right<=w && bottom<=h && x<right && y<bottom) return page
}

function quarters(token) {
  const parts = /^(00|0|1|2|4|8|16|32|64|128|256)(\.{0,4})$/.exec(token)
  if (!parts) return NaN
  const base = parts[1]==='00' ? 16 : parts[1]==='0' ? 8 : 4/Number(parts[1])
  return base * (2 - 2**(-parts[2].length))
}

function pitchNumber(name) {
  const parsed = /^([a-g])(ss|ff|s|f)?([0-9])$/.exec(name)
  if (!parsed) return NaN
  const [,step,alter='',octave] = parsed
  return (Number(octave)+1)*12 + ({c:0,d:2,e:4,f:5,g:7,a:9,b:11})[step] +
    ({ss:2,ff:-2,s:1,f:-1,'':0})[alter]
}

function group(map,key,item) {
  if (!map.has(key)) map.set(key,[])
  map.get(key).push(item)
}

function byStaff(a,b) {
  const [partA,staffA]=a.split('/').map(Number)
  const [partB,staffB]=b.split('/').map(Number)
  return partA-partB || staffA-staffB
}

// PDF staves are ordered top to bottom. Both notes and harmony must agree
// with the part/staff order of the same MusicXML measure.
export function staffMap(measure,bar) {
  if (!Array.isArray(bar.staves) || bar.staves.length!==measure.staves.size) return
  const staffIds=[...measure.staves].sort(byStaff)
  const sources=new Map()
  let last=-Infinity
  for (const [i,entry] of bar.staves.entries()) {
    if (!Array.isArray(entry) || !/^\d+\/[1-9]\d*$/.test(staffIds[i])) return
    const [staff,y0,y1]=entry
    if (!staff || sources.has(staff) || !Number.isFinite(y0) || !Number.isFinite(y1) ||
        y0<last || y0<bar.frame[1] || y1>bar.frame[3] || y0>=y1) return
    // Keep ledger lines, but suppress marks that belong to another staff.
    const space=(y1-y0)/4
    const top=Math.max(y0-8*space,(last+y0)/2)
    const bottom=Math.min(y1+8*space,(y1+(bar.staves[i+1]?.[1]??Infinity))/2)
    sources.set(staff,{id:staffIds[i],space,top,bottom,y0,y1})
    last=y1
  }
  return sources
}

// Align written segments, not sounding events: ties have a head on each side.
// Repeats follow horizontal order. A written unison has two simultaneous
// heads one head-width apart on the same staff line or space.
function matchHeads(measure, bar, marks, page) {
  if (marks.length!==measure.notes.length) return
  const sources=staffMap(measure,bar)
  if (!sources) return
  const printed=new Map(),notes=new Map(),centers=new Set()
  for (const mark of marks) {
    const staff=sources.get(mark.staff)
    if (!staff || mark.page!==bar.page || !point(mark.at,2)) return
    const [x,y]=mark.at
    if (x<=bar.frame[0] || x>=bar.frame[2] || y<=0 || y>=page.height || y<=staff.top || y>=staff.bottom) return
    const center=staff.id+'/'+x+'/'+y
    if (centers.has(center)) return
    centers.add(center)
    group(printed,staff.id+'/'+pitchNumber(mark.pitch),{x,y,space:staff.space,
      spelling:mark.pitch, duration:quarters(mark.length)})
  }
  for (const note of measure.notes) group(notes,note.staff+'/'+note.pitch,note)
  const spans=[]
  for (const [key,seq] of notes) {
    const positions=printed.get(key)
    if (seq.length!==positions?.length) return
    seq.sort((a,b)=>a.start-b.start)
    positions.sort((a,b)=>a.x-b.x)
    for (const [i,note] of seq.entries()) {
      const pos=positions[i]
      if (i && pos.x-positions[i-1].x<=EPS) return
      if (i && note.start-seq[i-1].start<=EPS) {
        const prev=positions[i-1], gap=(pos.x-prev.x)/pos.space
        if (!note.doubled || seq[i-1].doubled || gap<.8 || gap>1.8 ||
            Math.abs(pos.y-prev.y)>.2*pos.space || pos.spelling!==prev.spelling) return
      }
      if (note.spelling && note.spelling!==pos.spelling) return
      if (!Number.isFinite(pos.duration) || Math.abs(pos.duration-note.duration)>EPS) return
      spans.push({start:note.start,end:note.start+note.duration,pos,staff:note.staff})
    }
  }
  // A swapped pair of different pitches is not a usable alignment either.
  const frontier=new Map()
  for (const span of spans.sort((a,b)=>a.start-b.start)) {
    const prev=frontier.get(span.staff)
    if (prev && span.start<=prev.start+EPS) {
      if (span.pos.x<=prev.left) return
      prev.first=Math.min(prev.first,span.pos.x)
      prev.right=Math.max(prev.right,span.pos.x)
      // Allow shifted heads in a cluster, never a chord spanning the bar.
      if (prev.right-prev.first>4*span.pos.space) return
    } else {
      if (prev && span.pos.x<=prev.right) return
      frontier.set(span.staff,{start:span.start,left:prev?.right??-Infinity,first:span.pos.x,right:span.pos.x})
    }
  }
  return spans
}

function appendFrames(frames,measure,base,spans) {
  // Only publish changed sets of heads, including explicit empty sets for rests.
  const changes=new Map([[measure.start,[]]])
  for (const span of spans) {
    group(changes,span.start,{add:true,head:span.pos})
    if (span.end<measure.end-EPS) group(changes,span.end,{add:false,head:span.pos})
  }
  const active=new Set(), first=frames.length
  for (const start of [...changes.keys()].sort((a,b)=>a-b)) {
    for (const {add,head} of changes.get(start)) {
      if (add) active.add(head)
      else active.delete(head)
    }
    // Bound frame storage on exceptionally dense or malformed polyphony.
    if (active.size>64) {
      frames.length=first
      frames.push({...base,barOnly:true})
      return
    }
    frames.push({...base,start,heads:[...active]})
  }
}

function ordered(a,b) {
  if (b.page<a.page || b.system<a.system) return false
  if (a.page!==b.page) return a.system!==b.system
  if (a.system!==b.system) return b.frame[1]>=a.frame[3]
  return b.frame[0]>=a.frame[2] && b.frame[1]<a.frame[3] && b.frame[3]>a.frame[1]
}

export function doubtfulBars(layout) {
  const questions=layout?.questions===undefined ? [] : layout.questions
  if (!Array.isArray(questions) || questions.some(q=>!Array.isArray(q?.bars) ||
      !q.bars.every(id=>typeof id==='string' && id.length))) return null
  return new Set(questions.flatMap(q=>q.bars))
}

export function locate(score, layout, pages) {
  if (!layout || !Array.isArray(layout.pages) || layout.pages.length!==pages.length ||
      !Array.isArray(layout.bars) || layout.bars.length!==score.measures.length) return []
  const frames=[],marks=new Map(),labels=new Set()
  if (Array.isArray(layout.marks)) {
    for (const mark of layout.marks) if (mark) group(marks,mark.bar,mark)
  }
  const doubtful=doubtfulBars(layout)
  // Validate both neighbours before publishing either side of a conflict.
  const sources=layout.bars.map(bar=>sourcePage(bar,layout.pages,pages))
  const conflicts=new Set()
  let previous
  for (const [i,measure] of score.measures.entries()) {
    if (!measure.id || layout.bars[i]?.bar!==measure.id || labels.has(measure.id)) return []
    labels.add(measure.id)
    if (!sources[i]) continue
    if (previous!==undefined && !ordered(layout.bars[previous],layout.bars[i])) {
      conflicts.add(previous)
      conflicts.add(i)
    }
    previous=i
  }
  for (const [i,measure] of score.measures.entries()) {
    const bar=layout.bars[i],page=conflicts.has(i) ? null : sources[i]
    const base={start:measure.start,measure:i+1,heads:[]}
    if (!page) {
      frames.push(base)
      continue
    }
    base.frame=bar.frame
    base.page=page.number
    const spans=!doubtful || doubtful.has(bar.bar) ? null : matchHeads(measure,bar,marks.get(bar.bar)??[],page)
    if (!spans) frames.push({...base,barOnly:true})
    else appendFrames(frames,measure,base,spans)
  }
  return frames
}
