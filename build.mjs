// 번들 → 단일 index.html 생성 (오프라인/어디서나 실행 가능)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
writeFileSync('index.html', readFileSync('src/index.html', 'utf8').replace('/*__JS__*/', () => js));
console.log('index.html', (js.length / 1024).toFixed(0) + ' KB');
