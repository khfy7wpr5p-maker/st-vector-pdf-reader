import assert from 'node:assert/strict'
import {studyPdf} from './score-pdf.mjs'

export async function checkEnsemble(page,loadPdf) {
  const pdf=kind=>studyPdf({ensemble:{kind}})
  const checks=await page.evaluate(async data=>{
    const {openPdf}=await import('./pdf-reader.mjs')
    const {convert}=await import('./engine.mjs')
    const {inspectScore}=await import('./score.mjs')
    const signal=new AbortController().signal
    const bytes=Uint8Array.from(data)
    const {pages,pdf}=await openPdf(bytes,signal,()=>{})
    try {
      const read=await convert(bytes,signal)
      const shift=(type,staff=1,size=8)=>
        '<direction><direction-type><octave-shift type="'+type+'" size="'+size+
        '"/></direction-type><staff>'+staff+'</staff></direction>'
      const inspect=(start='',stop='')=>{
        const xml=read.xml.replace('<note>',start+'<note>').replace('</note>','</note>'+stop)
        const result=inspectScore({...read,xml},pages)
        return [result.state,result.score?.events.map(e=>e.pitch)]
      }
      const stop=shift('stop')
      return [inspect(),inspect(shift('up'),stop),inspect(shift('down'),stop),
        inspect(shift('up')),inspect(shift('up'),shift('stop',2)),
        inspect(shift('up',1,15),stop),inspect('',stop),inspect('<transpose/>'),
        inspect(shift('up')+shift('down'),stop)]
    } finally {await pdf.destroy()}
  },Array.from(pdf('gap')))
  assert.equal(checks[0][0],'ready')
  for(const shift of checks.slice(1,3)) assert.deepEqual(shift,checks[0])
  for(const invalid of checks.slice(3)) assert.equal(invalid[0],'review')
  const summary=page.locator('#summary')
  await loadPdf(pdf('cue'),'ready')
  assert.match(await summary.textContent(),/2 küçük nota kılavuz/)
  assert.ok(await page.locator('#xml').isEnabled())
  await loadPdf(pdf('normalStems'),'ready')
  assert.doesNotMatch(await summary.textContent(),/kılavuz/)
}
