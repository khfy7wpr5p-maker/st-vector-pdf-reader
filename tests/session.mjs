import assert from 'node:assert/strict'
import {studyPdf} from './score-pdf.mjs'

export async function checkSession(page, loadPdf) {
  const input = page.locator('#file')
  assert.equal(await page.getByRole('button',{name:'PDF seç'}).count(),1)
  assert.equal(await input.evaluate(el=>el.labels[0]?.textContent),'PDF seç')
  await loadPdf(studyPdf({pages:2,stack:true}),'ready')
  assert.equal(await page.getByRole('heading',{name:'example.pdf'}).count(),1)

  // Reject after rendering, outside the PDF renderer's own error handler.
  await page.evaluate(()=>{
    const slot=document.getElementById('canvasSlot')
    slot.replaceChildren=()=>{
      delete slot.replaceChildren
      throw new Error('Canvas unavailable')
    }
  })
  await page.locator('#next').click()
  await page.locator('#reader[data-status="error"]').waitFor({timeout:5000})
  assert.ok(await page.locator('#play').isDisabled())
  assert.ok(await page.locator('#xml').isDisabled())
  assert.equal(await page.locator('#noteOverlay > *').count(),0)

  // A late failure from the previous file must not clear its replacement.
  await input.evaluate(el=>{
    const transfer=new DataTransfer()
    transfer.items.add(new File(['pending'],'old.pdf',{type:'application/pdf'}))
    el.files=transfer.files
    el.files[0].arrayBuffer=()=>new Promise((_,reject)=>{window.rejectOldFile=reject})
    el.dispatchEvent(new Event('change'))
  })
  await page.locator('#demo').click()
  await page.locator('#engine[data-state="ready"]').waitFor({timeout:6000})
  await page.evaluate(async()=>{
    window.rejectOldFile(new Error('Old file closed'))
    delete window.rejectOldFile
    await new Promise(requestAnimationFrame)
  })
  assert.equal(await page.locator('#reader').getAttribute('data-status'),'done')
  assert.ok(await page.getByRole('heading',{name:'Örnek çalışma · Üç ölçü'}).isVisible())
  assert.ok(await page.locator('#play').isEnabled())
  assert.ok(await page.locator('#xml').isEnabled())
}
