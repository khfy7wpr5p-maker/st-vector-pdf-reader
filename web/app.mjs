import {openPdf, maxSize, render} from './pdf-reader.mjs'
import {chooseRoute, convert, reviewMessage} from './engine.mjs'
import {chordNotes} from './triad.mjs'
import {inspectScore} from './score.mjs'
import {audition,playScore,pauseScore,stopAll} from './audio.mjs'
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
  review:['Kontrol gerekli'],
  omr:['OMR gerekli','Bu PDF taranmış. Sayfaları görüntüleyebilirsiniz. Notaları dinlemek ve MusicXML indirmek için optik nota tanıma (OMR) gerekir.'],
  text:['Yalnızca metin','Metinden akor okunabilir. Nota süresi ve ölçü konumu belirlenemez.'],
  timeout:['Süre doldu','Okuma süresi 30 saniyeyi geçti. Daha kısa bir PDF deneyin.'],
}
let current

function reset() {
  stopAll()
  if (current) cancelPaint(current)
  current?.abort.abort()
  current = null
  resetTransport()
  el('tracking').textContent = ''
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
  el('message').textContent = error?.name === 'PasswordException'
    ? 'Parola korumalı PDF açılamıyor.'
    : error?.message?.includes('sayfa') || error?.message?.includes('MB')
      ? error.message : 'PDF açılamadı. Dosyayı kontrol edip tekrar deneyin.'
}

// An event handler must not reset a newer document when its own work fails late.
function runForSession(session, task) {
  task.catch(error=>{
    if (current===session && !session.abort.signal.aborted) failure(error)
  })
}

function position(node,box,page) {
  Object.assign(node.style, {
    left:100*box.x/page.width+'%',top:100*box.y/page.height+'%',
    width:100*box.w/page.width+'%',height:100*box.h/page.height+'%',
  })
}

function highlightChord(page,index,playing) {
  const marker = el('marker')
  marker.hidden = false
  position(marker,page.chords[index].box,page)
  const stage = el('stage')
  stage.scrollLeft = marker.offsetLeft - stage.clientWidth/2
  Array.from(el('symbols').children).forEach((node,i)=>{
    node.setAttribute('aria-pressed',String(i===index))
    if (i===index && playing) node.setAttribute('aria-current','true')
    else node.removeAttribute('aria-current')
  })
}

function previewHint(session) {
  return session.preview ? 'Çalarken bir akora dokunursanız notalar duraklar.' :
    'Akoru dinlemek için adına dokunun.'
}

function previewNotes(chord) {
  return chord.review || chord.symbol==='N.C.' ? null : chordNotes(chord.symbol)
}

function selectChord(session,page,index) {
  if (session !== current || page !== session.pages[session.index]) return
  if (session.paint && !session.playing) return
  const chord = page.chords[index]
  const pitches = previewNotes(chord)
  if (!pitches) {
    if (!session.playing) {
      stopAll()
      clearChord(session)
      if (session.pausedAt!=null) el('resume').disabled = false
    }
    el('hint').textContent = chord.symbol==='N.C.' ? 'N.C. bu bölümde akor olmadığını belirtir.' :
      chord.review ? '“'+chord.source+'” belirsiz. Akor adını sayfadan doğrulayın.' :
      'Bu simge için akor önizlemesi yok.'
    return
  }
  if (session.playing) {
    const time = pauseScore()
    if (time==null) finishScore(session)
    else {
      cancelPaint(session)
      session.playing = false
      session.pausedAt = time
    }
  }
  const paused = session.pausedAt!=null
  el('play').classList.toggle('primary',!paused)
  el('resume').hidden = !paused
  el('resume').disabled = true
  el('message').textContent = ''
  el('hint').textContent = paused ? 'Başka bir akor da seçebilirsiniz.' : previewHint(session)
  highlightChord(page,index,false)
  el('tracking').textContent = chord.source+' çalıyor.'+(paused ? ' Notalar duraklatıldı.' : '')
  audition(pitches,()=>{
    if (current !== session) return
    el('tracking').textContent = chord.source+' dinlendi.'+(paused ? ' Kaldığınız yerden devam edebilirsiniz.' : '')
    if (paused) el('resume').disabled = false
  }).catch(()=>audioError(session))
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
  highlightChord(page,index,true)
  const buttons = el('symbols')
  el('tracking').textContent = 'Ölçü '+marker.measure+' · '+marker.symbol
  if (buttons.contains(document.activeElement)) return
  const active = buttons.children[index]
  const delta = active.getBoundingClientRect().top-buttons.getBoundingClientRect().top
  if (delta < 0 || delta+active.offsetHeight > buttons.clientHeight)
    buttons.scrollTop += delta - buttons.clientHeight/2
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
      runForSession(session,show(session,page-1))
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
  if (!session.playing) {
    stopAll()
    clearChord(session)
    el('tracking').textContent = session.tracking ?? ''
  }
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
  // Restore focus only if the page change is removing the focused button.
  const controls = el('symbols').children
  const focused = Array.from(controls).indexOf(document.activeElement)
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
    const action = previewNotes(chord) ? ', dinle' : chord.review ? ', kontrol gerekli' : ', ses yok'
    button.setAttribute('aria-label', (i+1)+'. '+chord.source+action)
    button.setAttribute('aria-pressed','false')
    button.onclick = () => selectChord(session,page,i)
    const hit = document.createElement('button')
    hit.tabIndex = -1
    hit.setAttribute('aria-label',chord.source)
    hit.onclick = button.onclick
    position(hit,chord.box,page)
    el('hits').append(hit)
    el('symbols').append(button)
  })
  if (focused>=0) {
    const replacement = controls[Math.min(focused,controls.length-1)] ?? el('play')
    replacement.focus({preventScroll:true})
  }
  if (session.playing) paintPlaying(session)
  if (page.chords.length) el('hint').textContent = previewHint(session)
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
  if (session.pages[session.index].chords.length) el('hint').textContent = previewHint(session)
  session.xml = xml
  session.engine = {state,notes,bars,unread,notices}
  // Copyist can count one onset for several printed notes. Keep the raw
  // engine count in the diagnostic report and count written notes in the UI.
  const written = result.score?.measures.reduce((sum,m)=>sum+m.notes.length,0)
  el('summary').textContent = state === 'ready'
    ? bars+' ölçü ve '+written+' nota okundu. '+(session.tracking
      ? 'Notalar çalarken akorlar vurgulanır.' : 'Yalnızca notalar çalınır.')
    : description
  if (state==='review') el('summary').textContent = reviewMessage(result,session.pages)
  if (state==='ready' && result.cues) {
    el('summary').textContent += ' '+result.cues+' küçük nota kılavuz olarak yorumlandı. Bu notalar gösterilir ancak çalınmaz.'
    session.engine.cues = result.cues
  }
  if (state==='ready' && result.estimatedPickup) {
    el('summary').textContent += ' Başlangıç susu bir dörtlük olarak tahmin edildi. Süreyi kontrol edin.'
    session.engine.estimatedPickup = true
  }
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

