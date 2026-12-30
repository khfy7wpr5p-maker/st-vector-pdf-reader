import assert from 'node:assert/strict'
import {studyPdf} from './score-pdf.mjs'

// A real PDF.js render can finish after a later note, stop, or new document.
// Delay only delivery of the finished canvas, without modifying the audio clock.
export async function holdCanvas(page) {
  await page.route('**/real-reader.mjs',route=>route.fulfill({
    path:'dist/pdf-reader.mjs',contentType:'text/javascript',
  }))
  await page.route('**/pdf-reader.mjs',route=>route.fulfill({
    contentType:'text/javascript',
    body:`
      export * from './real-reader.mjs'
      import {render as paint} from './real-reader.mjs'
      export async function render(pdf,n,canvas,signal) {
        await paint(pdf,n,canvas,signal)
        if (window.failOnce===n) {
          window.failOnce=null
          throw new Error('Interrupted page render')
        }
        if (window.holdPage===n) {
          await new Promise(done=>{ window.releasePage=done })
          window.releasePage=null
        }
      }`,
  }))
}

export async function checkHeads(page,measure,centers) {
  await page.waitForFunction(([n,count])=>
    document.querySelector('#measure')?.textContent==='Ölçü '+n &&
    document.querySelectorAll('#noteOverlay .note-head').length===count,
    [measure,centers.length],{timeout:2400})
  const actual=await page.evaluate(()=>{
    const canvas=document.querySelector('canvas').getBoundingClientRect()
    return Array.from(document.querySelectorAll('#noteOverlay .note-head'),node=>{
      const b=node.getBoundingClientRect()
      return [(b.x+b.width/2-canvas.x)*600/canvas.width,(b.y+b.height/2-canvas.y)*230/canvas.height]
    }).sort((a,b)=>a[1]-b[1])
  })
  for(const [i,expected] of centers.entries())
    assert.ok(expected.every((v,j)=>Math.abs(v-actual[i][j])<1),JSON.stringify({expected,actual}))
}

export async function checkFollowing(page,width,loadPdf) {
  const delayed=width===390
  const turn=async n=>page.evaluate(n=>{window.holdPage=n},n)
  const release=()=>page.evaluate(()=>{window.holdPage=null;window.releasePage()})
  const play=page.locator('#play')
  const overlay=page.locator('#noteOverlay > *')
  const number=()=>page.locator('#number').textContent()
  const stacked=[[142.8,105],[142.8,125]]
  const before=await page.evaluate(()=>window.tones.length)
  const options=delayed ? {transform:'0 1 -1 0 230 0',box:'/MediaBox [0 0 230 600] /Rotate 90'}
    : {transform:'1 0 0 1 10 10',box:'/MediaBox [0 0 620 250] /CropBox [10 10 610 240]'}
  await loadPdf(studyPdf({pages:2,stack:true,...options}),'ready')
  assert.equal(await number(),'1 / 2')
  assert.match(await page.locator('#summary').textContent(),/6 ölçü ve 8 nota/)
  assert.equal(await page.locator('#symbols').isVisible(),false)
  if (delayed) await turn(2)
  await play.click()
  await checkHeads(page,1,stacked)
  assert.ok(await page.locator('#next').isDisabled())
  if (process.env.SCREEN_DIR) await page.screenshot({path:process.env.SCREEN_DIR+'/notes-'+width+'.png',fullPage:true})
  await page.waitForFunction(()=>document.querySelector('#number').textContent==='2 / 2' ||
    window.releasePage,null,{timeout:16500})
  if (delayed) {
    assert.equal(await number(),'1 / 2')
    assert.equal(await overlay.count(),0)
    await page.waitForFunction(n=>window.tones.length===n,before+7,{timeout:6000})
    await page.waitForFunction(()=>document.querySelector('#measure').textContent==='Ölçü 5')
    assert.equal(await overlay.count(),0)
    await release()
    await checkHeads(page,5,[[298.8,140]])
  } else await checkHeads(page,4,stacked)
  assert.equal(await number(),'2 / 2')
  const played=await page.evaluate(n=>window.tones.slice(n),before)
  assert.equal(played.length,delayed ? 7 : 6)
  assert.ok(Math.abs(played[4][1]-played[0][1]-12)<.05)
  assert.equal(played[4][1],played[5][1])
  await play.click()
  assert.equal(await overlay.count(),0)
  assert.ok(await page.locator('#measure').isHidden())
  await page.waitForFunction(()=>document.querySelector('#number').textContent==='1 / 2',null,{timeout:3000})
  if (delayed) {
    await page.locator('#next').click()
    await page.waitForFunction(()=>document.querySelector('#number').textContent==='2 / 2')
    await turn(1)
    await play.click()
    await page.waitForFunction(()=>window.releasePage,null,{timeout:3000})
    await page.evaluate(()=>{window.holdPage=null})
    await play.click()
    await page.waitForFunction(()=>document.querySelector('#number').textContent==='1 / 2',null,{timeout:3000})
    await release()
    await page.waitForFunction(()=>!window.releasePage)
    assert.equal(await number(),'1 / 2')
    assert.equal(await overlay.count(),0)
  }
  await play.click()
  await checkHeads(page,1,stacked)
  assert.equal(await number(),'1 / 2')
  await loadPdf(studyPdf(),'ready')
  assert.equal(await overlay.count(),0)
  assert.equal(await play.textContent(),'Notaları dinle')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

  // The two written noteheads must light up together and sound at their
  // altered pitches, without adding chord-symbol accompaniment.
  for (const [sign,expected] of [['S',[70,77]],['F',[68,75]]]) {
    await loadPdf(studyPdf({stack:true,signs:[[105,105,sign],[118,125,sign]]}),'ready')
    const from=await page.evaluate(()=>window.tones.length)
    await play.click()
    await checkHeads(page,1,stacked)
    const tones=await page.evaluate(n=>window.tones.slice(n),from)
    assert.equal(tones.length,2)
    assert.equal(tones[0][1],tones[1][1])
    const midi=tones.map(([hz])=>Math.round(69+12*Math.log2(hz/440)))
    assert.deepEqual(midi.sort((a,b)=>a-b),expected)
    await play.click()
  }
}

