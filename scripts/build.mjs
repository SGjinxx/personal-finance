import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { iconPng } from './icons.mjs';

const source = ['index.html', 'styles.css', 'app.js', 'backup.js', 'config.js', 'model.js', 'pwa.js', 'store.js', 'ui.js', 'views.js', 'manifest.webmanifest', 'sw.js'];
const files = new Map(await Promise.all(source.map(async file => [file, await readFile(join('src', file))])));
files.set('vendor/supabase.js', await readFile('vendor/supabase.js'));
files.set('vendor/SUPABASE-LICENSE', await readFile('vendor/SUPABASE-LICENSE'));
files.set('icons/icon-192.png', iconPng(192));
files.set('icons/icon-512.png', iconPng(512));
files.set('icons/apple-touch-icon.png', iconPng(180));
files.set('icons/icon-maskable.png', files.get('icons/icon-512.png'));
files.set('.nojekyll', Buffer.alloc(0));

const hash = createHash('sha256');
for (const [name, content] of files) hash.update(name).update(content);
const version = hash.digest('hex').slice(0, 16);
const versioned = new Set(['app.js', 'styles.css', 'vendor/supabase.js']);
const precache = [...files.keys()].filter(name => !['sw.js', '.nojekyll', 'vendor/SUPABASE-LICENSE'].includes(name))
  .map(name => './' + name + (versioned.has(name) ? '?v=' + version : ''));

files.set('index.html', files.get('index.html').toString().replaceAll('__VERSION__', version));
files.set('sw.js', files.get('sw.js').toString().replaceAll('__VERSION__', version).replace('__FILES__', JSON.stringify(precache)));
await Promise.all([...files.entries()].map(async ([name, content]) => {
  const path = join('dist', name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}));
console.log(`My Finance ${version} → dist/`);
