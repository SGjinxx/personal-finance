import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const port = Number(process.env.MY_FINANCE_PORT || 4173);
const base = '/personal-finance/';
const root = resolve('dist') + sep;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png'
};
export const server = createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405).end();
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/' || pathname === base.slice(0, -1)) return response.writeHead(302, { location: base }).end();
    if (!pathname.startsWith(base)) return response.writeHead(404).end();
    const file = resolve(root, decodeURIComponent(pathname.slice(base.length)) || 'index.html');
    if (!file.startsWith(root)) return response.writeHead(404).end();
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end();
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${base}`));
}
