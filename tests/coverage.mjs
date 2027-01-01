import assert from 'node:assert/strict'
import {readdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import v8 from '@bcoe/v8-coverage'
import convert from 'v8-to-istanbul'
import coverage from 'istanbul-lib-coverage'
import report from 'istanbul-lib-report'
import reporters from 'istanbul-reports'

// The server copies web/ verbatim. Match bytes as well as names so the
// delayed-render test wrapper can never be credited to the real reader.
export async function collectBrowser(page,origin) {
  const entries=await page.coverage.stopJSCoverage()
  const result=[]
  for (const {url,source,functions,scriptId} of entries) {
    if (!url.startsWith(origin)) continue
    const name=url.slice(origin.length)
    if (!/^[\w-]+\.mjs$/.test(name)) continue
    const file=name==='real-reader.mjs' ? 'pdf-reader.mjs' : name
    const path=join('web',file)
    if (!sources.has(path) || source!==sources.get(path)) continue
    result.push({url:pathToFileURL(path).href,functions,scriptId})
  }
  for (const name of ['app','pdf-reader','overlay']) {
    assert.ok(result.some(s=>s.url===pathToFileURL('web/'+name+'.mjs').href),
      'Missing browser coverage for '+name)
  }
  return {result}
}

const sources=new Map()
for (const name of await readdir('web')) {
  if (!name.endsWith('.mjs')) continue
  const file=join('web',name)
  sources.set(file,await readFile(file,'utf8'))
}

export async function writeReport(dir,browsers) {
  const units=[]
  const web=new Set([...sources.keys()].map(file=>pathToFileURL(file).href))
  for (const file of await readdir(join(dir,'v8'))) {
    if (!file.endsWith('.json')) continue
    const {result}=JSON.parse(await readFile(join(dir,'v8',file),'utf8'))
    units.push({result:result.filter(s=>web.has(s.url))})
  }
  assert.ok(units.some(u=>u.result.length),'Missing Node coverage')
  assert.equal(browsers.length,2)
  const map=coverage.createCoverageMap({})
  // Merge by source URL before conversion so shared modules occur once in LCOV.
  for (const entry of v8.mergeProcessCovs([...units,...browsers]).result) {
    const converter=convert(fileURLToPath(entry.url))
    await converter.load()
    converter.applyCoverage(entry.functions)
    map.merge(converter.toIstanbul())
    converter.destroy()
  }
  const context=report.createContext({dir,coverageMap:map})
  reporters.create('lcovonly').execute(context)
}
