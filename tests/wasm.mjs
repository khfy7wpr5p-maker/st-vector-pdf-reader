import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const moduleBytes = await readFile('engine/target/wasm32-unknown-unknown/release/vpr.wasm')
const {instance} = await WebAssembly.instantiate(moduleBytes)
const engine = instance.exports
assert.equal(engine.prepare(0),0)
const invalid = new TextEncoder().encode('%PDF-1.4')
const at = engine.prepare(invalid.length)
assert.ok(at > 0)
new Uint8Array(engine.memory.buffer,at,invalid.length).set(invalid)
assert.equal(engine.read_score(),0)
console.log('Copyist WASM rejected truncated input.')

import {examplePdf} from '../web/sample.mjs'
function decode(pdf) { return readReview(pdf)?.reading ?? null }
function readReview(pdf) {
  const start = engine.prepare(pdf.length)
  assert.ok(start > 0)
  new Uint8Array(engine.memory.buffer, start,pdf.length).set(pdf)
  const size = engine.read_score()
  if (size === 0) return null
  return JSON.parse(new TextDecoder().decode(new Uint8Array(engine.memory.buffer,engine.output(),size)))
}
assert.ok(readReview(examplePdf())?.marks, "Copyist note positions required")
const result = decode(examplePdf())
assert.deepEqual([result.bars,result.notes,result.unread,result.notices],[3,3,[],[]])
const xml = result.musicxml
assert.deepEqual(Array.from(xml.matchAll(/<root-step>(.*?)<\/root-step>/g), item=>item[1]),['A','E','D'])
assert.deepEqual(Array.from(xml.matchAll(/<kind[^>]*>(.*?)<\/kind>/g), item=>item[1]),['minor','major','minor'])
assert.deepEqual(Array.from(xml.matchAll(/<step>(.*?)<\/step><octave>(\d)<\/octave>/g), item=>item[1]+item[2]),['A4','E4','D5'])
assert.equal(xml.match(/<duration>4<\/duration>/g)?.length,3)
assert.equal(decode(examplePdf({scan:true})),null)
console.log('Copyist WASM verified 3 bars, pitches, durations and written Am, E and Dm. Scan refused.')

const ambiguous = decode(examplePdf({symbols:['Am','e','dm']}))
assert.equal(ambiguous.notes,3)
assert.ok((ambiguous.musicxml.match(/<harmony /g) ?? []).length < 3)
const omitted = new TextDecoder().decode(examplePdf()).replace('290 90 Td (W)','290 90 Td (Z)')
const missing = decode(new TextEncoder().encode(omitted))
assert.equal(missing.notes,2)
assert.match(missing.musicxml,/<forward>/)
const melody = decode(examplePdf({symbols:['','','']}))
assert.equal(melody.notes,3)
assert.ok(!melody.musicxml.includes('<harmony'))
console.log('Silent omissions and a score without harmony are reproducible on the pinned engine.')

const review = readReview(examplePdf({symbols:['','','']}))
assert.deepEqual(review.pages,[[600,230]])
assert.equal(review.bars.length,3)
assert.equal(review.marks.length,3)
assert.equal(review.reading.musicxml,melody.musicxml)
for (const [i,mark] of review.marks.entries()) {
  const bar = review.bars[i]
  assert.equal(mark.page,0)
  assert.equal(mark.bar,bar.bar)
  assert.ok(bar.staves.some(([staff])=>staff===mark.staff))
  assert.ok(mark.at[0]>bar.frame[0] && mark.at[0]<bar.frame[2])
  assert.ok(Math.abs(mark.at[1]-[125,140,110][i]) < 1)
}
console.log('Unaided note locations verified for three unlabelled measures.')

