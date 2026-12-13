import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const backendDir = path.join(rootDir, 'backend');

const env = {
  ...process.env,
  PORT: process.env.E2E_BACKEND_PORT ?? '3100',
  NODE_ENV: 'test',
  DATABASE_PATH: './data/e2e-test.db',
  JWT_SECRET: process.env.JWT_SECRET ?? 'e2e-test-jwt-secret-key-do-not-use-in-prod',
  CORS_ORIGIN: 'http://localhost:5174,http://127.0.0.1:5174',
};

const seedResult = spawnSync('npx tsx ../e2e/seed-e2e.ts', {
  cwd: backendDir,
  env,
  stdio: 'inherit',
  shell: true,
});

if (seedResult.status !== 0) {
  process.exit(seedResult.status ?? 1);
}

const server = spawn('npx tsx src/server.ts', {
  cwd: backendDir,
  env,
  stdio: 'inherit',
  shell: true,
});

const shutdown = (signal) => {
  if (!server.killed) {
    server.kill(signal);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.on('exit', (code) => {
  process.exit(code ?? 0);
});
