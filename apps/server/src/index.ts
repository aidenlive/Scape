import { loadConfig } from './config.ts';
import { buildServer } from './server.ts';

const cfg = loadConfig();
const app = await buildServer(cfg);
const ctx = app.scape;

await app.listen({ port: cfg.port, host: cfg.host });
app.log.info(
  `Scape is listening on http://${cfg.host === '0.0.0.0' ? 'localhost' : cfg.host}:${cfg.port} ` +
  `(data: ${cfg.dataDir}, ffmpeg: ${ctx.media.available ? 'yes' : 'no'}, stems: ${ctx.stemsAvailable ? 'yes' : 'no'}, web: ${cfg.webDir ?? 'not bundled'})`,
);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    app.log.info(`${sig} received, shutting down`);
    await app.close();
    process.exit(0);
  });
}
