import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { SyncTable, SyncRecordMap } from '@aidenlive/scape-core';

export type Row = Record<string, unknown>;

const MIGRATIONS: string[] = [
  /* 1 — initial schema */ `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_blob_id TEXT,
    is_admin INTEGER NOT NULL DEFAULT 0,
    settings TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    device TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE invites (
    code TEXT PRIMARY KEY,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    used_by TEXT,
    used_at INTEGER
  );
  CREATE TABLE records (
    tbl TEXT NOT NULL,
    id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    project_id TEXT,
    parent_id TEXT,
    rev INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    purged INTEGER NOT NULL DEFAULT 0,
    data TEXT NOT NULL,
    PRIMARY KEY (tbl, id)
  );
  CREATE INDEX records_rev ON records(rev);
  CREATE INDEX records_project ON records(tbl, project_id);
  CREATE INDEX records_parent ON records(tbl, parent_id);
  CREATE INDEX records_owner ON records(tbl, owner_id);
  CREATE TABLE ops (op_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE blobs (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    parent_id TEXT,
    rendition TEXT,
    filename TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    sha256 TEXT,
    path TEXT NOT NULL,
    wrapped_key TEXT NOT NULL,
    audio TEXT,
    peaks TEXT,
    status TEXT NOT NULL DEFAULT 'ready',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX blobs_owner ON blobs(owner_id);
  CREATE INDEX blobs_parent ON blobs(parent_id, rendition);
  CREATE TABLE blob_refs (
    blob_id TEXT NOT NULL,
    tbl TEXT NOT NULL,
    record_id TEXT NOT NULL,
    project_id TEXT,
    owner_id TEXT NOT NULL,
    PRIMARY KEY (blob_id, tbl, record_id)
  );
  CREATE INDEX blob_refs_record ON blob_refs(tbl, record_id);
  CREATE TABLE uploads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    blob_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    received INTEGER NOT NULL DEFAULT 0,
    kind TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE share_secrets (link_id TEXT PRIMARY KEY, password_hash TEXT);
  CREATE TABLE share_opens (
    id TEXT PRIMARY KEY, link_id TEXT NOT NULL, owner_id TEXT NOT NULL, listener_key TEXT NOT NULL,
    listener_name TEXT, at INTEGER NOT NULL
  );
  CREATE INDEX share_opens_link ON share_opens(link_id, at);
  CREATE TABLE plays (
    id TEXT PRIMARY KEY,
    version_id TEXT NOT NULL,
    track_id TEXT NOT NULL,
    project_id TEXT,
    owner_id TEXT NOT NULL,
    share_link_id TEXT,
    listener_key TEXT NOT NULL,
    listener_name TEXT,
    user_id TEXT,
    seconds REAL NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    counted INTEGER NOT NULL DEFAULT 0,
    client TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX plays_owner ON plays(owner_id, created_at);
  CREATE INDEX plays_track ON plays(track_id, created_at);
  CREATE TABLE downloads (
    id TEXT PRIMARY KEY, version_id TEXT NOT NULL, track_id TEXT NOT NULL, owner_id TEXT NOT NULL,
    share_link_id TEXT, listener_key TEXT NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX downloads_owner ON downloads(owner_id, at);
  CREATE TABLE notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    href TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    dedupe TEXT,
    read_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX notifications_user ON notifications(user_id, created_at);
  CREATE INDEX notifications_dedupe ON notifications(user_id, dedupe, created_at);
  `,
  /* 2 — embedded cover art found in uploaded audio */ `
  ALTER TABLE blobs ADD COLUMN artwork_blob_id TEXT;
  ALTER TABLE blobs ADD COLUMN art_checked INTEGER NOT NULL DEFAULT 0;
  `
];

export class DB {
  readonly sql: DatabaseSync;
  private cache = new Map<string, StatementSync>();

