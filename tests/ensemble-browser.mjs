import assert from 'node:assert/strict'
import {studyPdf} from './score-pdf.mjs'

export async function checkEnsemble(page,loadPdf) {
  const pdf=kind=>studyPdf({ensemble:{kind,staff:kind==='ledger'?1:0}})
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
      const inspect=(start='',stop='',octave=4)=>{
        const xml=read.xml.replace('<note>',start+'<note>').replace('</note>','</note>'+stop)
          .replace('<octave>4</octave>','<octave>'+octave+'</octave>')
        const result=inspectScore({...read,xml},pages)
        return [result.state,result.score?.events.map(e=>e.pitch),
          result.score?.frames.map(f=>f.heads.map(h=>[h.x,h.y]))]
      }
      const stop=shift('stop')
      return [inspect(),inspect(shift('up'),stop,3),inspect(shift('down'),stop,5),
        inspect(shift('up'),stop),inspect(shift('down'),stop),
        inspect(shift('up')),inspect(shift('up'),shift('stop',2)),
        inspect(shift('up',1,15),stop),inspect('',stop),inspect('<transpose/>'),
        inspect(shift('up')+shift('down'),stop),
        inspect('<note><grace slash="yes"/><pitch><step>D</step><octave>4</octave></pitch></note>')]
    } finally {await pdf.destroy()}
  },Array.from(pdf('gap')))
  assert.equal(checks[0][0],'ready')
  assert.equal(checks[0][2][0].length,3)
  for(const [i,delta] of [[1,-12],[2,12]]) {
    assert.equal(checks[i][0],'ready')
    assert.deepEqual(checks[i][1],checks[0][1].with(0,checks[0][1][0]+delta))
    assert.deepEqual(checks[i][2],checks[0][2])
  }
  for(const shifted of checks.slice(3,5)) {
    assert.equal(shifted[0],'ready')
    assert.deepEqual(shifted[1],checks[0][1])
    assert.deepEqual(shifted[2][0],[])
  }
  for(const invalid of checks.slice(5)) assert.equal(invalid[0],'review')
  assert.equal(checks.at(-1)[1],undefined,'a grace note cannot silently disappear from playback')
  // A backup puts the second voice under the same octave line, even
  // though it appears after the stop direction in the MusicXML document.
  const voices=await page.evaluate(async()=>{
    const {inspectScore}=await import('./score.mjs')
    const shift=type=>'<direction><direction-type><octave-shift type="'+type+
      '"/></direction-type></direction>'
    const note=(step,octave,voice)=>'<note><pitch><step>'+step+'</step><octave>'+octave+
      '</octave></pitch><duration>1</duration><voice>'+voice+'</voice></note>'
    const xml='<score-partwise><part-list><score-part id="P"/></part-list><part id="P">'+
      '<measure number="1"><attributes><divisions>1</divisions></attributes>'+
      note('G',4,1)+shift('down')+note('C',5,1)+shift('stop')+note('D',4,1)+
      '<backup><duration>3</duration></backup>'+note('A',4,2)+note('E',5,2)+note('F',4,2)+
      '</measure></part></score-partwise>'
    const marks=['g4','c4','d4','a4','e4','f4'].map((pitch,i)=>({
      bar:'1',page:0,staff:'P',pitch,length:'4',at:[40+50*(i%3),[65,85,80,60,75,70][i]]
    }))
    const layout={pages:[[200,140]],marks,
      bars:[{bar:'1',page:0,system:0,frame:[20,35,180,75],staves:[['P',35,75]]}]}
    const {score}=inspectScore({state:'ready',xml,bars:1,notes:6,layout},[{number:1,width:200,height:140,chords:[]}])
    return [score.events.map(e=>e.pitch),score.frames.map(f=>f.heads.map(h=>h.spelling))]
  })
  assert.deepEqual(voices,[[67,69,72,76,62,65],[['g4','a4'],['c4','e4'],['d4','f4']]])
  for (const [kind,centers] of [
    ['ledger',[[217,255],[266,245],[318,285],[369,240]]],
    ['triplet',[[217,85],[239,85],[261,85],[292,90],[331,90],[375,90]]]
  ]) {
    const frames=await page.evaluate(async data=>{
      const {convert}=await import('./engine.mjs')
      const {inspectScore}=await import('./score.mjs')
      const read=await convert(Uint8Array.from(data),new AbortController().signal)
      const result=inspectScore(read,[{number:1,width:600,height:470,chords:[]}])
      return result.score.frames.filter(f=>f.measure===2).map(f=>f.heads.map(h=>[h.x,h.y]))
    },Array.from(pdf(kind)))
    assert.equal(frames.length,centers.length)
    for (const [i,[x,y]] of centers.entries()) {
      assert.equal(frames[i].length,3)
      assert.ok(frames[i].some(([a,b])=>a===x && b===y))
    }
  }
  const summary=page.locator('#summary')
  await loadPdf(pdf('cue'),'ready')
  assert.match(await summary.textContent(),/2 küçük nota kılavuz/)
  assert.ok(await page.locator('#xml').isEnabled())
  await loadPdf(pdf('upperCue'),'ready')
  assert.match(await summary.textContent(),/1 küçük nota kılavuz/)
  const sounding=await page.evaluate(async data=>{
    const {convert}=await import('./engine.mjs')
    const {inspectScore}=await import('./score.mjs')
    const read=await convert(Uint8Array.from(data),new AbortController().signal)
    const {score}=inspectScore(read,[{number:1,width:600,height:470,chords:[]}])
    return score.events.map(e=>e.pitch)
  },Array.from(pdf('upperCue')))
  assert.equal(sounding.length,10)
  assert.ok(sounding.includes(72) && !sounding.includes(77),'full note sounds, small F stays silent')
  const inspectExercise=bytes=>page.evaluate(async data=>{
    const {openPdf}=await import('./pdf-reader.mjs')
    const {convert}=await import('./engine.mjs')
    const {inspectScore}=await import('./score.mjs')
    const signal=new AbortController().signal
    const input=Uint8Array.from(data)
    const {pages,pdf}=await openPdf(input,signal,()=>{})
    try {
      const {score,state,cues}=inspectScore(await convert(input,signal),pages)
      return {state,cues,events:score?.events,starts:score?.measures.map(m=>m.start)}
    } finally {await pdf.destroy()}
  },Array.from(bytes))
  const inside=await inspectExercise(studyPdf({pages:2,ensemble:{missing:'inside',number:5}}))
  assert.equal(inside.state,'ready')
  assert.deepEqual(inside.starts,[0,4,8,12,16,20,24,28])
  assert.equal(inside.events.filter(e=>e.start===8).length,3)
  const tiedPartner=await inspectExercise(pdf('tiedPartner'))
  assert.equal(tiedPartner.state,'ready')
  const held=tiedPartner.events.find(e=>e.start===2 && e.duration===4)
  assert.ok(held)
  assert.ok(tiedPartner.events.some(e=>e.pitch===held.pitch && e.start===4 && e.duration===2))
  const pair=await inspectExercise(pdf('upperPair'))
  assert.equal(pair.cues,2)
  assert.equal(pair.events.length,12)
  const free=await inspectExercise(pdf('freePartner'))
  assert.equal(free.state,'review')
  assert.equal(free.events,undefined)
  const joined=await inspectExercise(pdf('bridgeDigits'))
  assert.equal(joined.state,'ready')
  const crossed=joined.events.find(e=>e.start===5.5 && e.duration===2.5)
  assert.ok(crossed)
  assert.ok(!joined.events.some(e=>e.start===6 && e.pitch===crossed.pitch))
  const separate=await inspectExercise(pdf('bridgeFree'))
  assert.equal(separate.state,'ready')
  assert.ok(separate.events.some(e=>e.start===6 && e.pitch===crossed.pitch))
  assert.equal((await inspectExercise(pdf('bridgePartial'))).state,'review')
  await loadPdf(pdf('normalStems'),'ready')
  assert.doesNotMatch(await summary.textContent(),/kılavuz/)

  // Compare the visible centers with the independent 600 × 470 PDF drawing.
  const play=page.locator('#play')
  for (const kind of ['shared','adjacent']) {
    await loadPdf(pdf(kind),'ready')
    await play.click()
    const expected=kind==='shared' ? [[217],[217,243],[266]] : [[217,231],[231,266],[318]]
    for (const xs of expected) {
      await page.waitForFunction(xs=>{
        if (document.querySelector('#measure').textContent!=='Ölçü 2') return false
        const canvas=document.querySelector('canvas').getBoundingClientRect()
        const top=[]
        for (const el of document.querySelectorAll('#noteOverlay .note-head')) {
          const box=el.getBoundingClientRect()
          const y=(box.y+box.height/2-canvas.y)*470/canvas.height
          if (y<140) top.push((box.x+box.width/2-canvas.x)*600/canvas.width)
        }
        top.sort((a,b)=>a-b)
        return top.length===xs.length && xs.every((x,i)=>Math.abs(x-top[i])<1)
      },xs,{timeout:9000})
    }
    await play.click()
  }
}
