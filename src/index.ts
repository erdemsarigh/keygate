import { runCommands } from './commands.js';
import { startServer } from './server.js';

/**
 * Entrypoint (bin). `keygate mcp` starts the MCP server; any other subcommand
 * runs vault management.
 */
async function main(): Promise<void> {
  const cmd = process.argv[2];
  if (cmd === 'mcp' || cmd === 'serve') {
    await startServer();
  } else {
    await runCommands(process.argv.slice(2));
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`[keygate] ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
