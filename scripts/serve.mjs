import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'

const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.wasm':'application/wasm','.ttf':'font/ttf'}
const server = createServer(async (req,res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
  const path = req.url === '/' ? '/index.html' : req.url
  if (!/^\/(?:(?:fonts|wasm)\/)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(path))
    return res.writeHead(404).end()
  try {
    const bytes = await readFile('dist'+path)
    res.writeHead(200, {'Content-Type':types[extname(path)] ?? 'application/octet-stream',
      'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'})
    res.end(bytes)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(Number(process.env.PORT ?? 4173),'127.0.0.1',()=>{
  console.log('http://127.0.0.1:'+server.address().port+'/')
})
