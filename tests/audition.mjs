import assert from 'node:assert/strict'
import {examplePdf} from '../web/sample.mjs'
import {studyPdf} from './score-pdf.mjs'

// Observe the real oscillator lifetimes, including an explicit early stop.
// The application's audio clock, timers and PDF engine are unmodified.
export function observeAudio() {
  window.tones=[]
  window.ends=[]
  window.cuts=[]
  const start=OscillatorNode.prototype.start, stop=OscillatorNode.prototype.stop
  const indexes=new WeakMap()
  OscillatorNode.prototype.start=function(when) {
    indexes.set(this,window.tones.length)
    window.tones.push([this.frequency.value,when])
    window.clock=this.context
    return start.call(this,when)
  }
  OscillatorNode.prototype.stop=function(when) {
    const i=indexes.get(this)
    if (when===undefined) window.cuts[i]=this.context.currentTime
    else window.ends[i]=when
    return stop.apply(this,arguments)
  }
}

export async function checkAudition(page,width,loadPdf) {
  const play=page.locator('#play'), resume=page.locator('#resume')
  const current=page.locator('#symbols [aria-current]')
  const pressed=page.locator('#symbols [aria-pressed=true]')
  const tones=()=>page.evaluate(()=>window.tones.length)
  const before=await tones()
  const count=n=>page.waitForFunction(n=>window.tones.length===n,before+n,{timeout:3500})
  await loadPdf(examplePdf(),'ready')
  const list=page.locator('#symbols button')
  await list.nth(1).focus()
  assert.equal(await tones(),before)
  await play.click()
  await count(1)
  await page.waitForFunction(i=>window.clock.currentTime-window.tones[i][1]>.55,before)
  assert.equal(await current.textContent(),'Am')
  await page.locator('#hits button').nth(2).click()
  await count(4)
  const elapsed=await page.evaluate(i=>window.cuts[i]-window.tones[i][1],before)
  assert.ok(elapsed>.5 && elapsed<3,'the score must stop on a valid chord tap')
  assert.ok(await resume.isVisible() && await resume.isDisabled())
  assert.equal(await current.count(),0)
  assert.equal(await pressed.textContent(),'Dm')
  assert.match(await page.locator('#tracking').textContent(),/Dm/)
  assert.equal(await page.locator('.note-head').count(),1)
  await list.nth(1).focus()
  assert.equal(await tones(),before+4)
  await page.keyboard.press('Enter')
  await count(7)
  assert.ok(await page.evaluate(i=>[1,2,3].every(n=>window.cuts[i+n]<=window.tones[i+4][1]),before))
  assert.equal(await pressed.textContent(),'E')
  await page.waitForFunction(()=>!document.querySelector('#resume').disabled,null,{timeout:3000})
  assert.match(await page.locator('#symbols').ariaSnapshot(),/button "2\. E[^"]*" \[pressed\]/)
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'E')
  assert.equal(await page.getByRole('button',{name:'Devam',exact:true}).count(),1)
  assert.equal(await page.getByRole('button',{name:'Durdur',exact:true}).count(),1)
  assert.equal(await tones(),before+7)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if (process.env.SCREEN_DIR) await page.screenshot({path:process.env.SCREEN_DIR+'/paused-'+width+'.png',fullPage:true})
  await resume.focus()
  await page.keyboard.press('Space')
  await count(8)
  assert.ok(await resume.isHidden())
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='Am')
  const remaining=await page.evaluate(i=>window.ends[i]-window.tones[i][1],before+7)
  assert.ok(Math.abs(remaining+elapsed-4)<.06,'continued note must end at the original measure boundary')
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='E',null,{timeout:5200})
  assert.equal(await tones(),before+9)
  await list.nth(0).press('Space')
  await count(12)
  await play.click()
  assert.ok(await resume.isHidden())
  assert.equal(await pressed.count(),0)
  assert.ok(await page.evaluate(i=>[9,10,11].every(n=>window.cuts[i+n]!=null),before))
  await play.click()
  await count(13)
  await page.waitForFunction(()=>document.querySelector('#measure').textContent==='Ölçü 1')
  await list.nth(2).click()
  await count(16)
  await loadPdf(studyPdf({textOnly:true}),'text')
  assert.ok(await resume.isHidden() && await play.isDisabled() && await page.locator('#xml').isDisabled())
  assert.equal(await pressed.count(),0)
  await list.first().press('Enter')
  await count(19)
  assert.ok(await resume.isHidden())
  assert.ok(await page.evaluate(i=>[13,14,15].every(n=>window.cuts[i+n]!=null),before))
}

