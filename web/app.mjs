import {openPdf, maxSize, render} from './pdf-reader.mjs'
import {chooseRoute, convert} from './engine.mjs'
import {triad, scorePreview, listen, stop} from './triad.mjs'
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
  stop()
  current?.abort.abort()
  current = null
  el('work').hidden = true
  el('marker').hidden = true
  for (const id of ['canvasSlot','symbols','problems','engine','hint','summary']) el(id).replaceChildren()
  for (const id of ['play','audition','xml','report']) el(id).disabled = true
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

function selectChord(session, page, index) {
  stop()
  const chord = page.chords[index]
  const {box, source, symbol, review} = chord
  const marker = el('marker')
  marker.hidden = false
  Object.assign(marker.style, {
    left:100*box.x/page.width+'%',top:100*box.y/page.height+'%',
    width:100*box.w/page.width+'%',height:100*box.h/page.height+'%',
  })
  const stage = el('stage')
  stage.scrollLeft = marker.offsetLeft - stage.clientWidth/2
  Array.from(el('symbols').children).forEach((node,i)=>node.setAttribute('aria-pressed',String(i===index)))
  session.triad = review ? null : triad(symbol)
  el('audition').disabled = !session.triad
  el('hint').textContent = review
    ? '“'+source+'” belirsiz. Akor adını sayfadan doğrulayın.'
    : (symbol+' seçildi. '+(session.triad ? 'Yalnızca bu akoru dinleyebilirsiniz.' : 'Bu akor türü için ses önizlemesi yok.'))
}

async function show(session, index) {
  const page = session.pages[index]
  const signal = session.abort.signal
  if (!page || signal.aborted) return
  stop()
  el('next').disabled = el('prev').disabled = true
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label','PDF, sayfa '+page.number)
  canvas.setAttribute('role','img')
  try { await render(session.pdf,page.number,canvas,signal) }
  catch (err) { if (!signal.aborted) failure(err); return }
  if (signal.aborted) return
  session.index = index
  el('canvasSlot').replaceChildren(canvas)
  el('kind').textContent = kinds[page.kind]
  el('number').textContent = page.number+' / '+session.pages.length
  el('prev').disabled = !index
  el('next').disabled = index === session.pages.length-1
  el('count').textContent = page.chords.length+' aday'
  el('symbols').replaceChildren()
  el('marker').hidden = true
  el('audition').disabled = true
  session.triad = null
  el('hint').textContent = page.kind === 'scan' ? 'Bu sayfa için OMR gerekir.' :
    'Okunabilir bir akor satırı bulunamadı.'
  page.chords.forEach((chord,i)=>{
    const button = document.createElement('button')
    const label = document.createElement('strong')
    label.textContent = chord.source
    button.append(label)
    if (chord.review) button.append(' ?')
    button.setAttribute('aria-label', (i+1)+'. '+chord.source+(chord.review ? ', kontrol gerekli' : ''))
    button.onclick = () => selectChord(session,page,i)
    el('symbols').append(button)
  })
  if (page.chords.length) selectChord(session,page,0)
}

function present(session,result) {
  const {state,unread=[],notices=[],notes,bars,xml} = result
  const [label,description] = states[state] || states.error
  el('engine').textContent = label
  el('engine').dataset.state = state
  session.preview = xml ? scorePreview(xml) : null
  session.xml = xml
  session.engine = {state,notes,bars,unread,notices}
  el('summary').textContent = state === 'ready'
    ? bars+' ölçü ve '+notes+' nota okundu. '+(session.preview
      ? 'Tek sesli önizleme hazır. Akorlar ayrı dinlenir.' : 'Bu yapı kısa, tek sesli önizlemeye uygun değil.')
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
    present(session,result)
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
function audioError() {
  stop()
  el('message').textContent = 'Bu cihazda ses önizlemesi başlatılamadı.'
}
el('audition').onclick = () => {
  if (current.triad) listen(current.triad.map(pitch=>({pitch,start:0,duration:1.4}))).catch(audioError)
}
el('play').onclick = () => {
  if (current.playing) return stop()
  const session = current
  session.playing = true
  el('play').textContent = 'Durdur'
  listen(session.preview,()=>{
    session.playing = false
    el('play').textContent = 'Notaları dinle'
  }).catch(audioError)
}
read()