export async function checkDoubledPitch(page,loadPdf) {
  const play=page.locator('#play')
  for (const unison of [{flag:true},{incoming:true}]) {
    await loadPdf(studyPdf({unison}),'ready')
    assert.ok(await play.isEnabled())
  }
  await loadPdf(studyPdf({unison:{slur:true}}),'ready')
  const before=await page.evaluate(()=>window.tones.length)
  await play.click()
  await page.waitForFunction(()=>document.querySelector('#measure').textContent==='Ölçü 2',
    null,{timeout:6000})
  // Observe the two displaced heads together, then the following single head.
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('canvas').getBoundingClientRect()
    const heads=document.querySelectorAll('#noteOverlay .note-head')
    return heads.length===2 && (heads[0].getBoundingClientRect().x-canvas.x)*600/canvas.width>280
  },null,{timeout:2200})
  await checkHeads(page,2,[[298,125],[310,125]])
  await checkHeads(page,2,[[326,120]])
  const tones=await page.evaluate(i=>window.tones.slice(i).map(([hz,t],j)=>
    ({hz,start:t-window.tones[i][1],length:window.ends[i+j]-t})),before)
  const pair=tones.filter(t=>Math.abs(t.start-5)<.05)
  assert.equal(pair.length,2)
  assert.equal(pair[0].hz,pair[1].hz)
  assert.ok(pair.every(t=>Math.abs(t.length-.5)<.05))
  await play.click()
}

export async function checkPrintedTies(page,loadPdf) {
  const play=page.locator('#play')
  for (const ties of [{phrase:true},{kind:'voices',gap:'rest'},{kind:'voices',gap:'forward'}]) {
    await loadPdf(studyPdf({ties}),'ready')
    assert.ok(await play.isEnabled())
  }
  for (const {kind,solo} of [{kind:'ledger'},{kind:'voices'},{kind:'voices',solo:true}]) {
    const chord=kind==='ledger'
    await loadPdf(studyPdf({ties:{kind,solo}}),'ready')
    const before=await page.evaluate(()=>window.tones.length)
    await play.click()
    const heads=x=>[125,145,160,175,195].map(y=>[x,y])
    await checkHeads(page,1,chord ? heads(133.8) : [[118.8,105],[118.8,130]])
    await page.waitForFunction(()=>document.querySelector('#measure').textContent==='Ölçü 2',
      null,{timeout:6000})
    const second=solo ? [[281.8,130]] : [[281.8,105],[281.8,130]]
    await checkHeads(page,2,chord ? heads(288.8) : second)
    const tones=await page.evaluate(i=>window.tones.slice(i).map(([hz,t],j)=>
      ({hz,start:t-window.tones[i][1],length:window.ends[i+j]-t})),before)
    if (chord) {
      // Three written chords share five sustained sounds, even across the barline.
      assert.equal(tones.length,5)
      assert.ok(tones.every(t=>t.start===0 && Math.abs(t.length-6)<.05))
    } else {
      // The passing unison sounds separately while the bass continues into bar 2.
      assert.equal(tones.length,solo?5:6)
      const held=tones.find(t=>Math.abs(t.start-2)<.05 && Math.abs(t.length-4)<.05)
      assert.ok(held)
      assert.ok(tones.some(t=>t.hz===held.hz && Math.abs(t.start-3)<.05 && Math.abs(t.length-1)<.05))
    }
    await play.click()
  }
}

// Keep the estimate visible to the teacher and local to the open PDF.
export async function checkSoloRhythm(page,loadPdf) {
  const load=(kind,options={},state='ready')=>loadPdf(studyPdf({solo:{kind,...options}}),state)
  const summary=page.locator('#summary')
  await load('opening')
  assert.match(await summary.textContent(),/Başlangıç susu bir dörtlük olarak tahmin edildi/)
  assert.ok(await page.locator('#xml').isEnabled())
  await load('opening',{width:90})
  assert.doesNotMatch(await summary.textContent(),/tahmin edildi/)
  await load('split')
  assert.match(await summary.textContent(),/6 ölçü ve 15 nota/)
  assert.ok(await page.locator('#play').isEnabled())
  await load('extension')
  assert.match(await summary.textContent(),/3 ölçü ve 11 nota/)
  assert.ok(await page.locator('#xml').isEnabled())
  await load('extension',{noReturn:true},'review')
  assert.ok(await page.locator('#play').isDisabled())
  assert.ok(await page.locator('#xml').isDisabled())
}