import {studyPdf} from './score-pdf.mjs'
for (const options of [
  {transform:'1 0 0 1 10 10',box:'/MediaBox [0 0 620 250] /CropBox [10 10 610 240]'},
  {transform:'0 1 -1 0 230 0',box:'/MediaBox [0 0 230 600] /Rotate 90'},
]) {
  const transformed=readReview(studyPdf(options))
  assert.deepEqual(transformed.pages,review.pages)
  assert.deepEqual(transformed.marks,review.marks)
  assert.deepEqual(transformed.bars,review.bars)
}
const pair=readReview(studyPdf({pages:2,stack:true}))
assert.deepEqual(pair.bars.map(b=>b.page),[0,0,0,1,1,1])
assert.deepEqual(pair.marks.map(n=>n.page),[0,0,0,0,1,1,1,1])
assert.deepEqual(pair.marks.slice(4,6).map(n=>n.at),[[142.8,125],[142.8,105]])
console.log('Verified crop, rotation, two pages, and two heads sharing one onset.')

// A conflicting rest creates a real unread bar in this pinned Copyist build.
// Keep stream sizes and xref offsets unchanged when swapping the glyph.
const conflict=new TextDecoder().decode(studyPdf()).replace('<E084>','<E4E3>')
  .replace('290 90 Td (W)','290 110 Td(4)')
const uncertain=readReview(new TextEncoder().encode(conflict))
assert.equal(uncertain.bars[0].page,0)
assert.equal(uncertain.reading.unread[0].place.page,1)
assert.equal(uncertain.reading.unread[0].bar,1)
assert.ok(uncertain.reading.notices.length>0)
console.log('The original warning and one-based page of an unread measure are preserved.')

const changes=readReview(studyPdf({changes:true,symbols:['Am','Dm','E']})).reading
assert.deepEqual([changes.bars,changes.notes,changes.unread,changes.notices],[3,5,[],[]])
const measures=changes.musicxml.match(/<measure [\s\S]*?<\/measure>/g)
assert.equal(measures[0].match(/<root-step>A<\/root-step>/g).length,2)
assert.match(measures[1],/<root-step>D<\/root-step>.*<\/harmony>\s*<note><rest\/><duration>2<\/duration>/)
assert.match(measures[1],/<kind [^>]*>none<\/kind>/)
console.log('Verified consecutive identical chords and a chord over a rest followed by N.C.')

// These intentionally tiny generated PDFs contain no source repertoire.
// Assert the MusicXML used for sound and the independent notehead marks used for tracking.
function opening(signs, extra={}) {
  const {reading,marks}=readReview(studyPdf({signs,...extra}))
  assert.deepEqual([reading.notices,reading.unread],[[],[]])
  const xml=reading.musicxml
  const pitches=Array.from(xml.matchAll(/<pitch>(.*?)<\/pitch>/g),([,pitch])=>{
    const value=field=>pitch.match(new RegExp('<'+field+'>(.*?)</'+field+'>'))?.[1]
    return [value('step'),Number(value('alter') ?? 0),Number(value('octave'))]
  })
  return {key:Number(xml.match(/<fifths>(.*?)<\/fifths>/)?.[1]),pitches,marks:marks.map(m=>m.pitch)}
}

