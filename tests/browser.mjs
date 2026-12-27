import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {examplePdf} from '../web/sample.mjs'

const {chromium} = createRequire(import.meta.url)('playwright')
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
    page.on('pageerror',err=>console.error(err.message))
    await page.addInitScript(()=>{
      document.addEventListener('securitypolicyviolation', e=>console.error('CSP',e.violatedDirective,e.blockedURI))
    })
    page.on('pageerror',err => failures.push(err.message))
    page.on('request',req => {
      const target = new URL(req.url())
      if (target.protocol.startsWith('http') && target.origin !== new URL(url).origin)
        failures.push(target.origin)
    })
    await page.goto(url)
    await page.getByRole('button',{name:'Örneği aç'}).click()
    const input = page.locator('#file')
    await page.locator('#reader[data-status="done"]').waitFor({timeout:35000})
    const labels = () => page.locator('#symbols button strong').allTextContents()
    assert.deepEqual(await labels(),['Am','E','Dm'])
    await page.locator('#symbols button').nth(1).click()
    assert.equal(await page.locator('#symbols button[aria-pressed="true"] strong').textContent(),'E')
    await page.locator('#marker').waitFor()
    assert.equal(await page.getByRole('button',{name:'Akoru dinle'}).isEnabled(),true)
    await page.getByRole('button',{name:'Akoru dinle'}).click()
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
      await page.locator('#play').click()
      assert.equal(await page.locator('#play').textContent(),'Durdur')
      await page.locator('#play').click()
      assert.equal(await page.locator('#play').textContent(),'Notaları dinle')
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
    if (process.env.SCREEN_DIR) await page.screenshot({path:process.env.SCREEN_DIR+'/reader-'+width+'.png',fullPage:true})
    await input.setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer:Buffer.from(examplePdf({scan:true}))})
    await page.locator('#engine[data-state="omr"]').waitFor({timeout:5000})
    assert.deepEqual(await labels(),[])
    assert.equal(await page.locator('#xml').isEnabled(),false)
    await input.setInputFiles({name:'empty.pdf',mimeType:'application/pdf',buffer:Buffer.from('invalid')})
    await page.locator('#reader[data-status="error"]').waitFor({timeout:5000})
    assert.ok(await page.locator('#report').isDisabled())
    assert.equal(await page.locator('#marker').isVisible(),false)
    assert.deepEqual(failures,[])
    console.log('Browser passed at',width,'px, engine',state)
    await page.close()
  }
} finally {
  await browser?.close()
  server.kill()
}
