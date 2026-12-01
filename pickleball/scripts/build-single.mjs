// Builds dist/dink-pickleball.html: the whole game (minus the online server) in one file
// you can double-click to play offline.
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const aliasPlugin = {
  name: 'alias',
  setup(build) {
    build.onResolve({ filter: /^\/shared\// }, args => ({ path: path.join(root, args.path) }));
    build.onResolve({ filter: /^three$/ }, () => ({ path: path.join(root, 'node_modules/three/build/three.module.js') }));
    build.onResolve({ filter: /^three\/addons\// }, args => ({ path: path.join(root, 'node_modules/three/examples/jsm', args.path.slice('three/addons/'.length)) }));
  },
};
const result = await esbuild.build({
  entryPoints: [path.join(root, 'client/js/main.js')],
  bundle: true, minify: true, format: 'iife', write: false, target: 'es2020',
  plugins: [aliasPlugin], legalComments: 'none',
  define: { __PADDLE_B64__: JSON.stringify(fs.readFileSync(path.join(root, 'client/models/paddle.glb')).toString('base64')) },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(root, 'client/css/style.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'client/index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="css\/style.css">/, () => `<style>${css}</style>`)
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace(/<script type="module" src="js\/main.js"><\/script>/, () => `<script>${js}</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist/dink-pickleball.html');
fs.writeFileSync(out, html);
console.log(`Built ${path.relative(root, out)} (${(html.length / 1024).toFixed(0)} KB)`);
