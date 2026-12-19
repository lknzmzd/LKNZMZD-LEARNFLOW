import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { files, build } from '../build.mjs';

test('build contains only public files, including real routes and Cloudflare headers', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'learnflow-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  await build(dir);
  const assets = [];
  async function walk(path) {
    for (const entry of await readdir(path,{withFileTypes:true})) {
      const file = join(path, entry.name);
      if (entry.isDirectory()) await walk(file);
      else assets.push(relative(dir, file).split(sep).join('/'));
    }
  }
  await walk(dir);
  assert.deepEqual(assets.sort(), [...files].sort());
  assert.ok(assets.every(name => !/(^\.|\.json$|\.md$|^test|^docs|^server|^scripts)/.test(name)));
  const headers = await readFile(join(dir,'_headers'),'utf8');
  assert.match(headers,/connect-src 'self'/);
  assert.match(headers,/worker-src 'self'/);
  assert.match(headers,/frame-ancestors 'none'/);
  assert.match(headers,/X-Content-Type-Options: nosniff/);
  for (const path of ['index.html','study/index.html','guide/index.html','404.html']) {
    const text = await readFile(join(dir,path),'utf8');
    assert.match(text,/<title>.+<\/title>/);
    assert.match(text,/name="viewport"/);
    assert.doesNotMatch(text,/\son\w+=|<script(?![^>]*src=)|<style\b/);
    for (const [,url] of text.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
      const target = url.split('#')[0].slice(1);
      const file = !target || target.endsWith('/') ? target+'index.html' : target;
      assert.ok(assets.includes(file), path + ' links to missing ' + file);
    }
  }
});

test('sitemap and canonical URLs agree on the production domain', async () => {
  const sitemap = await readFile(new URL('../sitemap.xml',import.meta.url),'utf8');
  for (const path of ['','guide/']) {
    const url = 'https://learnflow.lknzmzd.com/' + path;
    const html = await readFile(new URL('../'+path+'index.html',import.meta.url),'utf8');
    assert.ok(html.includes('rel="canonical" href="' + url + '"'));
    assert.ok(sitemap.includes('<loc>'+url+'</loc>'));
  }
  assert.ok(!sitemap.includes('/study/'));
});