function read(file) {
  reset()
  const session = {abort:new AbortController()}
  current = session
  runForSession(session,readDocument(session,file))
}

async function readDocument(session,file) {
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
    el('document').textContent = file ? file.name.trim() || 'PDF belgesi' : 'Örnek çalışma · Üç ölçü'
    await show(session,0)
    signal.throwIfAborted()
    const route = chooseRoute(session.pages)
    el('message').textContent = 'Nota ve ölçüler okunuyor…'
    const result = route === 'copyist' ? await convert(bytes,signal) : {state:route}
    signal.throwIfAborted()
    session.ms = Math.round(performance.now()-started)
    present(session,inspectScore(result,session.pages))
  } finally { clearTimeout(timeout) }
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
el('prev').onclick = () => runForSession(current,show(current,current.index-1))
el('next').onclick = () => runForSession(current,show(current,current.index+1))
el('xml').onclick = () => download(current.xml,'nota.musicxml','application/vnd.recordare.musicxml+xml')
el('report').onclick = () => {
  const {pages,engine,ms} = current
  download(JSON.stringify({schema:1,ms,pages,engine},null,2),'inceleme.json','application/json')
}
function audioError(session) {
  if (current !== session) return
  stopAll()
  finishScore(session)
  el('message').textContent = 'Bu cihazda ses önizlemesi başlatılamadı.'
}

function resetTransport() {
  el('play').textContent = 'Notaları dinle'
  el('play').classList.add('primary')
  el('resume').hidden = el('resume').disabled = true
}

function finishScore(session) {
  if (current !== session) return
  session.playing = false
  session.pausedAt = null
  cancelPaint(session)
  session.marker = session.frame = null
  if (session.failedPage) el('message').textContent = ''
  session.failedPage = null
  clearPointers(session)
  measureLabel()
  resetTransport()
  el('play').disabled = !session.preview
  el('next').disabled = session.index === session.pages.length-1
  el('prev').disabled = !session.index
  el('tracking').textContent = session.tracking
  if (session.pages[session.index].chords.length) el('hint').textContent = previewHint(session)
}

function startScore(session,from) {
  cancelPaint(session)
  // A manual resume permits one fresh attempt at a failed page.
  session.failedPage = null
  session.playing = true
  session.pausedAt = null
  clearPointers(session)
  el('resume').hidden = el('resume').disabled = true
  el('next').disabled = el('prev').disabled = true
  el('play').classList.add('primary')
  el('play').textContent = 'Durdur'
  el('message').textContent = ''
  if (session.pages[session.index].chords.length) el('hint').textContent = previewHint(session)
  playScore(session.preview,(marker,frame)=>follow(session,marker,frame),()=>finishScore(session),from)
    .catch(()=>audioError(session))
}

el('play').onclick = () => {
  const session = current
  if (session.playing || session.pausedAt!=null) {
    stopAll()
    finishScore(session)
    if (session.index!==0) runForSession(session,show(session,0))
    return
  }
  startScore(session,0)
}
el('resume').onclick = () => {
  const session = current
  if (session?.pausedAt==null || el('resume').disabled) return
  const keyboard = document.activeElement===el('resume')
  startScore(session,session.pausedAt)
  if (keyboard) el('play').focus({preventScroll:true})
}
read()