  constructor(path: string) {
    this.sql = new DatabaseSync(path);
    this.sql.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  private migrate() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    const cur = Number((this.sql.prepare("SELECT value FROM meta WHERE key='schema'").get() as Row | undefined)?.value ?? 0);
    for (let i = cur; i < MIGRATIONS.length; i++) {
      this.tx(() => {
        this.sql.exec(MIGRATIONS[i]);
        this.sql.prepare("INSERT INTO meta(key,value) VALUES('schema',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(i + 1));
      });
    }
    if (!this.get("SELECT value FROM meta WHERE key='rev'")) this.run("INSERT INTO meta(key,value) VALUES('rev','0')");
  }

  stmt(q: string): StatementSync {
    let s = this.cache.get(q);
    if (!s) { s = this.sql.prepare(q); this.cache.set(q, s); }
    return s;
  }

  get<T = Row>(q: string, ...params: unknown[]): T | undefined {
    return this.stmt(q).get(...(params as never[])) as T | undefined;
  }

  all<T = Row>(q: string, ...params: unknown[]): T[] {
    return this.stmt(q).all(...(params as never[])) as T[];
  }

  run(q: string, ...params: unknown[]) {
    return this.stmt(q).run(...(params as never[]));
  }

  private depth = 0;
  tx<T>(fn: () => T): T {
    if (this.depth > 0) { this.depth++; try { return fn(); } finally { this.depth--; } }
    this.depth++;
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.sql.exec('COMMIT');
      return r;
    } catch (e) {
      this.sql.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
    }
  }

  nextRev(): number {
    const r = this.get<{ value: string }>("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key='rev' RETURNING value");
    return Number(r!.value);
  }

  currentRev(): number {
    return Number(this.get<{ value: string }>("SELECT value FROM meta WHERE key='rev'")!.value);
  }

  // ------------------------------------------------------------- records ---
  getRecord<T extends SyncTable>(tbl: T, id: string): SyncRecordMap[T] | undefined {
    const row = this.get<{ data: string; purged: number }>('SELECT data, purged FROM records WHERE tbl=? AND id=?', tbl, id);
    if (!row || row.purged) return undefined;
    return JSON.parse(row.data);
  }

  /** Insert or replace a record. Scope columns drive access control and lookups. */
  putRecord<T extends SyncTable>(tbl: T, rec: SyncRecordMap[T], scope: { ownerId: string; projectId: string | null; parentId: string | null }): SyncRecordMap[T] {
    const rev = this.nextRev();
    const out = { ...rec, rev } as SyncRecordMap[T];
    this.run(
      `INSERT INTO records (tbl,id,owner_id,project_id,parent_id,rev,updated_at,deleted_at,purged,data)
       VALUES (?,?,?,?,?,?,?,?,0,?)
       ON CONFLICT(tbl,id) DO UPDATE SET owner_id=excluded.owner_id, project_id=excluded.project_id,
         parent_id=excluded.parent_id, rev=excluded.rev, updated_at=excluded.updated_at,
         deleted_at=excluded.deleted_at, purged=0, data=excluded.data`,
      tbl, rec.id, scope.ownerId, scope.projectId, scope.parentId, rev, rec.updatedAt, rec.deletedAt ?? null, JSON.stringify(out),
    );
    return out;
  }

  /** Permanently remove a record; a purged tombstone tells clients to drop it. */
  purgeRecord(tbl: SyncTable, id: string) {
    const rev = this.nextRev();
    this.run("UPDATE records SET purged=1, rev=?, data=json_object('id', id, 'purged', 1) WHERE tbl=? AND id=?", rev, tbl, id);
    this.run('DELETE FROM blob_refs WHERE tbl=? AND record_id=?', tbl, id);
  }

  /** Bump revs so every client in scope re-pulls these records (e.g. new member). */
  touchProject(projectId: string) {
    const rows = this.all<{ tbl: string; id: string }>('SELECT tbl, id FROM records WHERE project_id=? AND purged=0', projectId);
    for (const r of rows) {
      const rev = this.nextRev();
      this.run("UPDATE records SET rev=?, data=json_set(data,'$.rev',?) WHERE tbl=? AND id=?", rev, rev, r.tbl, r.id);
    }
  }

  listRecords<T extends SyncTable>(tbl: T, where: string, ...params: unknown[]): SyncRecordMap[T][] {
    return this.all<{ data: string }>(`SELECT data FROM records WHERE tbl=? AND purged=0 AND ${where}`, tbl, ...params)
      .map((r) => JSON.parse(r.data));
  }
}
