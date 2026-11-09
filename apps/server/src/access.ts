import type { Role, Project, Track, Version } from '@aidenlive/scape-core';
import type { DB } from './db.ts';

export class Access {
  constructor(private db: DB) {}

  project(id: string): Project | undefined {
    return this.db.getRecord('projects', id);
  }

  projectRole(userId: string, projectId: string | null | undefined): Role | null {
    if (!projectId) return null;
    const p = this.project(projectId);
    if (!p || p.deletedAt) {
      // Owners can still see (and restore) their trashed projects.
      if (p && p.ownerId === userId) return 'owner';
      return null;
    }
    if (p.ownerId === userId) return 'owner';
    const m = this.db.get<{ data: string }>(
      "SELECT data FROM records WHERE tbl='members' AND project_id=? AND purged=0 AND deleted_at IS NULL AND json_extract(data,'$.userId')=? AND json_extract(data,'$.status')='active'",
      projectId, userId,
    );
    return m ? (JSON.parse(m.data).role as Role) : null;
  }

  /** Project ids the user can see: owned + active memberships. */
  projectIds(userId: string): string[] {
    const owned = this.db.all<{ id: string }>("SELECT id FROM records WHERE tbl='projects' AND owner_id=? AND purged=0", userId).map((r) => r.id);
    const member = this.db.all<{ project_id: string }>(
      "SELECT project_id FROM records WHERE tbl='members' AND purged=0 AND deleted_at IS NULL AND json_extract(data,'$.userId')=? AND json_extract(data,'$.status')='active'",
      userId,
    ).map((r) => r.project_id);
    return [...new Set([...owned, ...member])];
  }

  track(id: string): Track | undefined {
    return this.db.getRecord('tracks', id);
  }

  version(id: string): Version | undefined {
    return this.db.getRecord('versions', id);
  }

  trackRole(userId: string, trackId: string): Role | null {
    const t = this.track(trackId);
    return t ? this.projectRole(userId, t.projectId) : null;
  }

  versionRole(userId: string, versionId: string): Role | null {
    const v = this.version(versionId);
    return v ? this.trackRole(userId, v.trackId) : null;
  }

  /** May this user read the given blob? (owner, or referenced from a visible record) */
  canReadBlob(userId: string, blobId: string): boolean {
    const b = this.db.get<{ owner_id: string; parent_id: string | null }>('SELECT owner_id, parent_id FROM blobs WHERE id=?', blobId);
    if (!b) return false;
    if (b.owner_id === userId) return true;
    const rootId = b.parent_id ?? blobId;
    const refs = this.db.all<{ project_id: string | null; owner_id: string; tbl: string }>('SELECT project_id, owner_id, tbl FROM blob_refs WHERE blob_id=?', rootId);
    for (const r of refs) {
      if (r.owner_id === userId) return true;
      if (r.project_id && this.projectRole(userId, r.project_id)) return true;
      if (r.tbl === 'users') return true; // avatars are visible to anyone who can see the user
    }
    return false;
  }
}
