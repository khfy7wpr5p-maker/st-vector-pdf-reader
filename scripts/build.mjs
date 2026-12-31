import {createRequire} from 'node:module'
import {dirname, join} from 'node:path'
import {copyFile, cp, rm, access} from 'node:fs/promises'
import {existsSync} from 'node:fs'

const require = createRequire(import.meta.url)
const lib = dirname(require.resolve('pdfjs-dist/package.json'))
const source = 'engine/target/wasm32-unknown-unknown/release/vpr.wasm'
if (process.argv.includes('--with-engine')) await access(source)
await rm('dist',{recursive:true,force:true})
await cp('web','dist',{recursive:true})
await cp(join(lib,'standard_fonts'),'dist/fonts',{recursive:true})
await cp(join(lib,'wasm'),'dist/wasm',{recursive:true})
for (const file of ['pdf.mjs','pdf.worker.mjs']) {
  await copyFile(join(lib,'build',file),'dist/'+file)
}
await copyFile(join(lib,'LICENSE'),'dist/PDFJS-LICENSE')
if (existsSync(source)) {
  await copyFile(source,'dist/reader.wasm')
  console.log('PDF.js + Copyist')
} else console.log('PDF.js only. Compile engine to enable MusicXML.')
