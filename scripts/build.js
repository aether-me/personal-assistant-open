import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
await cp('miniapp/index.html', 'dist/index.html');
await cp('miniapp/app.js', 'dist/app.js');
await cp('miniapp/app.css', 'dist/app.css');
