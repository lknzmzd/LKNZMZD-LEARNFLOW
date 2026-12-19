import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { files, root, sourcePath } from './build.mjs';

const types = {
  '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.mjs': 'text/javascript', '.txt': 'text/plain', '.xml': 'application/xml'
};

export async function localServer(directory = root, assets = files) {
  const rules = await readFile(join(directory, '_headers'), 'utf8');
  const headers = {};
  for (const rule of rules.split('\n').slice(1)) {
    const colon = rule.indexOf(':');
    if (colon > 0) headers[rule.slice(0, colon).trim()] = rule.slice(colon + 1).trim();
  }
  return createServer(async (req, res) => {
    try {
      if (!['GET','HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const path = req.url.split('?')[0];
      if (['/study', '/guide'].includes(path)) {
        res.writeHead(308, { Location: path + '/' }).end();
        return;
      }
      const name = path.slice(1) + (path.endsWith('/') ? 'index.html' : '');
      const ok = path.startsWith('/') && assets.includes(name) && name !== '_headers';
      const asset = ok ? name : '404.html';
      const data = await readFile(directory === root ? sourcePath(asset) : join(directory, asset));
      res.writeHead(ok ? 200 : 404, { ...headers, 'Content-Type': (types[extname(asset)] || 'application/octet-stream') + '; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(500).end('Could not serve this file.');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = key => args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
  const port = Number(arg('--port') || process.env.PORT || 4173);
  const host = arg('--host') || '127.0.0.1';
  const server = await localServer();
  server.listen(port, host, () => console.log('LearnFlow at http://' + host + ':' + port));
}
