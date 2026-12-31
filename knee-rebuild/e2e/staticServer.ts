import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize, sep } from 'node:path'

/**
 * dist/ served the way Vercel serves it, for the PWA checks (docs/pwa-audit.md) that `vite preview`
 * can't stage: the server stops, so offline is the network really gone, not only the page told so;
 * and sw.js can change between two loads, so the browser finds a new service worker the way it does
 * after a deploy. Every request reads the file afresh.
 *
 * It mirrors vercel.json, read at start, not copied here: every `headers` rule whose source matches
 * the request path is sent (the security headers on every path, the cache lifetimes on theirs), a
 * file that exists is itself, a path with no file follows the first `rewrites` rule that matches
 * (the SPA fallback), and a path with neither, a missing /assets/ file or anything under /api/ (this
 * server runs no functions), is a 404. So the checks run under the policy production serves.
 */
export interface StaticServer {
  url: string
  /** Appended to sw.js from the next request on: a byte-different worker, as a deploy makes. */
  setServiceWorkerSuffix(suffix: string): void
  close(): Promise<void>
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
}

interface VercelConfig {
  rewrites?: { source: string; destination: string }[]
  headers?: { source: string; headers: { key: string; value: string }[] }[]
}

/** What Vercel sends for a static file when no rule sets Cache-Control: revalidate every time. */
const DEFAULT_CACHE_CONTROL = 'public, max-age=0, must-revalidate'

/**
 * A vercel.json `source` as a RegExp over the whole path. The part of path-to-regexp vercel.json
 * uses here: literal text, and parenthesised groups that are regular expressions already. Anything
 * else (`:name`, `*`, `?`, `+`, braces) throws, so this mirror fails loudly, never drifts quietly.
 */
export function sourcePattern(source: string): RegExp {
  let out = ''
  let depth = 0
  for (let i = 0; i < source.length; i++) {
    const c = source[i] ?? ''
    if (depth > 0) {
      out += c
      if (c === '\\') out += source[++i] ?? ''
      else if (c === '(') depth++
      else if (c === ')') depth--
    } else if (c === '(') {
      depth++
      out += c
    } else if (':*?+{})'.includes(c)) {
      throw new Error(`vercel.json source "${source}": "${c}" outside a group is not mirrored by e2e/staticServer.ts`)
    } else {
      out += c.replace(/[.^$|[\]\\/]/g, '\\$&')
    }
  }
  if (depth !== 0) throw new Error(`vercel.json source "${source}": unbalanced group`)
  return new RegExp(`^${out}$`)
}

export async function serveDist(root: string, vercelJson: string): Promise<StaticServer> {
  let swSuffix = ''
  const base = normalize(root)
  const config = JSON.parse(await readFile(vercelJson, 'utf8')) as VercelConfig
  const headerRules = (config.headers ?? []).map((rule) => ({ pattern: sourcePattern(rule.source), headers: rule.headers }))
  const rewrites = (config.rewrites ?? []).map((rule) => ({ pattern: sourcePattern(rule.source), destination: rule.destination }))
  /** Every rule that matches the path, in order: a later rule's key replaces an earlier one's. */
  const headersFor = (path: string): Record<string, string> => {
    const sent: Record<string, string> = { 'Cache-Control': DEFAULT_CACHE_CONTROL }
    for (const rule of headerRules) if (rule.pattern.test(path)) for (const h of rule.headers) sent[h.key] = h.value
    return sent
  }
  if (!headersFor('/')['Content-Security-Policy']) throw new Error(`${vercelJson} sets no Content-Security-Policy on every path`)
  const inside = (file: string): boolean => file === base || file.startsWith(base + sep)
  const server: Server = createServer((req, res) => {
    void (async () => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
      const headers = headersFor(path)
      let file = normalize(join(base, path === '/' ? 'index.html' : path))
      if (!inside(file)) {
        res.writeHead(403, headers).end()
        return
      }
      let body: Buffer
      try {
        // The filesystem comes first: a rewrite only answers a path that names no file.
        body = await readFile(file)
      } catch {
        const rewrite = rewrites.find((rule) => rule.pattern.test(path))
        if (!rewrite) {
          res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found')
          return
        }
        file = normalize(join(base, rewrite.destination))
        body = await readFile(file)
      }
      if (path === '/sw.js' && swSuffix) body = Buffer.concat([body, Buffer.from(swSuffix)])
      // sw.js is `no-cache` in vercel.json, so the second load is the worker this server holds now.
      res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
    })().catch(() => res.writeHead(500).end())
  })
  // Each connection closes after its response, so close() never waits on a browser's kept-alive socket.
  server.keepAliveTimeout = 1
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    setServiceWorkerSuffix: (suffix) => {
      swSuffix = suffix
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections()
        server.close((e) => (e ? reject(e) : resolve()))
      }),
  }
}