assert.equal(opening([[75,130,'S'],[86,115,'S']]).key,2)
const flats=opening([[75,110,'F'],[86,125,'F']])
assert.equal(flats.key,-2)
assert.deepEqual(flats.pitches[1],['E',-1,4])
// A signature can share both heights with the first chord. Its E flat still
// applies in the next measure, even with separate sharps beside the chord.
const keyed=opening([[75,110,'F'],[86,125,'F'],[134,110,'W'],[134,125,'W']])
assert.equal(keyed.key,-2)
assert.deepEqual(keyed.marks,['a4','bf4','ef5','ef4','d5'])
const combined=opening([[75,110,'F'],[86,125,'F'],[111,105,'S'],[119,125,'S'],[134,125,'W']])
assert.equal(combined.key,-2)
assert.deepEqual(combined.marks,['as4','es5','ef4','d5'])
// The third sign in a column is equally close to two heads. Preserve the
// original treatment of this group regardless of PDF paint order.
for (const ys of [[90,95],[95,90]]) {
  const heads=[[134,125,'W'],...ys.map(y=>[134,y,'W'])]
  const control=opening(heads)
  for (const signs of [
    [[116,105,'S'],[116,125,'S'],[116,92.5,'F']],
    [[116,105,'S'],[116,92.5,'F'],[116,125,'S']],
  ]) assert.deepEqual(opening([...signs,...heads]),control)
}
// Later systems can group the key and both note signs in one compact run.
const compact=opening([[78,110,'F'],[90,125,'F'],[105,105,'S'],[118,125,'S'],[134,125,'W']],{omitTime:true})
assert.deepEqual(compact,combined)
// Two imprecise signs both match one head. They do not establish a chord.
assert.equal(opening([[105,102.6,'S'],[118,107.4,'S']]).marks[0],'a4')
assert.equal(opening([[116,105,'S']]).marks[0],'as4')
for (const [symbol,alter,suffix] of [['S',1,'s'],['F',-1,'f']]) {
  const signs=[[105,105,symbol],[118,125,symbol],[134,125,'W']]
  const chord=opening(signs,{changes:true})
  assert.equal(chord.key,0)
  assert.deepEqual(chord.pitches.slice(0,3),[['A',alter,4],['E',alter,5],['A',alter,4]])
  assert.deepEqual(chord.marks.slice(0,3),['a'+suffix+'4','e'+suffix+'5','a'+suffix+'4'])
  const cancelled=opening([...signs,[182,105,'N']],{changes:true})
  assert.deepEqual(cancelled.pitches.slice(0,3),[['A',alter,4],['E',alter,5],['A',0,4]])
  assert.equal(cancelled.marks[2],'a4')
  const reset=opening([...signs,[290,105,'W']])
  assert.deepEqual(reset.pitches.filter(([step])=>step==='A'),[['A',alter,4],['A',0,4]])
}
const column=opening([[116,125,'S'],[116,105,'S']],{stack:true})
assert.deepEqual(column.marks.slice(0,2),['as4','es5'])
const wide=opening([[105,105,'S'],[118,125,'S'],[118,95,'S'],[134,95,'W']],{stack:true})
assert.deepEqual(wide.pitches.slice(0,3),[['F',1,4],['A',1,4],['E',1,5]])
console.log('Verified opening sharps, flats, naturals, repeats, bar reset and real signatures.')

function readTies(ties) {
  const {reading,marks}=readReview(studyPdf({ties}))
  assert.deepEqual([reading.bars,reading.unread,reading.notices],[3,[],[]])
  const notes=Array.from(reading.musicxml.matchAll(/<note>(.*?)<\/note>/g),m=>m[1])
  assert.equal(marks.length,notes.filter(n=>!n.includes('<rest')).length)
  return notes.map(n=>{
    const types=tag=>Array.from(n.matchAll(new RegExp('<'+tag+' type="(start|stop)"','g')),m=>m[1])
    assert.deepEqual(types('tie'),types('tied'))
    return {voice:Number(n.match(/<voice>(\d+)<\/voice>/)[1]),ties:types('tie'),slurs:types('slur')}
  })
}

const countStarts=notes=>notes.filter(n=>n.ties.includes('start')).length
// A level phrase over a different bass pitch must not sustain through it.
const phrase=readTies({phrase:true})
assert.deepEqual([0,5,10].map(i=>phrase[i].ties),[[],[],[]])
assert.equal(countStarts(phrase),8)
for (const gap of ['rest','forward']) {
  const interrupted=readTies({kind:'voices',gap})
  assert.deepEqual(interrupted.flatMap(n=>n.ties),[])
}
const solo=readTies({kind:'voices',solo:true})
assert.deepEqual(solo.filter(n=>n.ties.length).map(n=>[n.voice,n.ties]),[[2,['start']],[1,['stop']]])
for (const settings of [{curve:false},{slope:4},{repeat:false}]) {
  const chord=readTies(settings)
  // Changing the third bass note only breaks the second of the two ties.
  const bass=[0,5,10].map(i=>chord[i].ties)
  assert.deepEqual(bass,settings.repeat===false ? [['start'],['stop'],[]] : [[],[],[]])
  assert.equal(countStarts(chord),settings.repeat===false ? 9 : 8)
  const two=readTies({...settings,kind:'voices'})
  assert.equal(countStarts(two),0)
  if (settings.slope) assert.equal(two.filter(n=>n.slurs.length).length,2)
}
const voices=readTies({kind:'voices'})
assert.deepEqual(voices.filter(n=>n.voice===1).flatMap(n=>n.ties),[])
assert.deepEqual(voices.filter(n=>n.voice===2).map(n=>n.ties),[[],['start'],['stop'],[]])
assert.deepEqual(voices.flatMap(n=>n.slurs),[])
for (const low of [40,35]) {
  const written=readTies({low})
  assert.equal(written.length,18)
  for (const start of [0,5,10]) {
    const expected=start===0 ? ['start'] : start===5 ? ['stop','start'] : ['stop']
    for (const note of written.slice(start,start+5)) assert.deepEqual(note.ties,expected)
  }
  assert.equal(countStarts(written),10)
}
console.log('Verified printed ties across a crossing voice and on low ledger notes, with slur and re-attack controls.')

