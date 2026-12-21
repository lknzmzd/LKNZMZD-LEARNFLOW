import { copyFile, mkdir, rm, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

export const root = dirname(fileURLToPath(import.meta.url));
export const files = [
  'index.html', 'style.css', '404.html', 'robots.txt', 'sitemap.xml', '_headers',
  'guide/index.html', 'guide/guide.css', 'study/index.html', 'study/workspace.css',
  'assets/mark.svg', 'assets/icons.svg', 'assets/space.svg', 'assets/steps.svg',
  'src/app.mjs', 'src/assessment.mjs', 'src/core.mjs', 'src/ui.mjs', 'src/storage.mjs', 'src/demo.mjs', 'src/samples.mjs', 'src/documents.mjs'
];

const vendor = 'vendor/pdfjs/';
const packageRoot = join(root, 'node_modules/pdfjs-dist');
files.push(...['legacy/build/pdf.mjs','legacy/build/pdf.worker.mjs','LICENSE'].map(n => vendor+n));
for (const directory of ['cmaps','standard_fonts']) {
  for (const name of await readdir(join(packageRoot,directory))) {
    files.push(vendor+directory+'/'+name);
  }
}
export function sourcePath(name) {
  return name.startsWith(vendor) ? join(packageRoot,name.slice(vendor.length)) : join(root,name);
}

// Only these assets may reach the public site. Never copy a repository or a whole working folder.
export async function build(destination) {
  await mkdir(destination, { recursive: true });
  for (const name of files) {
    const output = join(destination, name);
    await mkdir(dirname(output), { recursive: true });
    await copyFile(sourcePath(name), output);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = join(root, 'dist');
  await rm(dist, { recursive: true, force: true });
  await build(dist);
  console.log('Built ' + files.length + ' static files in dist/.');
}
