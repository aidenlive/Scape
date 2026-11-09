// Model Context Protocol server over stdio (newline-delimited JSON-RPC 2.0).
import { createInterface } from 'node:readline';
import { Client, CliError, VERSION, readConfig } from './client.mjs';
import { TOOLS } from './tools.mjs';

export const PROTOCOL_VERSION = '2025-06-18';

const log = (...a) => process.stderr.write(`[scape mcp] ${a.join(' ')}\n`);

/** @param {{ input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream }} [io] */
export function startMcp(io = {}) {
  const input = io.input ?? process.stdin;
  const output = io.output ?? process.stdout;
  const send = (msg) => output.write(JSON.stringify(msg) + '\n');
  let client = null;
  const getClient = () => {
    client ??= new Client(readConfig());
    client.requireAuth();
    return client;
  };

  /** @param {any} msg */
  const handle = async (msg) => {
    const { id, method, params } = msg;
    const reply = (result) => { if (id !== undefined) send({ jsonrpc: '2.0', id, result }); };
    const fail = (code, message) => { if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code, message } }); };
    switch (method) {
      case 'initialize':
        return reply({
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'scape', title: 'Scape', version: VERSION },
          instructions: 'Scape is a self-hosted library of unreleased music. Use list_projects and list_tracks to find work, list_notes and add_note for timestamped feedback, and create_share_link to share privately.',
        });
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return;
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({
          tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })),
        });
      case 'tools/call': {
        const tool = TOOLS.find((t) => t.name === params?.name);
        if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`);
        try {
          const result = await tool.run(getClient(), params?.arguments ?? {});
          return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: Array.isArray(result) ? { items: result } : result, isError: false });
        } catch (e) {
          const message = e instanceof CliError ? e.message : `Unexpected error: ${/** @type {Error} */ (e).message}`;
          return reply({ content: [{ type: 'text', text: message }], isError: true });
        }
      }
      default:
        if (id !== undefined) return fail(-32601, `Method not found: ${method}`);
    }
  };

  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    handle(msg).catch((e) => log('handler failed:', e.message));
  });
  log(`ready (protocol ${PROTOCOL_VERSION})`);
  return new Promise((resolve) => rl.on('close', resolve));
}
