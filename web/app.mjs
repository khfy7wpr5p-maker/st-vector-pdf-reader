import {openPdf, maxSize, render} from './pdf-reader.mjs'
import {chooseRoute, convert} from './engine.mjs'
import {chordNotes} from './triad.mjs'
import {inspectScore} from './score.mjs'
import {audition,playScore,stop,stopAll} from './audio.mjs'
import {drawFrame} from './overlay.mjs'
import {examplePdf} from './sample.mjs'

const el = id => document.getElementById(id)
const kinds = {vector:'Vektör adayı', scan:'Tarama', text:'Metin', mixed:'Karma içerik',
  unknown:'Belirsiz', empty:'Boş sayfa'}
const states = {
  ready:['Copyist',''],
  missing:['Motor yok','Bu sürümde Copyist kurulu olmadığı için yalnızca yazılı akorlar incelenebilir.'],
  error:['Motor hatası','Nota okuma tamamlanamadı. Akorları sayfadan kontrol edin.'],
  rejected:['Okunamadı','Copyist bu belgeden güvenilir bir nota çıktısı alamadı.'],
  review:['Kontrol gerekli','Belgeyi sayfa sayfa kontrol edin. MusicXML indirme kapalı.'],
  omr:['OMR gerekli','Sayfalar görüntü içeriyor. Ayrı bir OMR aracı kullanın. Dosya gönderilmedi.'],
  text:['Yalnızca metin','Metinden akor okunabilir. Nota süresi ve ölçü konumu belirlenemez.'],
  timeout:['Süre doldu','Okuma süresi 30 saniyeyi geçti. Daha kısa bir PDF deneyin.'],
}
let current

function reset() {
  stopAll()
  if (current) cancelPaint(current)
  current?.abort.abort()
  current = null
  el('work').hidden = true
  el('marker').hidden = true
  measureLabel()
  for (const id of ['noteOverlay','canvasSlot','hits','symbols','problems','engine','hint','summary']) el(id).replaceChildren()
  for (const id of ['play','xml','report']) el(id).disabled = true
  el('engine').removeAttribute('data-state')
}

function failure(error) {
  reset()
  el('reader').dataset.status = 'error'
  el('message').textContent = error.name === 'PasswordException'
    ? 'Parola korumalı PDF açılamıyor.'
    : error.message?.includes('sayfa') || error.message?.includes('MB')
      ? error.message : 'PDF açılamadı. Dosyayı kontrol edip tekrar deneyin.'
}

function position(node,box,page) {
  Object.assign(node.style, {
    left:100*box.x/page.width+'%',top:100*box.y/page.height+'%',
    width:100*box.w/page.width+'%',height:100*box.h/page.height+'%',
  })
}

function selectChord(session,page,index,tap = false) {
  const chord = page.chords[index]
  const {box,source,symbol,review} = chord
  if (symbol==='N.C.') {
    if (!session.playing) clearChord(session)
    el('hint').textContent = 'N.C. bu bölümde akor olmadığını belirtir.'
    return
  }
  if (!tap || !session.playing) {
    const marker = el('marker')
    marker.hidden = false
    position(marker,box,page)
    const stage = el('stage')
    stage.scrollLeft = marker.offsetLeft - stage.clientWidth/2
    if (session.playing && !session.frame?.page) {
      const bounds = marker.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > innerHeight) marker.scrollIntoView({block:'center'})
    }
    Array.from(el('symbols').children).forEach((node,i)=>{
      node.setAttribute('aria-pressed',String(i===index))
      if (i===index && session.playing) node.setAttribute('aria-current','true')
      else node.removeAttribute('aria-current')
    })
  }
  const pitches = review ? null : chordNotes(symbol)
  if (tap && pitches) audition(pitches).catch(()=>audioError(session))
  el('hint').textContent = review
    ? '“'+source+'” belirsiz. Akor adını sayfadan doğrulayın.'
    : (pitches ? 'Akoru ayrıca duymak için adına dokunun.' : 'Bu simge için akor önizlemesi yok.')
}

function clearPointers(session) {
  clearChord(session)
  el('noteOverlay').replaceChildren()
}

function clearChord(session) {
  session.selected = null
  el('marker').hidden = true
  el('symbols').querySelector('[aria-current]')?.removeAttribute('aria-current')
  el('symbols').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false')
  el('tracking').textContent = ''
}

