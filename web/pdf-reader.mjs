import {getDocument,GlobalWorkerOptions,OPS,Util} from './pdf.mjs'
import {analysePage} from './analysis.mjs'

GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.mjs',import.meta.url).href
export const maxSize = 12 * 1024 * 1024
const imageOps = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject,
  OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectGroup, OPS.paintImageMaskXObjectRepeat,
  OPS.paintInlineImageXObjectGroup])

async function inspect(page) {
  const view = page.getViewport({scale:1})
  if (![view.width,view.height].every(n => Number.isFinite(n) && n > 0 && n <= 14400))
    throw new Error('Sayfa boyutu desteklenmiyor.')
  const {items} = await page.getTextContent()
  if (items.length > 20000) throw new Error('Sayfada çok fazla metin parçası var.')
  const words = []
  let chars = 0
  for (const item of items) {
    if (!item.str?.trim()) continue
    chars += item.str.length
    if (chars > 100000) throw new Error('Sayfada çok fazla metin var.')
    const [a,b,c,d,x,y] = Util.transform(view.transform,item.transform)
    if (a <= 0 || Math.abs(b) > .1 * a) continue
    words.push({text:item.str,x,y,w:item.width * view.userUnit,h:Math.hypot(c,d)})
  }
  const {fnArray,argsArray} = await page.getOperatorList()
  let paths = 0, images = 0, hiddenText = false
  for (const [i,op] of fnArray.entries()) {
    if (op === OPS.setTextRenderingMode && (argsArray[i][0] & 3) === 3) hiddenText = true
    if (op === OPS.constructPath) paths++
    if (imageOps.has(op)) images++
  }
  return analysePage({words,paths,images,hiddenText,width:view.width,height:view.height,number:page.pageNumber})
}

export async function openPdf(bytes,signal,progress) {
  if (!bytes.length || bytes.length > maxSize ||
      new TextDecoder().decode(bytes.subarray(0,5)) !== '%PDF-')
    throw new Error('En fazla 12 MB boyutunda, geçerli bir PDF seçin.')
  const task = getDocument({data:bytes.slice(),isEvalSupported:false,stopAtErrors:true,
    wasmUrl:new URL('./wasm/',import.meta.url).href,
    standardFontDataUrl:new URL('./fonts/',import.meta.url).href,useSystemFonts:false,
    maxImageSize:16_000_000,canvasMaxAreaInBytes:32_000_000})
  const destroy = () => { task.destroy().catch(()=>{}) }
  signal.addEventListener('abort',destroy,{once:true})
  const pdf = await task.promise
  if (pdf.numPages < 1 || pdf.numPages > 32) throw new Error('Bir defada en fazla 32 sayfa açabilirsiniz.')
  const pages = []
  for (let number=1; number<=pdf.numPages; number++) {
    signal.throwIfAborted()
    progress(number,pdf.numPages)
    const page = await pdf.getPage(number)
    pages.push(await inspect(page))
    page.cleanup()
  }
  return {pdf,pages}
}

export async function render(pdf,number,canvas,signal) {
  const page = await pdf.getPage(number)
  signal.throwIfAborted()
  const {width,height} = page.getViewport({scale:1})
  const scale = Math.min(3,2048/width,4096/height,Math.sqrt(5_000_000/(width*height)))
  const viewport = page.getViewport({scale})
  canvas.width = Math.max(1,Math.ceil(viewport.width))
  canvas.height = Math.max(1,Math.ceil(viewport.height))
  const task = page.render({canvas,viewport})
  const cancel = () => task.cancel()
  signal.addEventListener('abort',cancel,{once:true})
  try { await task.promise }
  finally { signal.removeEventListener('abort',cancel) }
}
