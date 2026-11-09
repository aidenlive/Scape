/**
 * Development seed (STATION §13). Creates the documented development
 * accounts and one shared demo project. Idempotent: run it as often as you
 * like. Every value here is listed in docs/guides/dev-logins.md.
 *
 *   pnpm --filter @aidenlive/scape-server seed           # uses SCAPE_DATA_DIR (default ./data)
 *   SCAPE_DATA_DIR=/tmp/scape pnpm --filter @aidenlive/scape-server seed
 */
import { randomUUID } from 'node:crypto';
import { loadConfig } from './config.ts';
import { buildServer } from './server.ts';

export const SEED_PASSWORD = 'demo-placeholder-password';
export const SEED_ACCOUNTS = [
  { email: 'admin@scape.station.center', name: 'Admin', role: 'owner' },
  { email: 'editor@scape.station.center', name: 'Editor', role: 'editor' },
  { email: 'listener@scape.station.center', name: 'Listener', role: 'viewer' },
] as const;
export const SEED_PROJECT = 'Seed Sessions';

if (process.env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
  console.error('Refusing to seed development accounts with NODE_ENV=production. Pass --force if you really mean it.');
  process.exit(1);
}

// Registration mode must not block seeding; nothing else about the config changes.
const cfg = loadConfig({ registration: 'open', logLevel: 'error' });
const app = await buildServer(cfg, { logger: false, background: false });
const { db } = app.scape;

async function call<T = Record<string, unknown>>(method: string, url: string, token: string | null, body?: unknown): Promise<{ status: number; body: T }> {
  const r = await app.inject({
    method: method as 'GET',
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: body as object | undefined,
  });
  return { status: r.statusCode, body: (r.body ? JSON.parse(r.body) : {}) as T };
}

const did: string[] = [];
const tokens: Record<string, { token: string; id: string }> = {};

try {
  for (const a of SEED_ACCOUNTS) {
    const exists = db.get<{ id: string }>('SELECT id FROM users WHERE email=?', a.email);
    const r = exists
      ? await call<{ token: string; user: { id: string } }>('POST', '/api/auth/login', null, { email: a.email, password: SEED_PASSWORD, device: 'seed' })
      : await call<{ token: string; user: { id: string } }>('POST', '/api/auth/register', null, { email: a.email, name: a.name, password: SEED_PASSWORD });
    if (r.status !== 200) {
      throw new Error(`${exists ? 'sign in' : 'register'} ${a.email} failed (${r.status}): ${JSON.stringify(r.body)}` +
        (exists ? ' — its password was changed from the documented default; leave it or delete the account.' : ''));
    }
    tokens[a.email] = { token: r.body.token, id: r.body.user.id };
    did.push(exists ? `kept    ${a.email}` : `created ${a.email}`);
  }

  const admin = tokens[SEED_ACCOUNTS[0].email];
  let project = db.listRecords('projects', "owner_id=? AND deleted_at IS NULL AND json_extract(data,'$.title')=?", admin.id, SEED_PROJECT)[0];
  if (!project) {
    const id = randomUUID();
    const r = await call<{ applied: string[]; rejected: unknown[] }>('POST', '/api/sync/push', admin.token, {
      ops: [{ opId: randomUUID(), table: 'projects', at: Date.now(), record: { id, title: SEED_PROJECT, artist: 'Scape', description: 'Demo project created by the development seed.' } }],
    });
    if (r.body.rejected?.length) throw new Error(`create project rejected: ${JSON.stringify(r.body.rejected)}`);
    project = db.getRecord('projects', id)!;
    did.push(`created project "${SEED_PROJECT}"`);
  } else {
    did.push(`kept    project "${SEED_PROJECT}"`);
  }

  for (const a of SEED_ACCOUNTS.slice(1)) {
    const who = tokens[a.email];
    const existing = db.listRecords('members', "project_id=? AND deleted_at IS NULL AND lower(json_extract(data,'$.email'))=?", project.id, a.email)[0];
    let memberId = existing?.id;
    if (!existing || existing.role !== a.role) {
      const r = await call<{ member: { id: string } }>('POST', '/api/members', admin.token, { projectId: project.id, email: a.email, role: a.role });
      if (r.status !== 200) throw new Error(`invite ${a.email} failed (${r.status}): ${JSON.stringify(r.body)}`);
      memberId = r.body.member.id;
      did.push(`invited ${a.email} as ${a.role}`);
    }
    const current = db.getRecord('members', memberId!);
    if (current && current.status !== 'active') {
      const r = await call('POST', `/api/members/${memberId}/respond`, who.token, { accept: true });
      if (r.status !== 200) throw new Error(`accept for ${a.email} failed (${r.status}): ${JSON.stringify(r.body)}`);
      did.push(`accepted ${a.email}`);
    } else {
      did.push(`kept    ${a.email} membership (${a.role})`);
    }
  }

  // Seeding sessions are not needed afterwards.
  for (const { token } of Object.values(tokens)) await call('POST', '/api/auth/logout', token);

  console.log(`Seeded ${cfg.dataDir}`);
  for (const line of did) console.log(`  ${line}`);
  console.log(`  password for every seed account: ${SEED_PASSWORD}`);
} catch (e) {
  console.error(`seed failed: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await app.close();
}
