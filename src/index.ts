import { runCommands } from './commands.js';
import { startServer, startUi } from './server.js';

/**
 * Entrypoint (bin). `keygate mcp` starts the MCP server; `keygate serve` (or `ui`)
 * starts the local web UI; any other subcommand runs vault management.
 */
async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === 'mcp') {
    await startServer();
  } else if (cmd === 'serve' || cmd === 'ui') {
    await startUi();
  } else {
    await runCommands(process.argv.slice(2));
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`[keygate] ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
