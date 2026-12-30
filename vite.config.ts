import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const require = createRequire(import.meta.url);

function getCloudflarePlugin(): Plugin | null {
  try {
    const mod = require('@cloudflare/vite-plugin') as { cloudflare?: () => Plugin };
    return typeof mod.cloudflare === 'function' ? mod.cloudflare() : null;
  } catch {
    return null;
  }
}

const cloudflarePlugin = getCloudflarePlugin();

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

function ortStaticPlugin(): Plugin {
  return {
    name: 'evalmate-ort-static',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url ?? '').split('?')[0];
        if (!urlPath.startsWith('/ort/') || !urlPath.endsWith('.mjs')) {
          next();
          return;
        }
        const fileName = path.basename(urlPath);
        const filePath = path.resolve(server.config.root, 'public', 'ort', fileName);
        if (!fs.existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Cross-Origin-Opener-Policy', isolationHeaders['Cross-Origin-Opener-Policy']);
        res.setHeader('Cross-Origin-Embedder-Policy', isolationHeaders['Cross-Origin-Embedder-Policy']);
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [ortStaticPlugin(), react(), tailwindcss(), ...(cloudflarePlugin ? [cloudflarePlugin] : [])],
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
});
