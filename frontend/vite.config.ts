import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

/**
 * Checks whether a file exists.
 * @param path File path.
 * @returns Whether the file can be accessed.
 */
const fileExists = async (path: string): Promise<boolean> => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

/**
 * Reads the Cat Doc configuration: the file from CATDOC_CONFIG or config.yaml, and
 * config.example.yaml when that file does not exist.
 * @returns Configuration text.
 */
const readConfigText = async (): Promise<string> => {
  const configuredPath = resolve(projectRoot, process.env.CATDOC_CONFIG || 'config.yaml');
  const configPath = await fileExists(configuredPath) ? configuredPath : resolve(projectRoot, 'config.example.yaml');
  return readFile(configPath, 'utf8');
};

/**
 * Reads a flat scalar from the Cat Doc YAML configuration.
 * @param configText Configuration text.
 * @param key Configuration key.
 * @param fallback Default scalar.
 * @returns Configured scalar or fallback.
 */
const readConfigValue = (configText: string, key: string, fallback: string): string => {
  const value = configText.match(new RegExp(`^\\s*${key}:\\s*([^#\\n]+)`, 'm'))?.[1]?.trim();
  return value?.replace(/^(['"])(.*)\1$/, '$2') ?? fallback;
};

/**
 * Decodes a URL path and returns it unchanged when it is malformed.
 * @param value URL path.
 * @returns Decoded path.
 */
const decodePath = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * Passes attachments of documentation pages, such as images and presentations, from the Vite
 * development server to the backend. In production the backend serves the whole application, so
 * this is needed only during development. The backend route table decides what an address is;
 * application pages stay with Vite.
 * @param backendUrl Address of the Cat Doc backend.
 * @returns Vite plugin.
 */
const catalogAttachments = (backendUrl: string): Plugin => ({
  name: 'catdoc-catalog-attachments',
  configureServer: (server) => {
    server.middlewares.use((req, res, next) => {
      const url = req.url ?? '';
      if (!url.startsWith('/catalog/')) {
        next();
        return;
      }
      /**
       * Asks the backend what the address is and streams the file when it is an attachment.
       * @returns Promise that resolves after the answer is sent or passed on to Vite.
       */
      const passAttachment = async (): Promise<void> => {
        const pathname = decodePath(url.split('?')[0]);
        const route = await fetch(`${backendUrl}/api/route?path=${encodeURIComponent(pathname)}`);
        const kind = route.ok ? (await route.json() as { kind?: string }).kind : '';
        if (kind !== 'attachment') {
          next();
          return;
        }
        const response = await fetch(`${backendUrl}${url}`, { headers: req.headers.range ? { range: req.headers.range } : {} });
        res.statusCode = response.status;
        response.headers.forEach((value, key) => {
          if (!['connection', 'keep-alive', 'transfer-encoding'].includes(key)) res.setHeader(key, value);
        });
        if (!response.body) {
          res.end();
          return;
        }
        await pipeline(Readable.fromWeb(response.body as NodeReadableStream), res);
      };
      passAttachment().catch(() => {
        if (!res.headersSent) next();
        else res.destroy();
      });
    });
  },
});

export default defineConfig(async () => {
  const [appVersion, configText] = await Promise.all([
    readFile(resolve(projectRoot, 'VERSION'), 'utf8').then((value) => value.trim()),
    readConfigText(),
  ]);
  const backendPort = process.env.CATDOC_BACKEND_PORT || readConfigValue(configText, 'backend_port', '8080');
  const frontendPort = Number(process.env.CATDOC_FRONTEND_PORT || readConfigValue(configText, 'frontend_port', '5173'));
  const backendUrl = `http://localhost:${backendPort}`;
  return {
    plugins: [react(), catalogAttachments(backendUrl)],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    server: {
      host: '0.0.0.0',
      port: frontendPort,
      proxy: {
        '/api': backendUrl,
      },
    },
  };
});
