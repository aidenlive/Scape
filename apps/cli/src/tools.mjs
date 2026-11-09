// MCP tool catalogue. Importing this module has no side effects; `run` is
// only called by the MCP server with an authenticated Client.
import * as ops from './ops.mjs';

const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const str = (description) => ({ type: 'string', description });

export const TOOLS = [
  {
    name: 'list_projects',
    title: 'List projects',
    description: 'List every project the signed-in user can see, newest first, with artist, owner and track count.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: read,
    run: (c) => ops.listProjects(c),
  },
  {
    name: 'list_tracks',
    title: 'List tracks',
    description: 'List tracks in one project (in track order) or across the library (recently changed first), with the current version and duration.',
    inputSchema: { type: 'object', properties: { projectId: str('Project id. Omit to list tracks across the library.') }, additionalProperties: false },
    annotations: read,
    run: (c, a) => ops.listTracks(c, a.projectId),
  },
  {
    name: 'get_track',
    title: 'Get track',
    description: 'Get one track: its versions with audio format, duration and size, the current version, and note counts.',
    inputSchema: { type: 'object', properties: { trackId: str('Track id.') }, required: ['trackId'], additionalProperties: false },
    annotations: read,
    run: (c, a) => ops.getTrack(c, a.trackId),
  },
  {
    name: 'list_notes',
    title: 'List notes',
    description: 'List the timestamped notes (comments) on a track, ordered by position in the song.',
    inputSchema: { type: 'object', properties: { trackId: str('Track id.') }, required: ['trackId'], additionalProperties: false },
    annotations: read,
    run: (c, a) => ops.listNotes(c, a.trackId),
  },
  {
    name: 'add_note',
    title: 'Add note',
    description: 'Add a note to a track as the signed-in user, optionally anchored to a time in seconds and a specific version.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: str('Track id.'),
        body: str('Note text.'),
        at: { type: 'number', minimum: 0, description: 'Position in seconds the note is anchored to.' },
        versionId: str('Version id the note refers to.'),
      },
      required: ['trackId', 'body'],
      additionalProperties: false,
    },
    annotations: write,
    run: (c, a) => ops.addNote(c, a),
  },
  {
    name: 'create_share_link',
    title: 'Create share link',
    description: 'Create a private share link for a project, track or collection and return its URL. Downloads are off unless allowDownload is true.',
    inputSchema: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['project', 'track', 'collection'] },
        targetId: str('Id of the project, track or collection.'),
        title: str('Link name, shown only to the owner.'),
        password: str('Require this password to open the link.'),
        expiresAt: { type: 'number', description: 'Expiry as epoch milliseconds.' },
        allowDownload: { type: 'boolean' },
        allowComments: { type: 'boolean' },
        showVersions: { type: 'boolean' },
        requireName: { type: 'boolean' },
        maxPlays: { type: 'integer', minimum: 1 },
      },
      required: ['targetType', 'targetId'],
      additionalProperties: false,
    },
    annotations: write,
    run: (c, a) => ops.createShare(c, a),
  },
  {
    name: 'list_share_links',
    title: 'List share links',
    description: 'List the signed-in user’s share links with URL, permissions, expiry and play count.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: read,
    run: (c) => ops.listLinks(c),
  },
  {
    name: 'get_analytics',
    title: 'Get listening analytics',
    description: 'Listening analytics (plays, unique listeners, completion, by day, by track, by link, recent listens) for the library, a project or a track. The user’s own plays are excluded.',
    inputSchema: {
      type: 'object',
      properties: { projectId: str('Limit to one project.'), trackId: str('Limit to one track.'), days: { type: 'integer', minimum: 1, maximum: 365 } },
      additionalProperties: false,
    },
    annotations: read,
    run: (c, a) => ops.analytics(c, a),
  },
  {
    name: 'export_project_url',
    title: 'Export project',
    description: 'Return a signed URL, valid for 30 minutes, that downloads a project as a ZIP of original files, notes and a scape.json manifest.',
    inputSchema: {
      type: 'object',
      properties: { projectId: str('Project id.'), allVersions: { type: 'boolean' }, includeStems: { type: 'boolean' } },
      required: ['projectId'],
      additionalProperties: false,
    },
    annotations: { ...read, idempotentHint: false },
    run: (c, a) => ops.exportUrl(c, a),
  },
];
