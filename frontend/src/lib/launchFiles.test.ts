import { describe, expect, it, vi } from 'vitest';
import {
  queueLaunchFiles,
  resolveLaunchFiles,
  subscribeLaunchFiles,
  takePendingLaunchFiles,
} from './launchFiles';

describe('launchFiles', () => {
  it('conserva archivos pendientes hasta que el consumidor los toma', () => {
    const file = new File(['# Hola'], 'nota.md', { type: 'text/markdown' });
    queueLaunchFiles([file]);
    const first = takePendingLaunchFiles();
    expect(first).toHaveLength(1);
    expect(first[0]?.name).toBe('nota.md');
    expect(takePendingLaunchFiles()).toHaveLength(0);
  });

  it('notifica a los suscriptores cuando llega una nueva apertura', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLaunchFiles(listener);
    const file = new File(['texto'], 'nuevo.txt', { type: 'text/plain' });
    queueLaunchFiles([file]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0]?.[0]?.[0]?.name).toBe('nuevo.txt');
    unsubscribe();
    queueLaunchFiles([new File(['otro'], 'otro.txt', { type: 'text/plain' })]);
    expect(listener).toHaveBeenCalledTimes(1);
    takePendingLaunchFiles();
  });

  it('no emite archivos pendientes anteriores al suscribirse', () => {
    const file = new File(['viejo'], 'viejo.txt', { type: 'text/plain' });
    queueLaunchFiles([file]);
    const listener = vi.fn();
    const unsubscribe = subscribeLaunchFiles(listener);
    expect(listener).not.toHaveBeenCalled();
    expect(takePendingLaunchFiles()[0]?.name).toBe('viejo.txt');
    unsubscribe();
  });
});

describe('resolveLaunchFiles', () => {
  it('acepta File y FileSystemFileHandle', async () => {
    const direct = new File(['directo'], 'directo.md', { type: 'text/markdown' });
    const handle = {
      getFile: async () => new File(['desde handle'], 'handle.md', { type: 'text/markdown' }),
    };
    const broken = { getFile: async () => Promise.reject(new Error('revocado')) };
    const files = await resolveLaunchFiles([direct, handle, broken]);
    expect(files.map((file) => file.name)).toEqual(['directo.md', 'handle.md']);
    expect(await files[1]?.text()).toBe('desde handle');
  });
});