function beamedBar(unison) {
  const {reading,marks}=readReview(studyPdf({unison}))
  assert.deepEqual([reading.bars,reading.unread,reading.notices],[3,[],[]])
  const bar=reading.musicxml.match(/<measure [\s\S]*?<\/measure>/g)[1]
  const notes=Array.from(bar.matchAll(/<note>(.*?)<\/note>/g),m=>m[1])
  const heads=marks.filter(m=>m.bar==='2')
  assert.equal(heads.length,notes.length)
  return {bar,notes,heads}
}
// Isolated unisons still need independent voices without a surrounding chord pattern.
assert.match(beamedBar({chords:false}).bar,/<backup>/)
// A separate flag on the beamed stem signals an independent voice.
assert.match(beamedBar({flag:true}).bar,/<backup>/)
// A short incoming tie lands on one head only, even without a curve ID.
const incoming=beamedBar({incoming:true}).bar
assert.match(incoming,/<backup>/)
assert.deepEqual(incoming.match(/<tie type="\w+"/g)?.sort(),['<tie type="start"','<tie type="stop"'])
for (const settings of [{second:true},{},{reverse:true},{slur:true},{slur:true,reverse:true}]) {
  const {bar,notes,heads}=beamedBar(settings)
  assert.equal(notes.length,11)
  assert.doesNotMatch(bar,/<backup>|<forward>|<voice>2<\/voice>/)
  assert.ok(notes.every(n=>n.includes('<voice>1</voice>')&&n.includes('<duration>1</duration>')))
  assert.deepEqual(notes.flatMap((n,i)=>n.includes('<chord')?[i]:[]),[1,4,9])
  const pitch=n=>n.match(/<pitch>(.*?)<\/pitch>/)[1]
  assert.equal(pitch(notes[3])===pitch(notes[4]),!settings.second)
  if (settings.slur) {
    assert.match(notes[3],/<slur [^>]*type="start"/)
    assert.match(notes[5],/<slur [^>]*type="stop"/)
    assert.equal(bar.match(/<slur /g).length,2)
    assert.doesNotMatch(bar,/<tie /)
  }
  const pair=heads.filter(h=>h.pitch==='a4')
  assert.deepEqual(pair.map(h=>h.at[0]).sort((a,b)=>a-b),settings.second?[298]:[298,310])
}
console.log('Verified a beamed unison keeps both heads in one voice and an isolated pair stays separate.')

