import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  blobDir: string;
  tmpDir: string;
  dbPath: string;
  masterKey: Buffer;
  publicUrl: string | null;
  registration: 'open' | 'invite' | 'closed';
  maxUploadBytes: number;
  ffmpeg: string;
  ffprobe: string;
  stemsEnabled: boolean;
  stemsPython: string;
  stemsDevice: string;
  stemsConcurrency: number;
  webDir: string | null;
  corsOrigins: string[];
  sessionDays: number;
  trustProxy: boolean;
  logLevel: string;
}

function env(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

/**
 * The master key encrypts every per-blob data key. Provide it via SCAPE_SECRET
 * (64 hex chars) or let Scape generate one into <data>/secret.key (mode 0600).
 * Losing this key means losing access to all stored audio — back it up.
 */
function loadMasterKey(dataDir: string): Buffer {
  const fromEnv = env('SCAPE_SECRET');
  if (fromEnv) {
    const key = Buffer.from(fromEnv, 'hex');
    if (key.length !== 32) throw new Error('SCAPE_SECRET must be 64 hex characters (32 bytes).');
    return key;
  }
  const keyPath = join(dataDir, 'secret.key');
  if (existsSync(keyPath)) {
    const key = Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'hex');
    if (key.length !== 32) throw new Error(`${keyPath} is corrupt.`);
    return key;
  }
  const key = randomBytes(32);
  writeFileSync(keyPath, key.toString('hex') + '\n', { mode: 0o600 });
  try { chmodSync(keyPath, 0o600); } catch { /* best effort on non-POSIX */ }
  return key;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const dataDir = resolve(overrides.dataDir ?? env('SCAPE_DATA_DIR', './data')!);
  const blobDir = join(dataDir, 'blobs');
  const tmpDir = join(dataDir, 'tmp');
  for (const d of [dataDir, blobDir, tmpDir]) mkdirSync(d, { recursive: true });
  const reg = env('SCAPE_REGISTRATION', 'open');
  const cfg: Config = {
    port: Number(env('PORT', env('SCAPE_PORT', '8080'))),
    host: env('SCAPE_HOST', '0.0.0.0')!,
    dataDir,
    blobDir,
    tmpDir,
    dbPath: join(dataDir, 'scape.db'),
    masterKey: overrides.masterKey ?? loadMasterKey(dataDir),
    publicUrl: env('SCAPE_PUBLIC_URL') ?? null,
    registration: reg === 'invite' || reg === 'closed' ? reg : 'open',
    maxUploadBytes: Number(env('SCAPE_MAX_UPLOAD_MB', '4096')) * 1024 * 1024,
    ffmpeg: env('SCAPE_FFMPEG', 'ffmpeg')!,
    ffprobe: env('SCAPE_FFPROBE', 'ffprobe')!,
    stemsEnabled: env('SCAPE_STEMS', 'auto') !== 'off',
    stemsPython: env('SCAPE_STEMS_PYTHON', 'python3')!,
    stemsDevice: env('SCAPE_STEMS_DEVICE', 'cpu')!,
    stemsConcurrency: Number(env('SCAPE_STEMS_CONCURRENCY', '1')),
    webDir: env('SCAPE_WEB_DIR') ?? defaultWebDir(),
    corsOrigins: (env('SCAPE_CORS_ORIGINS', 'capacitor://localhost,http://localhost,https://localhost,tauri://localhost,http://tauri.localhost,https://tauri.localhost')!)
      .split(',').map((s) => s.trim()).filter(Boolean),
    sessionDays: Number(env('SCAPE_SESSION_DAYS', '90')),
    trustProxy: env('SCAPE_TRUST_PROXY', 'false') === 'true',
    logLevel: env('SCAPE_LOG_LEVEL', 'info')!,
  };
  return { ...cfg, ...overrides };
}

function defaultWebDir(): string | null {
  const candidates = [
    resolve(process.cwd(), '../web/dist'),
    resolve(process.cwd(), 'apps/web/dist'),
    resolve(process.cwd(), 'web'),
  ];
  return candidates.find((p) => existsSync(join(p, 'index.html'))) ?? null;
}
