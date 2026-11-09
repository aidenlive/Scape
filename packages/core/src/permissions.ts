import type { Role } from './models.ts';

export type Capability =
  | 'view'
  | 'download'
  | 'comment'
  | 'edit'
  | 'upload'
  | 'share'
  | 'manageMembers'
  | 'delete';

const MATRIX: Record<Role, Capability[]> = {
  owner: ['view', 'download', 'comment', 'edit', 'upload', 'share', 'manageMembers', 'delete'],
  editor: ['view', 'download', 'comment', 'edit', 'upload', 'share'],
  commenter: ['view', 'download', 'comment'],
  viewer: ['view'],
};

export function can(role: Role | null | undefined, cap: Capability): boolean {
  if (!role) return false;
  return MATRIX[role].includes(cap);
}

export const ROLE_LABELS: Record<Role, { label: string; description: string }> = {
  owner: { label: 'Owner', description: 'Full control, including deleting the project.' },
  editor: { label: 'Editor', description: 'Upload versions, edit metadata and create share links.' },
  commenter: { label: 'Commenter', description: 'Listen, download and leave timestamped notes.' },
  viewer: { label: 'Listener', description: 'Listen only.' },
};

export const ROLE_RANK: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 };
