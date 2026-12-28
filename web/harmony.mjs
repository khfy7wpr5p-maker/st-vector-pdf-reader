import {doubtfulBars,staffMap} from './positions.mjs'

// Normalize only explicit synonyms. Preserve the spelling of the root and bass.
const aliases = {maj:'',M:'',min:'m','-':'m',min7:'m7','-7':'m7',M7:'maj7',
  '°':'dim','°7':'dim7','+':'aug','ø':'m7b5','ø7':'m7b5',sus:'sus4',M9:'maj9'}
function identity(symbol) {
  if (symbol==='N.C.') return symbol
  const match=/^([A-G][#b]?)([^/]*)(\/[A-G][#b]?)?$/.exec(symbol)
  if (!match) return null
  const [,root,quality,bass='']=match
  return root+(Object.hasOwn(aliases,quality) ? aliases[quality] : quality)+bass
}

const mismatch='Yazılı akorlar ile MusicXML uyuşmuyor. Akorların sırasını ve yazımını kontrol edin.'
export function compareEvidence(pages,markers,gaps) {
  const warnings=[...new Set(gaps)].map(n=>'Ölçü '+n+' için nota veya açık sus işareti bulunamadı.')
  const printed=pages.flatMap(p=>p.chords)
  if (printed.length!==markers.length || printed.some((c,i)=>
    c.review || !identity(c.symbol) || identity(c.symbol)!==identity(markers[i].symbol))) warnings.push(mismatch)
  return warnings
}

function firstAt(items,left) {
  let low=0, high=items.length
  while (low<high) {
    const mid=(low+high)>>>1
    if (items[mid].chord.box.x<left) low=mid+1
    else high=mid
  }
  return low
}

// The printed symbol must fit one verified measure and one staff. Horizontal
// positions determine containment and order, never musical time.
function assignPrinted(row,items,bar,measure) {
  const staves=staffMap(measure,bar)
  if (!staves?.size || !items.length) return
  const [left,,right]=bar.frame
  const below=row.expected.some(m=>m.placement==='below')
  const staffList=[...staves.values()]
  row.staves=staffList
  for (let i=firstAt(items,left);i<items.length;i++) {
    const item=items[i], {x,y,w,h}=item.chord.box
    if (x>=right) break
    if (x+w>right || !(w>0 && h>0)) continue
    for (const [j,staff] of staffList.entries()) {
      const top=Math.max(staff.y0-8*staff.space,staffList[j-1]?.y1??0)
      const bottom=Math.min(staff.y1+8*staff.space,staffList[j+1]?.y0??Infinity)
      const above=y>=top && y+h<=staff.y0
      if (!above && !(below && y>=staff.y1 && y+h<=bottom)) continue
      if (item.owner) {
        item.owner.invalid=true
        row.invalid=true
      }
      item.owner=row
      row.printed.push({chord:item.chord,staff:staff.id,placement:above?'above':'below'})
    }
  }
}

function matchMeasure(row,measure) {
  const {expected,printed,staves}=row
  if (row.invalid || expected.length!==printed.length) return
  const tracks=new Map()
  for (const entry of printed) {
    const key=entry.staff+'/'+entry.placement
    if (!tracks.has(key)) tracks.set(key,[])
    const list=tracks.get(key)
    const prev=list.at(-1)?.box
    if (prev && entry.chord.box.x<prev.x+prev.w) return
    list.push(entry.chord)
  }
  for (const list of tracks.values()) list.reverse()
  const matches=[]
  let previous=-Infinity
  for (const marker of expected) {
    if (!Number.isFinite(marker.start) || marker.start<measure.start || marker.start>=measure.end ||
        marker.start-previous<1e-6) return
    previous=marker.start
    const part=marker.part+'/'
    const staff=marker.staff==null ? staves.filter(s=>s.id.startsWith(part)).map(s=>s.id) : [part+marker.staff]
    if (staff.length!==1) return
    const chord=tracks.get(staff[0]+'/'+marker.placement)?.pop()
    if (!chord || chord.approximate || chord.page!==row.page) return
    matches.push({marker,chord,staff:staff[0].split('/')[1]})
  }
  if (compareEvidence([{chords:matches.map(m=>m.chord)}],expected,[]).length) return
  return matches
}

export function clearEvidence(pages) {
  for (const page of pages) for (const chord of page.chords) {
    for (const key of ['measure','quarter','quarterInMeasure','part','staff','system']) delete chord[key]
  }
}

export function bindHarmony(score,layout,pages,partsMatch=true) {
  clearEvidence(pages)
  const notices=compareEvidence([],[],score.gaps)
  if (!score.markers.length && pages.every(p=>!p.chords.length)) return {markers:[],notices}
  const rows=score.measures.map(()=>({expected:[],printed:[]}))
  for (const marker of score.markers) rows[marker.measure-1].expected.push(marker)
  const items=pages.map(p=>p.chords.map(chord=>({chord})).sort((a,b)=>a.chord.box.x-b.chord.box.x))
  const doubtful=doubtfulBars(layout)
  for (const frame of score.frames) {
    const row=rows[frame.measure-1]
    if (!frame.page || row.page) continue
    const bar=layout.bars[frame.measure-1]
    row.page=frame.page
    row.system=bar.system
    row.invalid=!partsMatch || !doubtful || doubtful.has(bar.bar)
    assignPrinted(row,items[frame.page-1],bar,score.measures[frame.measure-1])
  }
  // A visible but unplaced chord might end a previous one anywhere on that page.
  const unplaced=new Set()
  items.forEach((group,i)=>{
    if (group.some(item=>!item.owner)) unplaced.add(i+1)
  })
  for (const page of unplaced) notices.push('Sayfa '+page+' üzerindeki akor konumu doğrulanamadı.')
  const markers=[]
  for (const [i,row] of rows.entries()) {
    const measure=score.measures[i]
    const matches=matchMeasure(row,measure)
    if (!row.page || !matches || unplaced.has(row.page)) {
      if (!unplaced.has(row.page)) notices.push('Ölçü '+(i+1)+' için akor eşleşmesi doğrulanamadı.')
      markers.push({measure:i+1,start:measure.start,clear:true})
      continue
    }
    for (const {marker,chord,staff} of matches) {
      Object.assign(chord,{measure:i+1,quarter:marker.start,quarterInMeasure:marker.start-measure.start,
        part:marker.part+1,staff,system:row.system+1})
      markers.push({...marker,page:row.page,box:chord.box,clear:marker.symbol==='N.C.'})
    }
  }
  return {markers,notices}
}
