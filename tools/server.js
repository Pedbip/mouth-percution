import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
const root = new URL('../docs/', import.meta.url)
const types = {
  '.wasm': 'application/wasm',
  '.mjs': 'text/javascript',
  '.onnx': 'application/octet-stream',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.zip': 'application/zip',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}
export function host(port = 4173) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost')
      if (!/^\/[\w./-]*$/.test(url.pathname)) throw Error()
      const file = new URL(
        '.' + (url.pathname === '/' ? '/index.html' : url.pathname),
        root,
      )
      if (!file.href.startsWith(root.href)) throw Error()
      const contents = await readFile(file)
      res.setHeader(
        'Content-Type',
        types[extname(file.pathname)] || 'text/plain',
      )
      res.end(contents)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(port, '127.0.0.1')
}
if (process.argv[1]?.endsWith('server.js'))
  host().on('listening', () => console.log('http://127.0.0.1:4173'))
