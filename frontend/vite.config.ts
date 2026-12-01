import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const appVersion = readFileSync(resolve(projectRoot, 'VERSION'), 'utf8').trim();
const configuredPath = resolve(projectRoot, process.env.CATDOC_CONFIG || 'config.yaml');
const examplePath = resolve(projectRoot, 'config.example.yaml');
const configPath = existsSync(configuredPath) ? configuredPath : examplePath;
const configText = readFileSync(configPath, 'utf8');

/** Reads a flat scalar from the Cat Doc YAML configuration. @param key Configuration key. @param fallback Default scalar. @returns Configured scalar or fallback. */
const readConfigValue = (key: string, fallback: string): string => {
  const value = configText.match(new RegExp(`^\\s*${key}:\\s*([^#\\n]+)`, 'm'))?.[1]?.trim();
  return value?.replace(/^(['"])(.*)\1$/, '$2') ?? fallback;
};

const backendPort = process.env.CATDOC_BACKEND_PORT || readConfigValue('backend_port', '8080');
const frontendPort = Number(process.env.CATDOC_FRONTEND_PORT || readConfigValue('frontend_port', '5173'));

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  server: {
    host: '0.0.0.0',
    port: frontendPort,
    proxy: {
      '/api': `http://localhost:${backendPort}`,
    },
  },
});
