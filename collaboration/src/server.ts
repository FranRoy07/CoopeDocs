import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { createCollaborationServer } from './app.js';

const envFile = resolve(import.meta.dirname, '../../.env');
if (existsSync(envFile)) {
  loadEnvFile(envFile);
}

const collaboration = createCollaborationServer();

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[collaboration] ${signal} received, shutting down`);
  try {
    await collaboration.close();
    process.exit(0);
  } catch (error) {
    console.error(
      `[collaboration] shutdown failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    process.exit(1);
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

async function main(): Promise<void> {
  const address = await collaboration.listen();
  const hostForUrl = address.address.includes(':') ? `[${address.address}]` : address.address;
  console.log(
    `[collaboration] HTTP http://${hostForUrl}:${address.port}/health/ | WebSocket ws://${hostForUrl}:${address.port}`,
  );
}

void main().catch(async (error: unknown) => {
  console.error(
    `[collaboration] failed to start: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  await collaboration.close().catch(() => undefined);
  process.exitCode = 1;
});