function measureLabel(value) {
  const label = value ? 'Ölçü '+value : ''
  if (el('measure').textContent !== label) el('measure').textContent = label
  el('measure').hidden = !value
  el('kind').hidden = !!value
}

function paintPlaying(session) {
  const {marker,frame} = session
  const page = session.pages[session.index]
  if (frame?.page && frame.page !== page.number) return
  drawFrame(el('noteOverlay'),page,frame)
  if (marker?.clear || marker?.page !== page.number || !frame?.page) {
    if (session.selected) clearChord(session)
    return
  }
  if (session.selected === marker) return
  const index = page.chords.findIndex(c=>c.box===marker.box)
  if (index < 0) return
  session.selected = marker
  selectChord(session,page,index)
  const buttons = el('symbols')
  const active = buttons.children[index]
  const delta = active.getBoundingClientRect().top-buttons.getBoundingClientRect().top
  if (delta < 0 || delta+active.offsetHeight > buttons.clientHeight)
    buttons.scrollTop += delta - buttons.clientHeight/2
  el('tracking').textContent = 'Ölçü '+marker.measure+' · '+marker.symbol
}

function follow(session,marker,frame) {
  if (session !== current || !session.playing) return
  session.marker = marker
  session.frame = frame
  measureLabel(frame?.measure ?? marker?.measure)
  // A sustained chord on an earlier page must never pull the music back.
  const page = frame ? frame.page : marker?.page
  if (page && page !== session.index+1) {
    if (session.paint?.page !== page && session.failedPage !== page) {
      clearPointers(session)
      show(session,page-1)
    }
    return
  }
  cancelPaint(session)
  paintPlaying(session)
}

function cancelPaint(session) {
  session.paint?.controller.abort()
  session.paint = null
}

async function show(session, index) {
  const page = session.pages[index]
  if (!page || session.abort.signal.aborted) return
  cancelPaint(session)
  const controller = new AbortController()
  const {signal} = controller
  session.paint = {page:page.number,controller}
  el('next').disabled = el('prev').disabled = true
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label','PDF, sayfa '+page.number)
  canvas.setAttribute('role','img')
  try { await render(session.pdf,page.number,canvas,signal) }
  catch (err) {
    if (signal.aborted) return
    session.paint = null
    if (!session.playing) return failure(err)
    session.failedPage = page.number
    el('message').textContent = 'Sayfa '+page.number+' gösterilemedi. Notalar çalmaya devam ediyor.'
    return
  }
  if (signal.aborted) return
  session.paint = null
  session.failedPage = null
  session.index = index
  el('canvasSlot').replaceChildren(canvas)
  el('kind').textContent = kinds[page.kind]
  el('number').textContent = page.number+' / '+session.pages.length
  el('prev').disabled = !!session.playing || !index
  el('next').disabled = !!session.playing || index === session.pages.length-1
  el('count').textContent = page.chords.length+' aday'
  el('symbols').replaceChildren()
  el('marker').hidden = true
  el('hits').replaceChildren()
  el('stage').scrollLeft = 0
  el('hint').textContent = page.kind === 'scan' ? 'Bu sayfa için OMR gerekir.' :
    'Okunabilir bir akor satırı bulunamadı.'
  page.chords.forEach((chord,i)=>{
    const button = document.createElement('button')
    const label = document.createElement('strong')
    label.textContent = chord.source
    button.append(label)
    if (chord.review) button.append(' ?')
    button.setAttribute('aria-label', (i+1)+'. '+chord.source+(chord.review ? ', kontrol gerekli' : ''))
    button.onclick = () => selectChord(session,page,i,true)
    const hit = document.createElement('button')
    hit.tabIndex = -1
    hit.setAttribute('aria-label',chord.source)
    hit.onclick = button.onclick
    position(hit,chord.box,page)
    el('hits').append(hit)
    el('symbols').append(button)
  })
  if (session.playing) paintPlaying(session)
  else if (page.chords.length) el('hint').textContent = 'Akoru ayrıca duymak için adına dokunun.'
}

