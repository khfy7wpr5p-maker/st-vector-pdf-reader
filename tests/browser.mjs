import {checkEnsemble} from './ensemble-browser.mjs'
import {checkWorkerIntegrity} from './worker-integrity.mjs'
import {checkSession} from './session.mjs'
import {checkAudition,observeAudio,checkRest,checkPendingPage} from './audition.mjs'
import {checkChanges,checkEvidence,checkChordTurn} from './chord-follow.mjs'
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {checkHeads,checkFollowing,checkDoubledPitch,checkSoloRhythm,checkPrintedTies,holdCanvas} from './follow.mjs'
import {examplePdf} from '../web/sample.mjs'
import {studyPdf,faxPdf} from './score-pdf.mjs'

const {chromium} = createRequire(import.meta.url)('playwright')
const coverageDir=process.env.VPR_COVERAGE_DIR
const coverage=coverageDir && await import('./coverage.mjs')
const samples=[]
const server = spawn(process.execPath,['scripts/serve.mjs'],{
  env:{...process.env,PORT:'0'}, stdio:['ignore','pipe','inherit'],
})
let browser
try {
  const url = await Promise.race([
    once(server.stdout,'data').then(([b])=>b.toString().trim()),
    once(server,'exit').then(()=>{ throw new Error('Reader server stopped before startup') }),
  ])
  browser = await chromium.launch({executablePath:process.env.CHROME_BIN})
  for (const width of [1280,390]) {
    const page = await browser.newPage({viewport:{width,height:850}})
    const failures = []
    page.on('console',message=>{if (message.type()==='error') console.log('Browser:',message.text().slice(0,240))})
    page.on('console',msg=>{if(msg.text().startsWith('CSP ')) failures.push(msg.text())})
    await page.addInitScript(observeAudio)
    await page.addInitScript(()=>{
      document.addEventListener('securitypolicyviolation', e=>console.error('CSP',e.violatedDirective,e.blockedURI))
    })
    page.on('pageerror',err => failures.push(err.message))
    page.on('request',req => {
      const target = new URL(req.url())
      if (target.protocol.startsWith('http') && target.origin !== new URL(url).origin)
        failures.push(target.origin)
    })
    if (width===390) await holdCanvas(page)
    if (coverage) await page.coverage.startJSCoverage({resetOnNavigation:false})
    await page.goto(url)
    await page.getByRole('button',{name:'Örneği aç'}).click()
    const input = page.locator('#file')
    await page.locator('#reader[data-status="done"]').waitFor({timeout:35000})
    const labels = () => page.locator('#symbols button strong').allTextContents()
    assert.deepEqual(await labels(),['Am','E','Dm'])
    await page.locator('#symbols button').nth(1).click()
    assert.equal(await page.locator('#symbols button[aria-pressed="true"] strong').textContent(),'E')
    await page.locator('#marker').waitFor()
    const tones = () => page.evaluate(()=>window.tones)
    await page.waitForFunction(()=>window.tones.length === 3)
    assert.equal((await tones()).length,3)
    const [x,y] = await page.evaluate(()=>{
      const b = document.querySelector('#marker').getBoundingClientRect()
      const c = document.querySelector('canvas').getBoundingClientRect()
      return [(b.left-c.left)/c.width,(b.top-c.top)/c.height]
    })
    assert.ok(x > .44 && x < .52 && y > .15 && y < .32)
    const state = await page.locator('#engine').getAttribute('data-state')
    const installed = existsSync('dist/reader.wasm')
    assert.equal(state,installed?'ready':'missing')
    assert.equal(await page.locator('#xml').isEnabled(),installed)
    if (installed) {
      if (width===1280) await checkWorkerIntegrity(page)
      await page.locator('#play').click()
      assert.equal(await page.locator('#play').textContent(),'Durdur')
      const waitForChord = (name) => page.waitForFunction(
        expected=>document.querySelector('#symbols button[aria-current=true] strong')?.textContent===expected,
        name, {timeout:6200})
      await waitForChord('Am')
      await checkHeads(page,1,[[142.8,125]])
      assert.equal((await tones()).length,4) // one note, no automated chord
      await waitForChord('E')
      await checkHeads(page,2,[[298.8,140]])
      assert.equal((await tones()).length,5)
      if (process.env.SCREEN_DIR) await page.screenshot({path:process.env.SCREEN_DIR+'/reader-'+width+'.png',fullPage:true})
      await waitForChord('Dm')
      await checkHeads(page,3,[[454.8,110]])
      const played = await tones()
      assert.equal(played.length,6)
      assert.ok(Math.abs(played[4][1]-played[3][1]-4)<0.05)
      assert.ok(Math.abs(played[5][1]-played[3][1]-8)<0.05)
      await page.locator('#play').click()
      assert.equal(await page.locator('#play').textContent(),'Notaları dinle')
      assert.equal(await page.locator('#noteOverlay > *').count(),0)
      assert.ok(await page.locator('#marker').isHidden())
      const download = page.waitForEvent('download')
      await page.locator('#xml').click()
      const transfer = await download
      assert.match(transfer.suggestedFilename(),/\.musicxml$/)
      await transfer.delete()
    }
    const report = page.waitForEvent('download')
    await page.locator('#report').click()
    const transfer = await report
    const {readFile} = await import('node:fs/promises')
    const json = JSON.parse(await readFile(await transfer.path(),'utf8'))
    assert.equal(json.pages[0].chords[0].beat,null)
    assert.equal(json.pages[0].chords.length,3)
    assert.ok(!('xml' in json.engine))
    await transfer.delete()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
    if (installed) {
      assert.deepEqual(json.pages[0].chords.map(c=>c.quarter),[0,4,8])
      assert.deepEqual(json.pages[0].chords.map(c=>[c.measure,c.quarterInMeasure,c.part,c.staff]),
        [[1,0,1,'1'],[2,0,1,'1'],[3,0,1,'1']])
      const loadPdf = async (bytes,state) => {
        await input.setInputFiles({name:'example.pdf',mimeType:'application/pdf',buffer:Buffer.from(bytes)})
        await page.locator('#engine[data-state="'+state+'"]').waitFor({timeout:6000})
      }
      await loadPdf(faxPdf(),'omr')
      assert.equal(await page.locator('#kind').textContent(),'Tarama')
      assert.match(await page.locator('#summary').textContent(),/optik nota tanıma/)
      assert.ok(await page.locator('#play').isDisabled())
      assert.ok(await page.locator('#xml').isDisabled())
      assert.deepEqual(await page.locator('#canvasSlot canvas').evaluate(c=>{
        const gray=x=>c.getContext('2d').getImageData(x,c.height/2,1,1).data[0]
        return [gray(4),gray(c.width/2)]
      }),[255,0])
      await loadPdf(faxPdf({mask:false}),'review')
      await loadPdf(faxPdf({height:7000,width:6000}),'review')
      await loadPdf(studyPdf({tab:'left'}),'review')
      assert.match(await page.locator('#summary').textContent(),/TAB/)
      assert.ok(await page.locator('#play').isDisabled())
      assert.ok(await page.locator('#xml').isDisabled())
      await loadPdf(studyPdf({solo:{kind:'finger'}}),'ready')
      assert.ok(await page.locator('#play').isEnabled())
      assert.ok(await page.locator('#xml').isEnabled())
      assert.doesNotMatch(await page.locator('#summary').textContent(),/TAB/)
      await loadPdf(examplePdf({symbols:['','','']}),'ready')
      assert.deepEqual(await labels(),[])
      assert.equal(await page.locator('#symbols').isVisible(),false)
      await page.locator('#play').click()
      await page.waitForFunction(()=>window.tones.length === 7)
      await page.locator('#play').click()
      await loadPdf(examplePdf({symbols:['Am','e','dm']}),'review')
      assert.ok(await page.locator('#xml').isDisabled())
      await page.locator('#symbols button').nth(1).click()
      assert.equal((await tones()).length,7)
      const gap = new TextDecoder().decode(examplePdf()).replace('290 90 Td (W)','290 90 Td (Z)')
      await loadPdf(new TextEncoder().encode(gap),'review')
      assert.ok(await page.locator('#play').isDisabled())
      assert.ok(await page.locator('#xml').isDisabled())
      assert.match(await page.locator('#problems').textContent(),/Ölçü 2/)
      await checkAudition(page,width,loadPdf)
      await checkChanges(page,loadPdf)
      if (width===390) await checkRest(page,loadPdf)
      if (width===1280) await checkEvidence(page)
      if (width===1280) await checkSession(page,loadPdf)
      await checkFollowing(page,width,loadPdf)
      await checkDoubledPitch(page,loadPdf)
      await checkSoloRhythm(page,loadPdf)
      await checkEnsemble(page,loadPdf)
      await checkPrintedTies(page,loadPdf)
      if (width===390) await checkChordTurn(page,loadPdf)
      if (width===390) await checkPendingPage(page,loadPdf)
      let resume
      const wait = new Promise(resolve=>{resume=resolve})
      const delay = page.waitForRequest('**/reader.wasm')
      await page.route('**/reader.wasm', async route=>{ await wait; await route.continue().catch(()=>{}) })
      await page.locator('#demo').click()
      await delay
      await loadPdf(examplePdf({scan:true}),'omr')
      resume()
      await page.unroute('**/reader.wasm')
    }
    await input.setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer:Buffer.from(examplePdf({scan:true}))})
    await page.locator('#engine[data-state="omr"]').waitFor({timeout:5000})
    assert.deepEqual(await labels(),[])
    assert.equal(await page.locator('#xml').isEnabled(),false)
    await input.setInputFiles({name:'empty.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid')})
    await page.locator('#reader[data-status="error"]').waitFor({timeout:5000})
    assert.ok(await page.locator('#report').isDisabled())
    assert.equal(await page.locator('#marker').isVisible(),false)
    assert.deepEqual(failures,[])
    if (coverage) samples.push(await coverage.collectBrowser(page,url))
    console.log('Browser passed at',width,'px, engine',state)
    await page.close()
  }
  if (coverage) await coverage.writeReport(coverageDir,samples)
} finally {
  await browser?.close()
  server.kill()
}
