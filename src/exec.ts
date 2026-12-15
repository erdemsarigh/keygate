import { exec } from 'node:child_process';

export interface CommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  /** True when the command was killed by the timeout. */
  timedOut: boolean;
}

export interface RunOptions {
  envVar: string;
  secretValue: string;
  command: string;
  cwd?: string;
  timeoutMs: number;
}

/**
 * Runs a shell command with the secret injected as an environment variable.
 * The secret never appears in the command string or in logs — it exists only as
 * a process environment variable for the duration of the single execution.
 */
export function runCommand(opts: RunOptions): Promise<CommandResult> {
  return new Promise((resolve) => {
    const env = { ...process.env, [opts.envVar]: opts.secretValue };
    let settled = false;

    const child = exec(opts.command, {
      env,
      cwd: opts.cwd,
      timeout: opts.timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      killSignal: 'SIGKILL',
    });

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => (stdout += d));
    child.stderr?.on('data', (d) => (stderr += d));

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      resolve({ exitCode: null, stdout, stderr: stderr || String(err.message), timedOut: false });
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      resolve({ exitCode: code, stdout, stderr, timedOut: signal !== null });
    });
  });
}
