/** HTTP API contract (request/response shapes) shared by server and clients. */
import type {
  AudioInfo, Collection, Comment, Notification, Project, PublicUser, ShareLink, ShareTargetType, Stem,
  Track, User, Version, Folder, Member, Role, StemModel,
} from './models.ts';
import type { Settings } from './settings.ts';

export const API_VERSION = 1;
export const CLIENT_HEADER = 'x-scape-client';

export interface ServerInfo {
  name: 'scape';
  version: string;
  apiVersion: number;
  registration: 'open' | 'invite' | 'closed';
  features: {
    ffmpeg: boolean;
    stems: boolean;
    stemModels: StemModel[];
    maxUploadBytes: number;
  };
  needsSetup: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface SessionInfo {
  id: string;
  device: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
}

export interface UploadResponse {
  blobId: string;
  size: number;
  sha256: string;
  mime: string;
  audio: AudioInfo | null;
  peaks: number[] | null;
  /** Cover art found inside the audio file, stored as an image blob. */
  artworkBlobId: string | null;
}

export interface StreamUrlResponse {
  url: string;
  expiresAt: number;
  /** Which rendition the URL serves. */
  rendition: 'original' | 'playback' | 'high' | 'aac';
}

export interface ShareCreateRequest {
  targetType: ShareTargetType;
  targetId: string;
  title?: string;
  allowDownload?: boolean;
  allowComments?: boolean;
  showVersions?: boolean;
  showNotes?: boolean;
  password?: string | null;
  expiresAt?: number | null;
  maxPlays?: number | null;
  requireName?: boolean;
}

export type ShareUpdateRequest = Partial<ShareCreateRequest> & { revoked?: boolean };

export interface PublicVersion {
  id: string;
  label: string;
  duration: number;
  peaks: number[];
  audio: AudioInfo;
  createdAt: number;
  trimStart: number;
  trimEnd: number | null;
  filename: string;
  size: number;
}

export interface PublicTrack {
  id: string;
  title: string;
  bpm: number | null;
  musicalKey: string | null;
  artworkBlobId: string | null;
  currentVersionId: string | null;
  versions: PublicVersion[];
}

export interface ShareView {
  link: {
    title: string;
    targetType: ShareTargetType;
    allowDownload: boolean;
    allowComments: boolean;
    showVersions: boolean;
    showNotes: boolean;
    requireName: boolean;
    expiresAt: number | null;
  };
  owner: PublicUser;
  title: string;
  artist: string;
  description: string;
  artworkBlobId: string | null;
  color: string;
  tracks: PublicTrack[];
  comments: Comment[];
}

export interface ShareLockedResponse {
  locked: true;
  title: string;
  owner: PublicUser;
}

export interface AnalyticsSummary {
  totalPlays: number;
  uniqueListeners: number;
  totalSeconds: number;
  completionRate: number;
  downloads: number;
  byDay: { day: string; plays: number }[];
  byTrack: { trackId: string; title: string; plays: number; listeners: number; avgPercent: number }[];
  byLink: { linkId: string; title: string; plays: number; listeners: number; opens: number }[];
  recent: { trackId: string; title: string; listenerName: string | null; via: string | null; seconds: number; completed: boolean; at: number }[];
}

export interface InviteRequest {
  projectId: string;
  email: string;
  role: Exclude<Role, 'owner'>;
}

export interface StemJobRequest {
  versionId: string;
  model?: StemModel;
  twoStems?: string | null;
}

export interface MeResponse {
  user: User;
  settings: Settings;
}

export interface ApiError {
  error: string;
  message: string;
}

export type {
  Collection, Comment, Notification, Project, PublicUser, ShareLink, Stem, Track, User, Version, Folder, Member,
};
