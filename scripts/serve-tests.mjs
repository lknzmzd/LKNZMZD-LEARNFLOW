import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { build, files, root } from '../build.mjs';
import { localServer } from '../server.mjs';
import { KEY } from '../src/storage.mjs';

// Build a separate test copy. Give it a unique storage key and allow same-origin test frames.
// The public output, user workspace, and production headers are never modified.
const dir = await mkdtemp(join(tmpdir(), 'learnflow-test-'));
const tests = ['browser-tests.html', 'browser-tests.mjs', 'pdf-fixture.mjs'];
const portArg = process.argv.indexOf('--port');
const port = Number(portArg > -1 ? process.argv[portArg+1] : process.env.PORT || 4174);

async function patch(name, original, replacement) {
  const path = join(dir,name);
  const text = await readFile(path,'utf8');
  if (!text.includes(original)) throw new Error('Missing fixture target in ' + name);
  await writeFile(path,text.replace(original,replacement));
}

try {
  await build(dir);
  await patch('src/storage.mjs', KEY, 'learnflow.test.' + randomUUID());
  await patch('_headers', "frame-ancestors 'none'", "frame-ancestors 'self'; frame-src 'self'");
  await patch('_headers', 'X-Frame-Options: DENY','X-Frame-Options: SAMEORIGIN');
  for (const name of tests) await copyFile(join(root,'scripts',name),join(dir,name));
  const server = await localServer(dir, [...files, ...tests]);
  server.prependListener('request', req => {
    if (req.url === '/') req.url = '/browser-tests.html';
  });
  server.listen(port,'127.0.0.1',() => console.log('Open the Chrome test runner at http://127.0.0.1:' + port + '/'));
  const close = async () => {
    server.close();
    server.closeAllConnections();
    await rm(dir,{recursive:true,force:true});
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} catch (error) {
  await rm(dir,{recursive:true,force:true});
  throw error;
}
