import { EventEmitter } from 'node:events';
import { mergeSettings, uuid, type NotificationKind, type Notification } from '@aidenlive/scape-core';
import type { Config } from './config.ts';
import type { DB } from './db.ts';
import type { Storage } from './storage.ts';
import type { Media } from './media.ts';
import type { Access } from './access.ts';

export interface AppEvent {
  type: 'sync' | 'notification' | 'stem_progress';
  data?: unknown;
}

const KIND_SETTING: Partial<Record<NotificationKind, keyof ReturnType<typeof mergeSettings>['notifications']>> = {
  comment: 'comments',
  play: 'plays',
  share_opened: 'plays',
  download: 'downloads',
  member_invited: 'collaboration',
  member_joined: 'collaboration',
  version_added: 'collaboration',
  stems_ready: 'stems',
  stems_failed: 'stems',
};

export class Ctx {
  readonly bus = new EventEmitter();
  stemsAvailable = false;
  stemsWake: () => void = () => {};

  constructor(
    readonly cfg: Config,
    readonly db: DB,
    readonly storage: Storage,
    readonly media: Media,
    readonly access: Access,
  ) {
    this.bus.setMaxListeners(0);
  }

  emit(userId: string, ev: AppEvent) {
    this.bus.emit(`user:${userId}`, ev);
  }

  /** Tell every user who can see a project that they should pull. */
  emitProject(projectId: string | null, ownerId: string) {
    const users = new Set<string>([ownerId]);
    if (projectId) {
      const p = this.db.getRecord('projects', projectId);
      if (p) users.add(p.ownerId);
      for (const m of this.db.listRecords('members', "project_id=? AND deleted_at IS NULL AND json_extract(data,'$.status')='active'", projectId)) {
        if (m.userId) users.add(m.userId);
      }
    }
    for (const u of users) this.emit(u, { type: 'sync' });
  }

  settingsFor(userId: string) {
    const row = this.db.get<{ settings: string }>('SELECT settings FROM users WHERE id=?', userId);
    return mergeSettings(row ? JSON.parse(row.settings) : null);
  }

  /**
   * Create an in-app notification, honouring the recipient's preferences.
   * `dedupe` suppresses repeats with the same key inside `windowMs`.
   */
  notify(userId: string, kind: NotificationKind, n: { title: string; body?: string; href?: string | null; data?: Record<string, unknown>; dedupe?: string; windowMs?: number }) {
    const pref = KIND_SETTING[kind];
    if (pref && !this.settingsFor(userId).notifications[pref]) return;
    if (n.dedupe) {
      const since = Date.now() - (n.windowMs ?? 60 * 60 * 1000);
      if (this.db.get('SELECT 1 FROM notifications WHERE user_id=? AND dedupe=? AND created_at>?', userId, n.dedupe, since)) return;
    }
    const note: Notification = {
      id: uuid(), userId, kind, title: n.title, body: n.body ?? '', href: n.href ?? null, data: n.data ?? {}, readAt: null, createdAt: Date.now(),
    };
    this.db.run(
      'INSERT INTO notifications (id,user_id,kind,title,body,href,data,dedupe,read_at,created_at) VALUES (?,?,?,?,?,?,?,?,NULL,?)',
      note.id, userId, kind, note.title, note.body, note.href, JSON.stringify(note.data), n.dedupe ?? null, note.createdAt,
    );
    this.emit(userId, { type: 'notification', data: note });
  }
}