// A rest has no live oscillator to measure. Compare elapsed score time on
// both sides of the interruption with the original next note at six seconds.
export async function checkRest(page,loadPdf) {
  await loadPdf(studyPdf({changes:true,symbols:['Am','Dm','E']}),'ready')
  const before=await page.evaluate(()=>window.tones.length)
  await page.locator('#play').click()
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='Dm',
    null,{timeout:6500})
  const elapsed=await page.evaluate(i=>{
    const seconds=window.clock.currentTime-window.tones[i][1]
    document.querySelector('#symbols button').click()
    return seconds
  },before)
  assert.equal(await page.locator('.note-head').count(),0)
  await page.waitForFunction(()=>!document.querySelector('#resume').disabled,null,{timeout:3300})
  const resumeAt=await page.evaluate(()=>{
    const control=document.querySelector('#resume')
    control.click()
    control.click()
    return window.clock.currentTime
  })
  await page.waitForFunction(()=>document.querySelector('#symbols [aria-current]')?.textContent==='Dm')
  assert.equal(await page.locator('.note-head').count(),0)
  await page.waitForFunction(()=>document.querySelector('.note-head'),null,{timeout:3400})
  const starts=await page.evaluate(i=>window.tones.slice(i).map(t=>t[1]),before)
  assert.equal(starts.length,6) // 2 notes, 3 chord voices, 1 note after the rest
  assert.ok(Math.abs(elapsed+starts[5]-resumeAt-.04-6)<.09)
  assert.equal(await page.locator('#symbols [aria-current]').count(),0)
  await page.locator('#play').click()
}

export async function checkPendingPage(page,loadPdf) {
  await loadPdf(studyPdf({pages:2,symbols:['Am','E','Dm']}),'ready')
  const play=page.locator('#play')
  async function turn(control,number) {
    await page.evaluate(n=>{window.holdPage=n},number)
    await control.click()
    await page.waitForFunction(()=>window.releasePage,null,{timeout:3000})
    const before=await page.evaluate(()=>window.tones.length)
    await page.locator('#symbols button').first().press('Enter')
    await page.locator('#hits button').nth(1).click()
    await page.evaluate(()=>{window.holdPage=null;window.releasePage()})
    await page.waitForFunction(n=>document.querySelector('#number').textContent===n+' / 2',number)
    assert.equal(await page.evaluate(()=>window.tones.length),before,'ignore outgoing chords during navigation')
    assert.ok(await page.locator('#marker').isHidden())
  }
  await turn(page.locator('#next'),2)
  // Force the return to page one to fail once. Resume has to retry the page.
  await page.evaluate(()=>{window.failOnce=1})
  await play.click()
  await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('gösterilemedi'),
    null,{timeout:3000})
  await page.locator('#symbols button').last().click()
  await page.locator('#resume').click({timeout:3500})
  await page.waitForFunction(()=>document.querySelector('#number').textContent==='1 / 2',
    null,{timeout:2500})
  assert.equal(await page.locator('#message').textContent(),'')
  assert.equal(await page.locator('#symbols [aria-current]').textContent(),'Am')
  await play.click()
  await page.locator('#next').click()
  await page.waitForFunction(()=>document.querySelector('#number').textContent==='2 / 2')
  await page.evaluate(()=>{window.failOnce=1})
  await play.click()
  await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('gösterilemedi'))
  await turn(play,1)
}
