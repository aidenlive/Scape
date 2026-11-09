import type { FastifyInstance } from 'fastify';
import { can, uuid, type Member, type InviteRequest } from '@aidenlive/scape-core';
import type { Ctx } from '../context.ts';
import { bad, forbidden, notFound, requireUser, str } from '../http.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['editor', 'commenter', 'viewer'] as const;

export function memberRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, access } = ctx;

  const scope = (m: Member) => ({ ownerId: m.invitedBy, projectId: m.projectId, parentId: m.projectId });

  app.post('/api/members', async (req) => {
    const user = requireUser(req);
    const b = (req.body ?? {}) as Partial<InviteRequest>;
    const projectId = str(b.projectId, 'projectId');
    const email = str(b.email, 'email', { max: 254 }).toLowerCase();
    const role = ROLES.includes(b.role as never) ? b.role! : 'viewer';
    if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
    const myRole = access.projectRole(user.id, projectId);
    if (!can(myRole, 'manageMembers') && !(myRole === 'editor' && role !== 'editor')) throw forbidden('You cannot invite people to this project.');
    const project = db.getRecord('projects', projectId)!;
    const invitee = db.get<{ id: string; email: string }>('SELECT id, email FROM users WHERE email=?', email);
    if (invitee?.id === project.ownerId) throw bad('That person owns this project.');
    const existing = db.listRecords('members', "project_id=? AND deleted_at IS NULL AND lower(json_extract(data,'$.email'))=?", projectId, email)[0];
    const now = Date.now();
    const m: Member = existing
      ? { ...existing, role, updatedAt: now }
      : { id: uuid(), projectId, userId: invitee?.id ?? null, email, role, status: 'pending', invitedBy: user.id, createdAt: now, updatedAt: now, deletedAt: null, rev: 0 };
    const saved = db.tx(() => db.putRecord('members', m, scope(m)));
    if (invitee && !existing) {
      ctx.notify(invitee.id, 'member_invited', {
        title: `${user.name} invited you to “${project.title}”`,
        body: `As ${role === 'viewer' ? 'a listener' : `an ${role}`}. Accept to add it to your library.`,
        href: '/invites', data: { memberId: m.id, projectId },
      });
      ctx.emit(invitee.id, { type: 'sync' });
    }
    ctx.emitProject(projectId, project.ownerId);
    return { member: saved, registered: !!invitee };
  });

  app.patch('/api/members/:id', async (req) => {
    const user = requireUser(req);
    const m = db.getRecord('members', (req.params as { id: string }).id);
    if (!m || m.deletedAt) throw notFound();
    if (!can(access.projectRole(user.id, m.projectId), 'manageMembers')) throw forbidden();
    const role = (req.body as { role?: string })?.role;
    if (!ROLES.includes(role as never)) throw bad('Unknown role.');
    const saved = db.tx(() => db.putRecord('members', { ...m, role: role as Member['role'], updatedAt: Date.now() }, scope(m)));
    ctx.emitProject(m.projectId, m.invitedBy);
    if (m.userId) ctx.emit(m.userId, { type: 'sync' });
    return { member: saved };
  });

  app.delete('/api/members/:id', async (req) => {
    const user = requireUser(req);
    const m = db.getRecord('members', (req.params as { id: string }).id);
    if (!m) throw notFound();
    const self = m.userId === user.id;
    if (!self && !can(access.projectRole(user.id, m.projectId), 'manageMembers')) throw forbidden();
    db.tx(() => db.putRecord('members', { ...m, deletedAt: Date.now(), updatedAt: Date.now() }, scope(m)));
    ctx.emitProject(m.projectId, m.invitedBy);
    if (m.userId) ctx.emit(m.userId, { type: 'sync', data: { prune: true } });
    return { ok: true };
  });

  /** Invitee accepts or declines a pending invitation. */
  app.post('/api/members/:id/respond', async (req) => {
    const user = requireUser(req);
    const m = db.getRecord('members', (req.params as { id: string }).id);
    if (!m || m.deletedAt || (m.userId !== user.id && m.email.toLowerCase() !== user.email.toLowerCase())) throw notFound('Invitation not found.');
    const accept = !!(req.body as { accept?: boolean })?.accept;
    const now = Date.now();
    const project = db.getRecord('projects', m.projectId);
    db.tx(() => {
      if (accept) {
        db.putRecord('members', { ...m, userId: user.id, status: 'active', updatedAt: now }, scope(m));
        // The new member's sync cursor predates these records: bump them.
        db.touchProject(m.projectId);
      } else {
        db.putRecord('members', { ...m, deletedAt: now, updatedAt: now }, scope(m));
      }
    });
    if (accept && project) {
      ctx.notify(m.invitedBy, 'member_joined', { title: `${user.name} joined “${project.title}”`, href: `/project/${project.id}`, data: { projectId: project.id } });
      if (project.ownerId !== m.invitedBy) ctx.notify(project.ownerId, 'member_joined', { title: `${user.name} joined “${project.title}”`, href: `/project/${project.id}` });
    }
    ctx.emitProject(m.projectId, m.invitedBy);
    ctx.emit(user.id, { type: 'sync' });
    return { ok: true };
  });

  /** Pending invitations for the current user, with enough context to decide. */
  app.get('/api/invites', async (req) => {
    const user = requireUser(req);
    const rows = db.listRecords('members', "deleted_at IS NULL AND json_extract(data,'$.status')='pending' AND (json_extract(data,'$.userId')=? OR lower(json_extract(data,'$.email'))=?)", user.id, user.email.toLowerCase());
    return rows.map((m) => {
      const p = db.getRecord('projects', m.projectId);
      const inviter = db.get<{ name: string }>('SELECT name FROM users WHERE id=?', m.invitedBy);
      const trackCount = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM records WHERE tbl='tracks' AND project_id=? AND deleted_at IS NULL AND purged=0", m.projectId)!.n;
      return { member: m, project: p ? { id: p.id, title: p.title, artist: p.artist, color: p.color } : null, inviterName: inviter?.name ?? 'Someone', trackCount };
    }).filter((x) => x.project);
  });
}
