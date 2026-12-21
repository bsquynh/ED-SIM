import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Serves ../cases/* at /cases/* during dev and copies cases/ into dist/cases on build,
 * so Web App, Validator, TTS, and Remotion all read the exact same cases/ directory.
 */
function serveSharedCasesPlugin(): Plugin {
  const casesDir = path.resolve(__dirname, '../cases');
  return {
    name: 'serve-shared-cases',
    configureServer(server) {
      server.middlewares.use('/cases', (req, res, next) => {
        const cleanPath = (req.url || '').split('?')[0].replace(/^\/+/, '');
        const filePath = path.join(casesDir, cleanPath);
        if (filePath.startsWith(casesDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
        next();
      });
    },
    writeBundle(options) {
      const outDir = options.dir ? path.join(options.dir, 'cases') : path.resolve(__dirname, 'dist/cases');
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of fs.readdirSync(casesDir)) {
        if (file.endsWith('.json')) {
          fs.copyFileSync(path.join(casesDir, file), path.join(outDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react(), serveSharedCasesPlugin()],
  publicDir: path.resolve(__dirname, '../public'),
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../shared'),
    },
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
});