function soloBars(kind,options={}) {
  const {reading,marks}=readReview(studyPdf({solo:{kind,...options}}))
  const bars=reading.musicxml.match(/<measure [\s\S]*?<\/measure>/g)
  const lengths=bars.map(bar=>Array.from(bar.matchAll(/<duration>(\d+)<\/duration>/g),
    d=>Number(d[1])).reduce((a,b)=>a+b,0))
  return {bars,lengths,unread:reading.unread.map(u=>u.bar),notes:reading.notes,marks,estimated:reading.estimatedPickup}
}
const split=soloBars('split')
assert.deepEqual(split.unread,[],'split phrase and the pickup after a repeat')
assert.deepEqual(split.lengths,[2,2,2,4,2,4])
assert.equal(split.notes,15)
assert.match(split.bars[1],/<rest\s*\/>/)
assert.match(split.bars[3],/<repeat direction="backward"/)
assert.deepEqual(soloBars('split',{plain:true}).unread,[1,2])
assert.deepEqual(soloBars('split',{thin:true}).unread,[1,2])
assert.deepEqual(soloBars('split',{noRepeat:true}).unread,[4])
assert.deepEqual(soloBars('split',{missing:true}).unread,[1,2,4])
assert.deepEqual(soloBars('split',{full:true}).unread,[2,3,5])
const extension=soloBars('extension')
assert.deepEqual(extension.unread,[],'timed small notes between two fermatas')
assert.deepEqual(extension.lengths,[3,5,3])
assert.equal(extension.notes,11)
assert.equal(extension.marks.filter(m=>m.bar==='2').length,5)
assert.equal(extension.bars[1].match(/<fermata/g).length,2)
assert.doesNotMatch(extension.bars[1],/<grace|<backup|<forward/)
// A widely spaced first cue cannot give a close grace note its own beat.
for(const options of [{close:true},{onePause:true},{normal:true},{noReturn:true}]) {
  assert.deepEqual(soloBars('extension',options).unread,[2])
}
const pickup=soloBars('opening')
assert.deepEqual(pickup.lengths,[1,3,3,3,3],'short opening rest')
assert.equal(pickup.estimated,true)
assert.match(pickup.bars[0],/implicit="yes"/)
assert.match(pickup.bars[0],/<rest\s*\/>/)
for(const options of [{width:90},{width:59},{width:71},{offset:9},{uneven:true},{noRepeat:true}]) {
  const full=soloBars('opening',options)
  assert.equal(full.lengths[0],3)
  assert.ok(!full.estimated)
}
console.log('Verified split phrases, a metrical extension and a short opening rest with controls.')

// A numbered volta starts above the staff. Its hook is not a missing note.
for (const hook of ['volta','unnumbered','bare','extra']) {
  const pdf=studyPdf({solo:{kind:'opening',hook}})
  const {reading,marks,questions}=readReview(pdf)
  assert.equal(reading.notes,3)
  assert.equal(marks.length,3)
  const flagged=questions.some(q=>q.kind==='ink' && q.bars.includes('4'))
  assert.equal(flagged,hook!=='volta',hook)
}
console.log('Verified a numbered ending keeps note tracking while stray stems stay flagged.')

// A stem may turn down when the upper voice briefly plays alone. A low
// continuation beside a gap is not evidence for changing its voice.
function ensembleBar(kind,staff=0) {
  const r=decode(studyPdf({ensemble:{kind,staff}}))
  assert.deepEqual(r.unread,[])
  assert.deepEqual(r.notices,[])
  const part=r.musicxml.split('<part id=')[staff===0?1:2]
  const measure=part.split('<measure number="2"')[1].split('</measure>')[0]
  return Array.from(measure.matchAll(/<note>([\s\S]*?)<\/note>/g),m=>m[1])
    .filter(n=>Number(n.match(/<staff>(\d+)/)?.[1]??1)===(staff===2?2:1))
}
const groups=notes=>notes.map(n=>Number(n.match(/<voice>(\d+)/)[1]))
assert.deepEqual(groups(ensembleBar('low')),[1,1,1,2,2])
assert.deepEqual(groups(ensembleBar('gap')),[1,1,1,1,2])
assert.deepEqual(groups(ensembleBar('gap',2)),[5,5,5,5,6])
console.log('Verified primary line through a stem change and preserved an independent low line.')
assert.deepEqual(groups(ensembleBar('beam')),[1,2,2,2,2,2,2])
assert.deepEqual(groups(ensembleBar('chain',1)),[1,1,1,1,1,1])
const lengths=notes=>notes.map(n=>Number(n.match(/<duration>(\d+)/)[1]))
const rested=ensembleBar('rests',1)
assert.deepEqual(lengths(rested),[1,1])
assert.deepEqual(groups(rested),[1,1])
assert.match(rested[0],/<rest\s*\/>/)
assert.deepEqual(groups(ensembleBar('rests',2)),[5,5,6,6,6])
assert.deepEqual(lengths(ensembleBar('single',1)),[8,1,1,1,2,2,2])
assert.deepEqual(lengths(ensembleBar('overlap',1)),[8,2,2,2,2,1,1])
assert.deepEqual(groups(ensembleBar('overlap',1)),[1,2,2,2,2,3,3])
assert.deepEqual(groups(ensembleBar('cue')),[1,1,2,2])
assert.deepEqual(groups(ensembleBar('chord')),[1,1,1,1])
assert.deepEqual(groups(ensembleBar('sameSize')),[1,1,1,1])
assert.deepEqual(ensembleBar('cue').map(n=>n.includes('<cue')), [false,false,true,true])
assert.ok(ensembleBar('chord').every(n=>!n.includes('<cue')))
assert.deepEqual(groups(ensembleBar('continuous')),[1,2,2,2,2,2,2,2,2])
console.log('Verified separate stems, silent cues, a continuous bass and aligned rests.')
const tied=ensembleBar('tied',1).filter(n=>n.includes('<tie '))
assert.deepEqual(groups(tied),[2,2])
assert.match(tied[0],/<tie type="start"/)
assert.match(tied[1],/<tie type="stop"/)
assert.ok(ensembleBar('normalStems').every(n=>!n.includes('<cue')))
assert.deepEqual(groups(ensembleBar('raised',2).filter(n=>n.includes('<rest'))),[5])
assert.equal(readReview(studyPdf({ensemble:{kind:'cue'}})).questions.length,0)
assert.ok(readReview(studyPdf({ensemble:{kind:'sameSize'}})).questions.length>0)
console.log('Ties, normal-sized stems, raised rests and ambiguous extra strokes preserved.')

