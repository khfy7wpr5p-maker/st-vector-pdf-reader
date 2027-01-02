import {createRequire} from 'node:module'
import {dirname, join} from 'node:path'
import {copyFile, cp, rm, access, readFile, writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'

const require = createRequire(import.meta.url)
const lib = dirname(require.resolve('pdfjs-dist/package.json'))
const source = 'engine/target/wasm32-unknown-unknown/release/vpr.wasm'
if (process.argv.includes('--with-engine')) await access(source)
await rm('dist',{recursive:true,force:true})
await cp('web','dist',{recursive:true})
await cp(join(lib,'standard_fonts'),'dist/fonts',{recursive:true})
await cp(join(lib,'wasm'),'dist/wasm',{recursive:true})
await copyFile(join(lib,'build','pdf.mjs'),'dist/pdf.mjs')
await writeFile('dist/pdf.worker.mjs',previewWorker(await readFile(join(lib,'build','pdf.worker.mjs'),'utf8')))
await copyFile(join(lib,'LICENSE'),'dist/PDFJS-LICENSE')
let integrity = null
if (existsSync(source)) {
  const wasm = await readFile(source)
  integrity = 'sha384-' + createHash('sha384').update(wasm).digest('base64')
  await writeFile('dist/reader.wasm',wasm)
  console.log('PDF.js + Copyist')
} else console.log('PDF.js only. Compile engine to enable MusicXML.')
await writeFile('dist/reader-integrity.mjs','export default '+JSON.stringify(integrity)+'\n')

// PDF.js 5.6.205 drops oversized images before its canvas resizer runs.
// Keep the limit for every other image. Review these two hooks on upgrades.
function previewWorker(source) {
  const pinned='08ee175af31a8537ee0ddee910717db78c6751e2016c4ddc3f033d5047ed5aa0'
  if (createHash('sha256').update(source).digest('hex')!==pinned)
    throw new Error('Review the PDF.js scan preview adapter for this worker version.')
  const limit='if (maxImageSize !== -1 && w * h > maxImageSize) {'
  const canvas='isOffscreenCanvasSupported: isOffscreenCanvasSupported && !this.parsingType3Font\n      });'
  return '// Modified by ST Vector PDF Reader for bounded scan previews.\n'+
    'import {reservePreview, halfMask} from "./scan-mask.mjs";\n'+source
      .replace(limit,[
        'const oversized = maxImageSize !== -1 && w * h > maxImageSize;',
        'const preview = oversized && maxImageSize === 16000000 && !isInline && !this.parsingType3Font &&',
        '  image instanceof CCITTFaxStream && reservePreview(operatorList, image, w, h);',
        'if (oversized && !preview) {',
      ].join('\n    '))
      .replace(canvas,'isOffscreenCanvasSupported: !preview && isOffscreenCanvasSupported && !this.parsingType3Font\n'+
        '      });\n      if (preview) imgData = halfMask(imgData);')
}
