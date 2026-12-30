/**
 * A cold wake on Pi reads no Pi configuration and opens no network socket:
 * no `~/.pi`, no project `.pi`, no catalog fetch. It runs `cold-wake.ts`
 * with no network (a fresh network namespace) under strace, with a home
 * that has a `.pi` directory to be ignored.
 */
import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bubblewrap = Bun.which('bwrap');
const unshare = Bun.which('unshare');
const missing = !Bun.which('strace') || (!bubblewrap && !unshare);

// Some Linux hosts only permit user namespaces through the system's
// sandbox launcher. Both paths require a fresh, isolated network. The
// traced process only needs to write inside the temporary project.
function offline(root: string): string[] {
  const isolated = ['unshare', '-Urn'];
  if (!bubblewrap) return isolated;
  if (
    unshare &&
    Bun.spawnSync([...isolated, 'true'], {
      stdout: 'ignore',
      stderr: 'ignore',
    }).exitCode === 0
  ) {
    return isolated;
  }
  return [
    bubblewrap,
    '--unshare-user',
    '--unshare-net',
    '--die-with-parent',
    '--ro-bind',
    '/',
    '/',
    // A regular bind is nodev. Bun needs usable devices (including
    // /dev/urandom) and writable shared memory during startup.
    '--dev',
    '/dev',
    '--bind',
    root,
    root,
    '--',
  ];
}

test.skipIf(missing)(
  'a cold wake touches no Pi configuration and no network',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'pi-offline-'));
    try {
      const home = join(root, 'home');
      const project = join(root, 'project');
      mkdirSync(join(home, '.pi', 'agent'), { recursive: true });
      mkdirSync(join(project, '.pi'), { recursive: true });
      const trace = join(root, 'trace');
      const ran = Bun.spawnSync(
        [
          ...offline(root),
          'strace',
          '-f',
          '-qq',
          '-e',
          'trace=%file,%network',
          '-o',
          trace,
          process.execPath,
          '--no-env-file',
          join(import.meta.dir, 'cold-wake.ts'),
          project,
        ],
        {
          cwd: project,
          env: { PATH: process.env.PATH ?? '', HOME: home, TMPDIR: root },
          stdout: 'pipe',
          stderr: 'pipe',
        }
      );
      expect(ran.stderr.toString()).toBe('');
      expect(ran.exitCode).toBe(0);
      expect(JSON.parse(ran.stdout.toString())).toEqual({
        kind: 'done',
        reply: 'cold hello',
      });
      const calls = readFileSync(trace, 'utf8').split('\n');
      const piConfig = calls.filter(
        (call) =>
          (call.includes(`${home}/.pi`) || call.includes(`${project}/.pi`)) &&
          !call.includes(join(project, 'pi'))
      );
      expect(piConfig).toEqual([]);
      const sockets = calls.filter((call) => /\bconnect\(/.test(call));
      expect(sockets).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  60_000
);