// Two explicit stems carrying a single pitch in two voices. The shared
// drawing overprints the glyph, but each voice still owns just one slot.
for (const [kind,expected] of [
  ['shared',[[217,'4',true],[217,'8',false],[243,'8',false]]],
  ['adjacent',[[217,'4',true],[231,'2',false]]]
]) {
  const r=readReview(studyPdf({ensemble:{kind}}))
  assert.deepEqual(r.reading.unread,[])
  assert.deepEqual(r.questions,[])
  const first=r.bars[1].staves[0][0]
  const marks=r.marks.filter(m=>m.bar==='2' && m.staff===first && m.at[1]===95)
  assert.deepEqual(marks.map(m=>[m.at[0],m.length,m.up]),expected)
}
console.log('Verified shared and adjacent noteheads with separate stem directions.')

// A reduced, thin stem lines up with a full-size note at the same time.
// Only the full-size note belongs to the continuing line.
const upperCue=ensembleBar('upperCue')
assert.deepEqual(upperCue.map(n=>n.includes('<cue')),[false,false,true])
assert.deepEqual(groups(upperCue),[1,1,2])
assert.deepEqual(upperCue.map(n=>n.match(/<step>(.)/)[1]),['C','G','F'])
assert.ok(upperCue.every(n=>!n.includes('<grace')))
for (const kind of ['fullPartner','heavyPartner','offsetPartner']) {
  const notes=ensembleBar(kind)
  assert.ok(notes.every(n=>!n.includes('<cue')),kind)
  assert.equal(notes.some(n=>n.includes('<grace')),kind==='offsetPartner')
}
// Only one triplet is printed between the two piano staves. A separate
// digit or a missing group must keep the upper staff under review.
const paired=readReview(studyPdf({ensemble:{kind:'pairedTriplet'}}))
assert.deepEqual(paired.reading.unread,[])
assert.deepEqual(paired.questions,[])
assert.equal(paired.reading.musicxml.match(/<time-modification>/g)?.length,3)
assert.deepEqual(groups(ensembleBar('pairedTriplet',1)),[1,2,2,2,2])
assert.deepEqual(lengths(ensembleBar('pairedTriplet',2)),[1,1,1,3,3,3])
for(const kind of ['orphanDigit','twoDigits']) {
  const {reading}=readReview(studyPdf({ensemble:{kind}}))
  assert.deepEqual(reading.unread.map(b=>b.bar),[2])
}
console.log('Verified upper cues, independent voices and shared triplet figures.')

