import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Dev-only: lets the sound prep page (tools/sounds.html) write its processed loops
 * into public/sounds. Never part of the production build.
 */
function soundPrepSaver(): Plugin {
  const outDir = join(process.cwd(), 'public', 'sounds')
  const maxBytes = 2 * 1024 * 1024
  return {
    name: 'wf-sound-prep-saver',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__wf/save', async (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? ''
        if (req.method !== 'POST' || !/^(?:[a-z][\w-]*\.mp3|report\.json)$/.test(name)) {
          res.writeHead(400).end('Invalid sound output')
          return
        }
        if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.origin !== `http://${req.headers.host}`) {
          res.writeHead(403).end('Open the sound tool on the local server')
          return
        }
        const size = Number(req.headers['content-length'])
        if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes) {
          res.writeHead(413).end('Sound output must be at most 2 MiB')
          return
        }
        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk)
          await mkdir(outDir, { recursive: true })
          await writeFile(join(outDir, name), Buffer.concat(chunks))
          res.end('ok')
        } catch {
          if (!res.destroyed) res.writeHead(500).end('Could not save sound output')
        }
      })
    },
  }
}

/**
 * Dev and preview: unknown page URLs get 404.html with a 404 status, like the live site
 * (Cloudflare "404-page" handling), instead of Vite's SPA fallback to the app.
 */
function notFoundPage(): Plugin {
  const handler = (roots: string[], page: string) => (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const accept = req.headers.accept ?? ''
    let path = new URL(req.url ?? '/', 'http://x').pathname
    try {
      path = decodeURIComponent(path)
    } catch {
      // Malformed escape: check the raw path.
    }
    const isPage = req.method === 'GET' && accept.includes('text/html') && (!extname(path) || extname(path) === '.html')
    const internal = path === '/' || path.startsWith('/@') || path.startsWith('/__') || path.startsWith('/src/') || path.startsWith('/node_modules/')
    if (!isPage || internal || roots.some((r) => existsSync(join(r, path)) || existsSync(join(r, path, 'index.html')))) return next()
    readFile(page)
      .then((html) => res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(html))
      .catch(() => next())
  }
  return {
    name: 'wf-not-found-page',
    configureServer(server) {
      const { root, publicDir } = server.config
      server.middlewares.use(handler([root, publicDir], join(publicDir, '404.html')))
    },
    configurePreviewServer(server) {
      const out = resolve(server.config.root, server.config.build.outDir)
      server.middlewares.use(handler([out], join(out, '404.html')))
    },
  }
}

export default defineConfig(({ mode }) => ({
  // Relative base: the build works from any folder or sub-path of a static host.
  base: './',
  plugins: [react(), notFoundPage(), mode === 'sound-prep' && soundPrepSaver()],
  assetsInclude: ['**/*.glsl'],
  // One self-contained bundle (three + R3F + app, ~580 kB gzipped) is fine for a single-page piece.
  build: { chunkSizeWarningLimit: 2000 },
  // Polling: the native watcher on this drive sometimes misses rapid successive saves.
  // Raw sound sources are big and never change — keep the poller off them.
  server: {
    host: mode === 'sound-prep' ? '127.0.0.1' : undefined,
    port: 5173,
    strictPort: true,
    watch: { usePolling: true, interval: 150, ignored: ['**/sounds-src/**'] },
  },
}))
