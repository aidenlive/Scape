import type { FastifyInstance } from 'fastify';
import { mergeSettings, uuid, type AuthResponse, type ServerInfo, type SessionInfo, SYNC_TABLES } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { hashPassword, randomToken, sha256, verifyPassword } from '../crypto.ts';
import { HttpError, bad, clientName, forbidden, notFound, rateLimit, requireUser, str, toUser, type UserRow } from '../http.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SERVER_VERSION = '1.0.0';

export function stemModels(ctx: Ctx) {
  return ctx.stemsAvailable ? (['htdemucs', 'htdemucs_ft', 'htdemucs_6s', 'mdx_extra'] as const).slice() : [];
}

export function authRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  const userCount = () => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users')!.n;

  app.get('/api/info', async (): Promise<ServerInfo> => ({
    name: 'scape',
    version: SERVER_VERSION,
    apiVersion: 1,
    registration: ctx.cfg.registration,
    features: {
      ffmpeg: ctx.media.available,
      stems: ctx.stemsAvailable,
      stemModels: stemModels(ctx) as ServerInfo['features']['stemModels'],
      maxUploadBytes: ctx.cfg.maxUploadBytes,
    },
    needsSetup: userCount() === 0,
  }));

  function createSession(userId: string, device: string): string {
    const token = randomToken(32);
    const now = Date.now();
    db.run(
      'INSERT INTO sessions (id,user_id,token_hash,device,created_at,last_seen_at,expires_at) VALUES (?,?,?,?,?,?,?)',
      uuid(), userId, sha256(token), device.slice(0, 120), now, now, now + ctx.cfg.sessionDays * 86400_000,
    );
    return token;
  }

  app.post('/api/auth/register', async (req): Promise<AuthResponse> => {
    rateLimit(req, 'register', 10, 60 * 60_000);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = str(b.email, 'email', { max: 254 }).toLowerCase();
    const name = str(b.name, 'name', { min: 1, max: 80 });
    const password = typeof b.password === 'string' ? b.password : '';
    if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
    if (password.length < 10) throw bad('Use at least 10 characters for your password.');
    if (password.length > 1024) throw bad('Password is too long.');
    const first = userCount() === 0;
    let inviteCode: string | null = null;
    if (!first) {
      if (ctx.cfg.registration === 'closed') throw forbidden('Registration is closed on this server.');
      if (ctx.cfg.registration === 'invite') {
        inviteCode = str(b.inviteCode, 'inviteCode', { optional: true });
        const inv = inviteCode && db.get<{ used_by: string | null; expires_at: number | null }>('SELECT used_by, expires_at FROM invites WHERE code=?', inviteCode);
        // Being invited to a project also counts as an invitation to the server.
        const projectInvite = db.get("SELECT 1 FROM records WHERE tbl='members' AND purged=0 AND deleted_at IS NULL AND lower(json_extract(data,'$.email'))=?", email);
        if (!projectInvite && (!inv || inv.used_by || (inv.expires_at && inv.expires_at < Date.now()))) {
          throw forbidden('A valid invite code is required to join this server.');
        }
      }
    }
    if (db.get('SELECT 1 FROM users WHERE email=?', email)) throw new HttpError(409, 'email_taken', 'An account with this email already exists.');
    const id = uuid();
    const now = Date.now();
    const hash = await hashPassword(password);
    db.tx(() => {
      db.run(
        'INSERT INTO users (id,email,name,password_hash,is_admin,settings,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
        id, email, name, hash, first ? 1 : 0, '{}', now, now,
      );
      if (inviteCode) db.run('UPDATE invites SET used_by=?, used_at=? WHERE code=?', id, now, inviteCode);
      // Link pending project invitations addressed to this email.
      for (const m of db.listRecords('members', "deleted_at IS NULL AND lower(json_extract(data,'$.email'))=? AND json_extract(data,'$.userId') IS NULL", email)) {
        db.putRecord('members', { ...m, userId: id, updatedAt: now }, { ownerId: m.invitedBy, projectId: m.projectId, parentId: m.projectId });
        const p = db.getRecord('projects', m.projectId);
        if (p) ctx.notify(id, 'member_invited', { title: `You're invited to “${p.title}”`, body: 'Accept to start listening and collaborating.', href: `/invites`, data: { memberId: m.id, projectId: p.id } });
      }
    });
    const user = toUser(db.get<UserRow>('SELECT * FROM users WHERE id=?', id)!);
    return { token: createSession(id, clientName(req)), user };
  });

  app.post('/api/auth/login', async (req): Promise<AuthResponse> => {
    rateLimit(req, 'login', 20, 15 * 60_000);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const email = str(b.email, 'email').toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    const u = db.get<UserRow>('SELECT * FROM users WHERE email=?', email);
    const ok = await verifyPassword(password, u?.password_hash);
    if (!u || !ok) throw new HttpError(401, 'invalid_credentials', 'That email and password do not match.');
    return { token: createSession(u.id, typeof b.device === 'string' ? b.device : clientName(req)), user: toUser(u) };
  });

  app.post('/api/auth/logout', async (req) => {
    if (req.sessionId) db.run('DELETE FROM sessions WHERE id=?', req.sessionId);
    return { ok: true };
  });

  app.get('/api/me', async (req) => {
    const user = requireUser(req);
    return { user, settings: ctx.settingsFor(user.id) };
  });

  app.patch('/api/me', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const now = Date.now();
    if (b.name !== undefined) db.run('UPDATE users SET name=?, updated_at=? WHERE id=?', str(b.name, 'name', { min: 1, max: 80 }), now, user.id);
    if (b.email !== undefined) {
      const email = str(b.email, 'email', { max: 254 }).toLowerCase();
      if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
      const other = db.get<{ id: string }>('SELECT id FROM users WHERE email=?', email);
      if (other && other.id !== user.id) throw new HttpError(409, 'email_taken', 'That email is already in use.');
      db.run('UPDATE users SET email=?, updated_at=? WHERE id=?', email, now, user.id);
    }
    if (b.avatarBlobId !== undefined) {
      const blobId = b.avatarBlobId === null ? null : str(b.avatarBlobId, 'avatarBlobId');
      if (blobId) {
        const blob = ctx.storage.get(blobId);
        if (!blob || blob.owner_id !== user.id) throw bad('Unknown image.');
        db.run('INSERT OR IGNORE INTO blob_refs (blob_id,tbl,record_id,project_id,owner_id) VALUES (?,?,?,?,?)', blobId, 'users', user.id, null, user.id);
      }
      db.run("DELETE FROM blob_refs WHERE tbl='users' AND record_id=? AND blob_id IS NOT ?", user.id, blobId);
      db.run('UPDATE users SET avatar_blob_id=?, updated_at=? WHERE id=?', blobId, now, user.id);
    }
    return { user: toUser(db.get<UserRow>('SELECT * FROM users WHERE id=?', user.id)!) };
  });

  app.put('/api/me/settings', async (req) => {
    const user = requireUser(req);
    const merged = mergeSettings({ ...ctx.settingsFor(user.id), ...((req.body ?? {}) as object) } as never);
    db.run('UPDATE users SET settings=?, updated_at=? WHERE id=?', JSON.stringify(merged), Date.now(), user.id);
    ctx.emit(user.id, { type: 'sync', data: { settings: true } });
    return { settings: merged };
  });

  app.post('/api/me/password', async (req) => {
    const user = requireUser(req);
    rateLimit(req, 'password', 10, 15 * 60_000);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const u = db.get<UserRow>('SELECT * FROM users WHERE id=?', user.id)!;
    if (!(await verifyPassword(String(b.current ?? ''), u.password_hash))) throw new HttpError(401, 'invalid_credentials', 'Your current password is incorrect.');
    const next = String(b.next ?? '');
    if (next.length < 10) throw bad('Use at least 10 characters for your password.');
    db.run('UPDATE users SET password_hash=?, updated_at=? WHERE id=?', await hashPassword(next), Date.now(), user.id);
    db.run('DELETE FROM sessions WHERE user_id=? AND id<>?', user.id, req.sessionId);
    return { ok: true };
  });

  app.get('/api/me/sessions', async (req): Promise<SessionInfo[]> => {
    const user = requireUser(req);
    return db.all<{ id: string; device: string; created_at: number; last_seen_at: number }>(
      'SELECT id, device, created_at, last_seen_at FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen_at DESC', user.id, Date.now(),
    ).map((s) => ({ id: s.id, device: s.device, createdAt: s.created_at, lastSeenAt: s.last_seen_at, current: s.id === req.sessionId }));
  });

  app.delete('/api/me/sessions/:id', async (req) => {
    const user = requireUser(req);
    db.run('DELETE FROM sessions WHERE id=? AND user_id=?', (req.params as { id: string }).id, user.id);
    return { ok: true };
  });

  app.get('/api/me/usage', async (req) => {
    const user = requireUser(req);
    const bytes = await ctx.storage.diskUsage(user.id);
    const counts: Record<string, number> = {};
    for (const t of ['projects', 'tracks', 'versions', 'collections'] as const) {
      counts[t] = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM records WHERE tbl=? AND owner_id=? AND purged=0 AND deleted_at IS NULL', t, user.id)!.n;
    }
    return { bytes, counts };
  });

  app.delete('/api/me', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const u = db.get<UserRow>('SELECT * FROM users WHERE id=?', user.id)!;
    if (!(await verifyPassword(String(b.password ?? ''), u.password_hash))) throw new HttpError(401, 'invalid_credentials', 'Password is incorrect.');
    await deleteUser(ctx, user.id);
    return { ok: true };
  });

  // ------------------------------------------------------------- admin ---
  const requireAdmin = (req: Parameters<typeof requireUser>[0]) => {
    const u = requireUser(req);
    if (!u.isAdmin) throw forbidden('Administrator access required.');
    return u;
  };

  app.get('/api/admin/users', async (req) => {
    requireAdmin(req);
    return db.all<UserRow>('SELECT * FROM users ORDER BY created_at').map((r) => ({
      ...toUser(r),
      bytes: db.get<{ s: number }>("SELECT COALESCE(SUM(size),0) AS s FROM blobs WHERE owner_id=?", r.id)!.s,
    }));
  });

  app.patch('/api/admin/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const id = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (typeof b.isAdmin === 'boolean') {
      if (id === admin.id && !b.isAdmin) throw bad('You cannot remove your own admin role.');
      db.run('UPDATE users SET is_admin=? WHERE id=?', b.isAdmin ? 1 : 0, id);
    }
    return { ok: true };
  });

  app.delete('/api/admin/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const id = (req.params as { id: string }).id;
    if (id === admin.id) throw bad('Delete your own account from Settings instead.');
    if (!db.get('SELECT 1 FROM users WHERE id=?', id)) throw notFound();
    await deleteUser(ctx, id);
    return { ok: true };
  });

  app.get('/api/admin/invites', async (req) => {
    requireAdmin(req);
    return db.all('SELECT code, created_at AS createdAt, expires_at AS expiresAt, used_by AS usedBy, used_at AS usedAt FROM invites ORDER BY created_at DESC');
  });

  app.post('/api/admin/invites', async (req) => {
    const admin = requireAdmin(req);
    const b = (req.body ?? {}) as { days?: number };
    const code = randomToken(9);
    db.run('INSERT INTO invites (code, created_by, created_at, expires_at) VALUES (?,?,?,?)', code, admin.id, Date.now(), b.days ? Date.now() + b.days * 86400_000 : null);
    return { code };
  });

  app.delete('/api/admin/invites/:code', async (req) => {
    requireAdmin(req);
    db.run('DELETE FROM invites WHERE code=?', (req.params as { code: string }).code);
    return { ok: true };
  });
}

export async function deleteUser(ctx: Ctx, userId: string) {
  const { db } = ctx;
  const blobs = db.all<{ id: string }>('SELECT id FROM blobs WHERE owner_id=? AND parent_id IS NULL', userId);
  db.tx(() => {
    for (const tbl of SYNC_TABLES) {
      for (const r of db.all<{ id: string }>('SELECT id FROM records WHERE tbl=? AND owner_id=? AND purged=0', tbl, userId)) db.purgeRecord(tbl, r.id);
    }
    for (const m of db.listRecords('members', "json_extract(data,'$.userId')=?", userId)) db.purgeRecord('members', m.id);
    for (const t of ['plays', 'downloads']) db.run(`DELETE FROM ${t} WHERE owner_id=?`, userId);
    db.run('DELETE FROM share_opens WHERE owner_id=?', userId);
    db.run('DELETE FROM notifications WHERE user_id=?', userId);
    db.run('DELETE FROM sessions WHERE user_id=?', userId);
    db.run('DELETE FROM uploads WHERE user_id=?', userId);
    db.run('DELETE FROM users WHERE id=?', userId);
  });
  for (const b of blobs) await ctx.storage.remove(b.id);
}