// A printed system number and independent rhythmic evidence must agree.
function numbered(missing,number,shortStaff) {
  return readReview(studyPdf({pages:2,ensemble:{missing,number,shortStaff}}))
}
for(const [where,next,total] of [['inside',5,8],['edge',4,6]]) {
  const {reading,bars,questions}=numbered(where,next)
  assert.equal(reading.bars,total,where)
  assert.equal(reading.notes,24)
  assert.deepEqual(reading.unread,[])
  assert.deepEqual(questions,[])
  assert.equal(bars.find(b=>b.page===1).bar,String(next))
  assert.equal(reading.musicxml.match(/<measure /g).length,2*total)
}
assert.equal(numbered('inside',4).reading.bars,7)
assert.equal(numbered('inside',undefined).reading.bars,7)
assert.equal(numbered('inside',5,0).reading.bars,7)
assert.equal(numbered('edge',undefined).reading.bars,5)
const staggered=readReview(studyPdf({pages:2,ensemble:{missing:'inside',number:5,kind:'staggered'}}))
assert.equal(staggered.reading.bars,8)
assert.deepEqual(staggered.reading.unread,[])
assert.deepEqual(staggered.questions,[])
assert.equal(staggered.reading.musicxml.match(/<chord\s*\/>/g).length,2)
console.log('Verified metered ensemble boundaries with and without printed system numbers.')

// Two moving lines around an independently held note. The second beat's
// chord stays in the descending line when the upper heads share a stem.
const held=ensembleBar('held',1)
assert.deepEqual(groups(held),[1,1,1,1,2,2,2,2,2,2,3])
assert.deepEqual(lengths(held),[2,2,1,1,2,2,2,2,1,1,4])
const separate=ensembleBar('separate',1)
assert.deepEqual(groups(separate),[1,1,1,1,1,1,2,3,3])
assert.deepEqual(lengths(separate),[2,1,1,2,1,1,4,2,2])
assert.deepEqual([...new Set(groups(ensembleBar('shortHold',1)))],[1,2])

// An incoming tie lands on the full head, while its small neighbour has
// its own stem and is aligned to the first beat in the accompaniment.
const partner=ensembleBar('tiedPartner')
assert.deepEqual(lengths(partner),[2,1,1,2])
assert.deepEqual(groups(partner),[1,1,1,2])
assert.match(partner[0],/<tie type="stop"/)
assert.ok(partner.every(n=>!/<grace|<cue/.test(n)))
for(const kind of ['freePartner','widePartner','sameStemWeight']) {
  assert.match(ensembleBar(kind)[0],/<grace/,kind)
}
console.log('Verified three piano voices and a timed unison beside a tie.')
assert.deepEqual(groups(ensembleBar('returning',1)),[1,1,1,1,1,2,2,2,2])
assert.deepEqual(groups(ensembleBar('different',1)),[1,2,2,2,2,2,2,2,2])
assert.deepEqual(ensembleBar('upperPair').map(n=>n.includes('<cue')),
  [true,true,false,false,false,false])
assert.ok(ensembleBar('heavyPair').every(n=>!n.includes('<cue')))
console.log('Verified a returning beamed phrase and matching cue pairs.')
const numberedPart=kind=>readReview(studyPdf({ensemble:{kind}})).reading
const fingers=numberedPart('fingers')
assert.deepEqual(fingers.unread,[])
assert.match(fingers.musicxml,/<fingering[^>]*>5<\/fingering>/)
assert.doesNotMatch(fingers.musicxml,/<time-modification>/)
assert.deepEqual(numberedPart('unclaimed').unread.map(b=>b.bar),[2])
assert.equal(numberedPart('fiveGroup').musicxml.match(/<time-modification>/g).length,5)
const fermata=numberedPart('fermata')
assert.deepEqual(fermata.unread,[])
assert.deepEqual(fermata.notices,[])
assert.equal(fermata.musicxml.match(/<fermata/g).length,1)
console.log('Verified fingering numbers, a quintuplet and a fermata over an empty staff.')

