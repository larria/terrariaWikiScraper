import { spawnSync } from 'node:child_process';
import { access, realpath, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { root } from './shared.mjs';

const web = await realpath(join(root, 'web'));
const port = Number(process.env.PORT || 4173);
const exists = await access(join(web, 'library/index.js')).then(() => true, () => false);
if (!exists) {
  const result = spawnSync(process.execPath, [join(root, 'pipeline/build.mjs')], { stdio:'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.png':'image/png', '.gif':'image/gif', '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.ico':'image/x-icon', '.woff2':'font/woff2', '.svg':'image/svg+xml' };
const server = createServer(async (request, response) => {
  try {
    if (!['GET','HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow:'GET, HEAD' }).end();
      return;
    }
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = resolve(web, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(web + sep)) {
      response.writeHead(404).end();
      return;
    }
    const physical = await realpath(file);
    const info = await stat(physical);
    if (!physical.startsWith(web + sep) || !info.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type':mime[extname(file)] || 'application/octet-stream',
      'Content-Length':info.size, 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff' });
    if (request.method === 'HEAD') response.end();
    else createReadStream(physical).on('error', error => response.destroy(error)).pipe(response);
  } catch (error) {
    response.writeHead(error instanceof URIError ? 400 : 404).end();
  }
});
server.listen(port, '127.0.0.1', () => console.log(`泰拉瑞亚离线 Wiki · http://127.0.0.1:${server.address().port}`));
