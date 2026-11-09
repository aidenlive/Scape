#!/usr/bin/env node
import { run } from '../src/commands.mjs';
import { CliError } from '../src/client.mjs';

run(process.argv.slice(2)).catch((e) => {
  if (e instanceof CliError) {
    process.stderr.write(`scape: ${e.message}\n`);
    process.exit(e.code);
  }
  process.stderr.write(`scape: ${e?.stack ?? e}\n`);
  process.exit(1);
});
