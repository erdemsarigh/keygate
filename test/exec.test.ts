import { describe, expect, it } from 'vitest';
import { runCommand } from '../src/exec.js';

// Cross-platform: ask Node to print the injected env var (works on cmd.exe and bash).
const printEnv = (name: string) =>
  `node -e "process.stdout.write(process.env['${name}'] ?? '')"`;

describe('exec', () => {
  it('injects the secret as an env var and captures output', async () => {
    const r = await runCommand({
      envVar: 'KEYGATE_TEST_SECRET',
      secretValue: 'top-secret-value',
      command: printEnv('KEYGATE_TEST_SECRET'),
      timeoutMs: 5000,
    });
    expect(r.stdout).toBe('top-secret-value');
    expect(r.exitCode).toBe(0);
    expect(r.timedOut).toBe(false);
  });

  it('propagates non-zero exit codes and stderr', async () => {
    const r = await runCommand({
      envVar: 'X',
      secretValue: 'v',
      command: 'node -e "console.error(\'boom\'); process.exit(3)"',
      timeoutMs: 5000,
    });
    expect(r.exitCode).toBe(3);
    expect(r.stderr).toContain('boom');
  });

  it('times out a long-running command', async () => {
    const r = await runCommand({
      envVar: 'X',
      secretValue: 'v',
      command: 'node -e "setTimeout(()=>{}, 60000)"',
      timeoutMs: 500,
    });
    expect(r.timedOut).toBe(true);
  });
});
