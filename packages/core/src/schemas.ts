/**
 * JSON Schemas (OpenAPI 3.1 dialect) for every body and response named in
 * routes.ts. They mirror the TypeScript types in models.ts and api.ts; the
 * server end-to-end test validates live responses against the required keys.
 */
type S = Record<string, unknown>;

const str: S = { type: 'string' };
const strN: S = { type: ['string', 'null'] };
const num: S = { type: 'number' };
const numN: S = { type: ['number', 'null'] };
const int: S = { type: 'integer' };
const bool: S = { type: 'boolean' };
const ref = (name: string): S => ({ $ref: `#/components/schemas/${name}` });
const arr = (items: S): S => ({ type: 'array', items });
const obj = (properties: Record<string, S>, required: string[] = Object.keys(properties)): S => ({ type: 'object', properties, required });
const env = (key: string, schema: string): S => obj({ [key]: ref(schema) });

const base = { id: str, createdAt: int, updatedAt: int, deletedAt: numN, rev: int };

export const SCHEMAS: Record<string, S> = {
  // ---------------------------------------------------------------- records
  User: obj({ id: str, email: str, name: str, avatarBlobId: strN, isAdmin: bool, createdAt: int }),
  PublicUser: obj({ id: str, name: str, avatarBlobId: strN }),
  AudioInfo: obj({ codec: strN, container: strN, sampleRate: numN, channels: numN, bitDepth: numN, bitrate: numN, duration: num, lossless: bool }),
  Folder: obj({ ...base, ownerId: str, parentId: strN, name: str, position: num }),
  Project: obj({ ...base, ownerId: str, folderId: strN, title: str, artist: str, description: str, artworkBlobId: strN, color: str, releaseDate: numN, pinned: bool, position: num }),
  Track: obj({ ...base, projectId: str, ownerId: str, title: str, position: num, bpm: numN, musicalKey: strN, tags: arr(str), notes: str, currentVersionId: strN, starred: bool, artworkBlobId: strN }),
  Version: obj({ ...base, trackId: str, ownerId: str, label: str, blobId: strN, filename: str, mime: str, size: int, audio: ref('AudioInfo'), peaks: arr(num), trimStart: num, trimEnd: numN, notes: str, source: { enum: ['upload', 'recording', 'mixdown', 'edit', 'stem'] }, parentVersionId: strN }),
  Collection: obj({ ...base, ownerId: str, kind: { enum: ['collection', 'playlist'] }, title: str, description: str, artworkBlobId: strN, color: str, position: num }),
  CollectionItem: obj({ ...base, collectionId: str, trackId: str, versionId: strN, position: num }),
  Comment: obj({ ...base, trackId: str, versionId: strN, authorId: strN, authorName: str, body: str, at: numN, atEnd: numN, resolved: bool, shareLinkId: strN }),
  Member: obj({ ...base, projectId: str, userId: strN, email: str, role: { enum: ['editor', 'commenter', 'viewer'] }, status: { enum: ['pending', 'active'] }, invitedBy: str }),
  ShareLink: obj({ ...base, ownerId: str, token: str, targetType: { enum: ['project', 'track', 'collection'] }, targetId: str, title: str, allowDownload: bool, allowComments: bool, showVersions: bool, showNotes: bool, hasPassword: bool, expiresAt: numN, maxPlays: numN, playCount: int, revoked: bool, requireName: bool }),
  StemJob: obj({ ...base, versionId: str, ownerId: str, model: str, twoStems: strN, status: { enum: ['queued', 'running', 'done', 'failed', 'canceled'] }, progress: num, error: strN }),
  Stem: obj({ ...base, jobId: str, versionId: str, ownerId: str, name: str, blobId: str, size: int, duration: num, peaks: arr(num) }),
  Notification: obj({ id: str, userId: str, kind: str, title: str, body: str, href: strN, data: { type: 'object' }, readAt: numN, createdAt: int }),
  Settings: { type: 'object', description: 'See packages/core/src/settings.ts; unknown keys are ignored and missing keys take defaults.', additionalProperties: true },

  // ---------------------------------------------------------------- server & auth
  ServerInfo: obj({ name: { const: 'scape' }, version: str, apiVersion: int, registration: { enum: ['open', 'invite', 'closed'] }, features: obj({ ffmpeg: bool, stems: bool, stemModels: arr(str), maxUploadBytes: int }), needsSetup: bool }),
  Health: obj({ ok: bool, rev: int }),
  RegisterRequest: obj({ email: str, name: str, password: { type: 'string', minLength: 10 }, inviteCode: str }, ['email', 'name', 'password']),
  LoginRequest: obj({ email: str, password: str, device: str }, ['email', 'password']),
  AuthResponse: obj({ token: str, user: ref('User') }),
  MeResponse: obj({ user: ref('User'), settings: ref('Settings') }),
  UpdateMeRequest: obj({ name: str, email: str, avatarBlobId: strN }, []),
  UserEnvelope: env('user', 'User'),
  SettingsEnvelope: env('settings', 'Settings'),
  PasswordRequest: obj({ password: str }),
  ChangePasswordRequest: obj({ current: str, next: { type: 'string', minLength: 10 } }),
  SessionList: arr(obj({ id: str, device: str, createdAt: int, lastSeenAt: int, current: bool })),
  Usage: obj({ bytes: int, counts: { type: 'object', additionalProperties: int } }),
  AdminUserList: arr({ allOf: [ref('User'), obj({ bytes: int })] }),
  AdminUpdateUserRequest: obj({ isAdmin: bool }),
  InviteCodeList: arr(obj({ code: str, createdAt: int, expiresAt: numN, usedBy: strN, usedAt: numN })),
  CreateInviteRequest: obj({ days: int }, []),
  InviteCode: obj({ code: str }),

  // ---------------------------------------------------------------- sync
  SyncOp: obj({ opId: str, table: { enum: ['folders', 'projects', 'tracks', 'versions', 'collections', 'collectionItems', 'comments'] }, record: { type: 'object', required: ['id'] }, at: int }),
  SyncPushRequest: obj({ ops: { type: 'array', maxItems: 500, items: ref('SyncOp') } }),
  SyncPushResult: obj({ applied: arr(str), rejected: arr(obj({ opId: str, reason: str })), rev: int }),
  SyncPullResult: obj({ rev: int, more: bool, changes: { type: 'object', description: 'Records by table name; purged records arrive as { id, purged: 1 }.', additionalProperties: arr({ type: 'object' }) }, users: arr(ref('PublicUser')) }),
  SyncIds: obj({ rev: int, ids: { type: 'object', additionalProperties: arr(str) } }),

  // ---------------------------------------------------------------- uploads & audio
  CreateUploadRequest: obj({ filename: str, size: int, mime: str, kind: { enum: ['audio', 'image'] } }, ['filename', 'size']),
  UploadSession: obj({ uploadId: str, blobId: str, chunkSize: int, received: int }, ['uploadId', 'blobId', 'received']),
  UploadProgress: obj({ received: int }),
  CompleteUploadRequest: obj({ audio: ref('AudioInfo'), peaks: arr(num) }, []),
  UploadResponse: obj({ blobId: str, size: int, sha256: str, mime: str, audio: { oneOf: [ref('AudioInfo'), { type: 'null' }] }, peaks: { type: ['array', 'null'], items: num }, artworkBlobId: { type: ['string', 'null'] } }),
  StreamUrlRequest: obj({ blobId: str, versionId: str, quality: { enum: ['lossless', 'high', 'aac', 'original'] } }, []),
  StreamUrlResponse: obj({ url: str, expiresAt: int, rendition: { enum: ['original', 'playback', 'high', 'aac'] } }),
  DownloadUrlRequest: obj({ versionId: str, stemId: str, listenerKey: str }, []),
  DownloadUrlResponse: obj({ url: str, filename: str }),
  UrlResponse: obj({ url: str }),

  // ---------------------------------------------------------------- sharing
  ShareCreateRequest: obj({ targetType: { enum: ['project', 'track', 'collection'] }, targetId: str, title: str, allowDownload: bool, allowComments: bool, showVersions: bool, showNotes: bool, password: strN, expiresAt: numN, maxPlays: numN, requireName: bool }, ['targetType', 'targetId']),
  ShareUpdateRequest: obj({ title: str, allowDownload: bool, allowComments: bool, showVersions: bool, showNotes: bool, password: strN, expiresAt: numN, maxPlays: numN, requireName: bool, revoked: bool }, []),
  ShareLinkEnvelope: env('link', 'ShareLink'),
  ShareView: obj({
    link: obj({ title: str, targetType: str, allowDownload: bool, allowComments: bool, showVersions: bool, showNotes: bool, requireName: bool, expiresAt: numN }),
    owner: ref('PublicUser'), title: str, artist: str, description: str, artworkBlobId: strN, color: str,
    tracks: arr(obj({ id: str, title: str, bpm: numN, musicalKey: strN, artworkBlobId: strN, currentVersionId: strN, versions: arr(obj({ id: str, label: str, duration: num, peaks: arr(num), audio: ref('AudioInfo'), createdAt: int, trimStart: num, trimEnd: numN, filename: str, size: int })) })),
    comments: arr(ref('Comment')),
  }),
  ShareSession: obj({ session: str }),
  ListenerRequest: obj({ listenerKey: str, name: str }, []),
  GuestCommentRequest: obj({ name: str, body: str, at: numN, atEnd: numN, trackId: str, versionId: strN }, ['name', 'body', 'trackId']),
  CommentEnvelope: env('comment', 'Comment'),
  PlayReport: obj({ id: { type: 'string', format: 'uuid' }, versionId: str, seconds: num, completed: bool, listenerKey: str, name: str }, ['id', 'versionId', 'seconds']),

  // ---------------------------------------------------------------- collaboration
  InviteRequest: obj({ projectId: str, email: str, role: { enum: ['editor', 'commenter', 'viewer'] } }),
  MemberRoleRequest: obj({ role: { enum: ['editor', 'commenter', 'viewer'] } }),
  MemberEnvelope: obj({ member: ref('Member'), registered: bool }, ['member']),
  RespondRequest: obj({ accept: bool }),
  PendingInviteList: arr(obj({ member: ref('Member'), project: obj({ id: str, title: str, artist: str, color: str }), inviterName: str, trackCount: int })),

  // ---------------------------------------------------------------- analytics & notifications
  AnalyticsSummary: obj({
    totalPlays: int, uniqueListeners: int, totalSeconds: int, completionRate: num, downloads: int,
    byDay: arr(obj({ day: str, plays: int })),
    byTrack: arr(obj({ trackId: str, title: str, plays: int, listeners: int, avgPercent: num })),
    byLink: arr(obj({ linkId: str, title: str, plays: int, listeners: int, opens: int })),
    recent: arr(obj({ trackId: str, title: str, listenerName: strN, via: strN, seconds: int, completed: bool, at: int })),
  }),
  PlayCounts: { type: 'object', additionalProperties: int },
  NotificationList: obj({ items: arr(ref('Notification')), unread: int }),
  MarkReadRequest: obj({ ids: arr(str), all: bool }, []),

  // ---------------------------------------------------------------- library, export, stems
  PurgeRequest: obj({ table: { enum: ['folders', 'projects', 'tracks', 'versions', 'collections'] }, id: str }),
  PurgeCount: obj({ purged: int }),
  ExportRequest: obj({ projectId: str, allVersions: bool, includeStems: bool }, []),
  StemJobRequest: obj({ versionId: str, model: { enum: ['htdemucs', 'htdemucs_ft', 'htdemucs_6s', 'mdx_extra'] }, twoStems: strN }, ['versionId']),
  StemJobEnvelope: env('job', 'StemJob'),
};
