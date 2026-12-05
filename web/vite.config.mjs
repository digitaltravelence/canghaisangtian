import { defineConfig } from 'vite';
import { readdirSync, readFileSync, createReadStream, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const originalAssets = fileURLToPath(new URL('../assets/', import.meta.url));
const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
function inventory(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? inventory(path) : [path];
  });
}
const assets = new Map(inventory(originalAssets).map(path => [
  'assets/' + relative(originalAssets, path).replaceAll('\\', '/'), path
]));
export default defineConfig({
  base: './',
  server: { watch: { ignored: ['**/desktop-out/**', '**/.test-build/**', '**/dist/**'] } },
  plugins: [{
    name: 'original-game-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = (request.url || '').split('?')[0].slice(1);
        const file = assets.get(name);
        if (!file) return next();
        response.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
        createReadStream(file).on('error', next).pipe(response);
      });
    },
    generateBundle() {
      for (const [fileName, path] of assets) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path) });
      }
    },
    writeBundle(output) {
      const dir = output.dir;
      const files = inventory(dir).filter(file => !file.endsWith('sw.js')).sort();
      const hash = createHash('sha256');
      for (const file of files) hash.update(readFileSync(file));
      const cacheId = hash.digest('hex').slice(0, 16);
      const urls = files.map(file => './' + relative(dir, file).replaceAll('\\', '/'));
      const template = readFileSync(fileURLToPath(new URL('./scripts/offline-worker.js', import.meta.url)), 'utf8');
      writeFileSync(join(dir, 'sw.js'), template.replace('__FILES__', JSON.stringify(urls)).replace('__VERSION__', cacheId));
    }
  }]
});