function present(session,result) {
  const {state,unread=[],notices=[],notes,bars,xml} = result
  const [label,description] = states[state] || states.error
  el('engine').textContent = label
  el('engine').dataset.state = state
  session.preview = result.score
  session.tracking = result.score?.markers.some(m=>!m.clear) ? 'Akor takibi hazır' : ''
  el('tracking').textContent = session.tracking
  el('symbols').closest('section').hidden = session.pages.every(p=>!p.chords.length)
  el('symbols').closest('.grid').classList.toggle('solo',session.pages.every(p=>!p.chords.length))
  session.xml = xml
  session.engine = {state,notes,bars,unread,notices}
  // Copyist can count one onset for several printed notes. Keep the raw
  // engine count in the diagnostic report and count written notes in the UI.
  const written = result.score?.measures.reduce((sum,m)=>sum+m.notes.length,0)
  el('summary').textContent = state === 'ready'
    ? bars+' ölçü ve '+written+' nota okundu. '+(session.tracking
      ? 'Notalar çalarken akorlar vurgulanır.' : 'Yalnızca notalar çalınır.')
    : description
  el('problems').hidden = !(unread.length || notices.length)
  const warnings = unread.map(u=>'Ölçü '+u.bar+' · '+u.staff+' · '+u.why).concat(notices)
  for (const warning of warnings.slice(0,50)) {
    const li = document.createElement('li')
    li.textContent = warning
    el('problems').append(li)
  }
  el('play').disabled = !session.preview
  el('xml').disabled = !xml
  el('report').disabled = false
  el('work').hidden = false
  el('message').textContent = ''
  el('reader').dataset.status = 'done'
}

async function read(file) {
  reset()
  const session = {abort:new AbortController()}
  current = session
  const {signal} = session.abort
  const started = performance.now()
  el('reader').dataset.status = 'busy'
  el('message').textContent = 'PDF açılıyor…'
  const timeout = setTimeout(()=>{
    if (!signal.aborted) failure(new Error('Dosya çok büyük. Daha az sayfa ile deneyin.'))
  },60000)
  try {
    if (file && file.size > maxSize) throw new Error('En fazla 12 MB boyutunda PDF seçin.')
    const bytes = file ? new Uint8Array(await file.arrayBuffer()) : examplePdf()
    signal.throwIfAborted()
    const info = await openPdf(bytes,signal,(n,total)=>{
      if (!signal.aborted) el('message').textContent = 'Sayfa inceleniyor · '+n+' / '+total
    })
    signal.throwIfAborted()
    Object.assign(session,info)
    el('document').textContent = file?.name ?? 'Örnek çalışma · Üç ölçü'
    await show(session,0)
    signal.throwIfAborted()
    const route = chooseRoute(session.pages)
    el('message').textContent = 'Nota ve ölçüler okunuyor…'
    const result = route === 'copyist' ? await convert(bytes,signal) : {state:route}
    signal.throwIfAborted()
    session.ms = Math.round(performance.now()-started)
    present(session,inspectScore(result,session.pages))
  } catch (e) { if (!signal.aborted) failure(e) }
  finally { clearTimeout(timeout) }
}

function download(text, name, type) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text],{type}))
  link.download = name
  link.click()
  setTimeout(()=> URL.revokeObjectURL(link.href),1000)
}

el('open').onclick = () => el('file').click()
el('file').onchange = event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (file) read(file)
}
el('demo').onclick = () => read()
el('prev').onclick = () => show(current,current.index-1)
el('next').onclick = () => show(current,current.index+1)
el('xml').onclick = () => download(current.xml,'nota.musicxml','application/vnd.recordare.musicxml+xml')
el('report').onclick = () => {
  const {pages,engine,ms} = current
  download(JSON.stringify({schema:1,ms,pages,engine},null,2),'inceleme.json','application/json')
}
function audioError(session) {
  if (current === session) el('message').textContent = 'Bu cihazda ses önizlemesi başlatılamadı.'
}

function finishScore(session) {
  if (current !== session) return
  session.playing = false
  cancelPaint(session)
  session.marker = session.frame = null
  session.failedPage = null
  clearPointers(session)
  measureLabel()
  el('play').textContent = 'Notaları dinle'
  el('next').disabled = session.index === session.pages.length-1
  el('prev').disabled = !session.index
  el('tracking').textContent = session.tracking
}
el('play').onclick = () => {
  const session = current
  if (session.playing) return stopAll()
  stop('audition')
  cancelPaint(session)
  session.playing = true
  clearPointers(session)
  el('next').disabled = el('prev').disabled = true
  el('play').textContent = 'Durdur'
  el('message').textContent = ''
  playScore(session.preview,(marker,frame)=>follow(session,marker,frame),()=>finishScore(session))
    .catch(()=>{ finishScore(session); audioError(session) })
}
read()