// The lower staff starts a recurring pattern, later on both staves.
// No voice change is inferred from a matching rhythm alone.
assert.deepEqual(groups(ensembleBar('otherHand',2)),[1,1,5,5,5,5,6])
const handoff=ensembleBar('switchHands',2)
assert.deepEqual(groups(handoff),[1,1,1,1,1,1,5])
assert.deepEqual(lengths(handoff),[1,1,1,1,1,1,8])
assert.deepEqual(groups(ensembleBar('switchHands',1)),[1,1])
console.log('Verified a recurring figure across both piano staves.')
const slurred=ensembleBar('slurredRepeat')
assert.match(slurred[0],/<slur type="stop"/)
assert.ok(slurred.every(n=>!n.includes('<tie ')))
assert.match(ensembleBar('tightTie')[0],/<tie type="stop"/)
const beams=ensembleBar('twoBeams',1)
assert.deepEqual(groups(beams),[1,1,1,1,1,2,2,2,2,2,2,2,2,2,2])
assert.deepEqual(lengths(beams),[2,2,2,1,1,2,2,2,2,2,2,1,1,1,1])
assert.deepEqual(lengths(ensembleBar('oneStem',1)),[4,4,4,1,1,1,1,1,1,4,4,4,4,4,4])
console.log('Verified rearticulation under a slur and two overlapping beamed voices.')
const across=ensembleBar('slurAcross',2)
assert.deepEqual(groups(across),[2,2,5,5,5,5,5,5,5,6])
assert.match(across[1],/<slur type="stop"/)
assert.ok(ensembleBar('slurAcross',1).some(n=>n.includes('<slur type="start"')))
assert.ok(groups(ensembleBar('noSlur',2)).every(n=>n>=5))
console.log('Verified the last beam changes staff only under the printed slur.')
const crossingPage=kind=>readReview(studyPdf({pages:2,ensemble:{kind}})).reading
const continuation=crossingPage('continuation')
assert.deepEqual(continuation.notices,[])
assert.equal(continuation.musicxml.match(/<slur /g).length,2)
assert.equal(crossingPage('shortMark').notices.length,1)
console.log('Verified slur continuation at the page break and rejected a shorter mark.')

// A beam reaches the upper staff. The short curve belongs to its last
// head, even though the upper chord is written first in the MusicXML.
for(const kind of ['bridgeTie','bridgeDigits','bridgeLone']) {
  const cross=ensembleBar(kind,1)
  const held=cross.filter(n=>n.includes('<tie '))
  assert.deepEqual(groups(held),[1,5],kind)
  assert.match(held[0],/<tie type="stop"/)
  assert.match(held[1],/<tie type="start"/)
  const bassLine=ensembleBar(kind,2)
  assert.deepEqual(lengths(bassLine),[2,2,2,1,1,2,2,4])
  assert.ok(bassLine.every(n=>!n.includes('<time-modification>')))
  if (kind==='bridgeDigits') {
    const digits=Array.from(bassLine.join('').matchAll(/<fingering[^>]*>(\d)<\/fingering>/g),m=>m[1])
    assert.deepEqual(digits,['5','3','1','1','4'])
  }
}
assert.deepEqual(numberedPart('bridgePartial').unread.map(b=>b.bar),[2,2])
for (const kind of ['bridgeFree','bridgeFar']) {
  assert.ok(ensembleBar(kind,1).every(n=>!n.includes('<tie ')),kind)
}
console.log('Verified short ties at a staff crossing and fingering beside the following beam.')

const fingerStudy=bracket=>decode(studyPdf({solo:{kind:'finger',bracket}}))
const bracketed=fingerStudy(true)
assert.deepEqual(bracketed.unread,[])
assert.equal((bracketed.musicxml.match(/<time-modification>/g)??[]).length,3)
const fingered=fingerStudy(false)
assert.deepEqual(fingered.unread,[])
assert.equal(fingered.notes,9)
assert.match(fingered.musicxml,/<fingering[^>]*>3<\/fingering>/)
assert.doesNotMatch(fingered.musicxml,/<time-modification>/)
console.log('Verified segmented staff lines, fingering and a separate triplet bracket.')

for(const tab of ['left','right']) {
  const r=decode(studyPdf({tab}))
  assert.ok(r,'a short segment of the '+tab+' edge must not turn TAB into a second part')
  assert.equal(r.bars,3)
  assert.equal(r.notes,3)
  assert.deepEqual(r.unread,[])
  assert.deepEqual(r.notices,['left out: the tablature (its staves of six lines)'])
}
for(const tab of ['five','unmarked']) assert.equal(decode(studyPdf({tab})),null)
console.log('Verified marked TAB with split outer strings. Incomplete evidence still blocks approval.')
