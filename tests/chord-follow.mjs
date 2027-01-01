import assert from 'node:assert/strict'
import {studyPdf} from './score-pdf.mjs'

export async function checkChanges(page,loadPdf) {
  const play=page.locator('#play')
  const current=page.locator('#symbols button[aria-current="true"]')
  const before=await page.evaluate(()=>window.tones.length)
  await loadPdf(studyPdf({changes:true,symbols:['Am','Dm','E']}),'ready')
  assert.deepEqual(await page.locator('#symbols strong').allTextContents(),['Am','Am','Dm','N.C.','E'])
  const waitAt=index=>page.waitForFunction(i=>
    document.querySelectorAll('#symbols button')[i].getAttribute('aria-current')==='true',index,{timeout:4000})
  await play.click()
  await waitAt(0)
  const first=await page.locator('#marker').boundingBox()
  const nc=page.locator('#symbols button').nth(3)
  await nc.press('Enter')
  assert.ok(await page.locator('#resume').isHidden())
  assert.equal(await current.textContent(),'Am')
  assert.equal(await page.evaluate(()=>window.tones.length),before+1)
  await waitAt(1)
  const second=await page.locator('#marker').boundingBox()
  assert.ok(second.x>first.x+first.width)
  assert.equal(await current.textContent(),'Am')
  await waitAt(2)
  assert.equal(await current.textContent(),'Dm')
  assert.equal(await page.locator('.note-head').count(),0)
  assert.equal(await page.evaluate(()=>window.tones.length),before+2)
  await page.waitForFunction(()=>document.querySelector('.note-head'),null,{timeout:4000})
  assert.equal(await current.count(),0,'N.C. ends the previous visual chord')
  assert.ok(await page.locator('#marker').isHidden())
  assert.equal(await page.locator('#tracking').textContent(),'')
  await waitAt(4)
  assert.equal(await current.textContent(),'E')
  const starts=await page.evaluate(n=>window.tones.slice(n).map(t=>t[1]),before)
  assert.deepEqual(starts.map(t=>Math.round((t-starts[0])*100)),[0,200,600,800])
  await play.click()
  assert.equal(await current.count(),0)
  assert.ok(await page.locator('#marker').isHidden())
}

// Keep the real PDF geometry constant while changing one MusicXML claim.
export async function checkEvidence(page) {
  const results=await page.evaluate(async()=>{
    const {examplePdf}=await import('./sample.mjs')
    const {openPdf}=await import('./pdf-reader.mjs')
    const {convert}=await import('./engine.mjs')
    const {inspectScore}=await import('./score.mjs')
    const controller=new AbortController()
    try {
      const bytes=examplePdf()
      const {pages}=await openPdf(bytes,controller.signal,()=>{})
      const reading=await convert(bytes,controller.signal)
      const decorate=offset=>reading.xml.replace('</harmony>','<offset>'+offset+'</offset></harmony>')
      const inspect=(xml,layout=reading.layout)=>{
        const r=inspectScore({...reading,xml,layout},pages)
        return [r.state,!!r.xml,r.score?.events.length??0,pages[0].chords.map(c=>c.quarter??null)]
      }
      const truncated=reading.xml.replace(/<measure number="2">[\s\S]*?<\/measure>/,'')
      return [
        inspect(decorate('1.5')),
        inspect(decorate('4')),
        inspect(decorate('-1')),
        inspect(decorate('oops')),
        inspect(reading.xml.replace(/<harmony[^>]*>.*?<\/harmony>/,'')),
        inspect(reading.xml.replace('minor</kind>','unknown</kind>')),
        inspect(decorate('0</offset><offset>99')),
        inspect(reading.xml.replace('</harmony>','<staff>1</staff><staff>2</staff></harmony>')),
        inspect(reading.xml.replace('</root>','<root-step>G</root-step></root>')),
        inspect(reading.xml.replace('score-part id="P1"','score-part id="P2"')),
        inspect(reading.xml,null),
        inspect(reading.xml.replace('<duration>4</duration>','<duration>0</duration>')),
        inspect(truncated),
        inspectScore({...reading,xml:truncated.replace(/<harmony[^>]*>.*?<\/harmony>/g,'')},
          pages.map(p=>({...p,chords:[]}))).state,
        inspect(decorate('+.5')),
        inspect(decorate('1.')),
        inspect(decorate('-0')),
        inspect(decorate('1e0')),
        inspect(decorate('1.2.3')),
        inspect(decorate('0'.repeat(12000)+'x')),
      ]
    } finally {controller.abort()}
  })
  assert.deepEqual(results[0],['ready',true,3,[1.5,4,8]])
  for (const row of results.slice(1,9)) assert.deepEqual(row,['review',false,3,[null,4,8]])
  for (const row of results.slice(9,11)) assert.deepEqual(row,['review',false,3,[null,null,null]])
  for (const row of results.slice(11,13)) assert.deepEqual(row,['review',false,0,[null,null,null]])
  assert.equal(results[13],'review')
  for (const [i,offset] of [0.5,1,0].entries())
    assert.deepEqual(results[14+i],['ready',true,3,[offset,4,8]])
  for (const row of results.slice(17)) assert.deepEqual(row,['review',false,3,[null,4,8]])
}

export async function checkChordTurn(page,loadPdf) {
  const study=studyPdf({pages:2,omitPageTwoStart:true,symbols:['Am','E','Dm']})
  await loadPdf(study,'ready')
  const play=page.locator('#play')
  const active=page.locator('#symbols [aria-current=true]')
  await page.evaluate(()=>{window.holdPage=2})
  await play.click()
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='Dm',
    null,{timeout:12000})
  await page.waitForFunction(()=>window.releasePage,null,{timeout:6000})
  assert.equal(await active.count(),0)
  assert.ok(await page.locator('#marker').isHidden())
  await page.locator('#symbols button').last().focus()
  await page.evaluate(()=>{window.holdPage=null;window.releasePage()})
  await page.waitForFunction(()=>document.querySelector('#number').textContent==='2 / 2')
  assert.equal(await page.locator('#symbols button:focus').count(),1)
  assert.equal(await page.locator('#measure').textContent(),'Ölçü 4')
  assert.equal(await page.locator('.note-head').count(),1)
  assert.equal(await active.count(),0)
  assert.ok(await page.locator('#marker').isHidden())
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='E',
    null,{timeout:6000})
  assert.equal(await page.locator('#measure').textContent(),'Ölçü 5')
  assert.equal(await page.locator('#symbols button:focus strong').textContent(),'Dm')
  await play.click()
  assert.equal(await active.count(),0)
}
