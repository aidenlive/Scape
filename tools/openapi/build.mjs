// Generates api/openapi.yaml from the route table and schemas in packages/core.
// Usage: node --experimental-strip-types tools/openapi/build.mjs [--check]
import { stringify } from 'yaml';
import { OPERATIONS, openapiPath } from '../../packages/core/src/routes.ts';
import { SCHEMAS } from '../../packages/core/src/schemas.ts';
import { done, emit, header, readJson } from '../lib/gen.mjs';

const station = readJson('station.json');

const AUTH = {
  none: [],
  session: [{ bearer: [] }],
  admin: [{ bearer: [] }],
  signed: [{ signedToken: [] }],
  share: [{}, { shareSession: [] }],
};

function responseFor(kind) {
  const ok = (content) => ({ 200: { description: 'OK', ...(content ? { content } : {}) } });
  if (kind === 'ok') return ok({ 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } });
  if (kind === 'binary') return { ...ok({ 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } }), 206: { description: 'Partial content (Range request)' } };
  if (kind === 'zip') return ok({ 'application/zip': { schema: { type: 'string', format: 'binary' } } });
  if (kind === 'event-stream') return ok({ 'text/event-stream': { schema: { type: 'string' } } });
  return ok({ 'application/json': { schema: { $ref: `#/components/schemas/${kind}` } } });
}

const paths = {};
const usedTags = [];
for (const op of OPERATIONS) {
  const p = openapiPath(op.path);
  const params = [...op.path.matchAll(/:([A-Za-z]+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
  for (const [name, type] of Object.entries(op.query ?? {})) params.push({ name, in: 'query', required: false, schema: { type } });
  const o = {
    operationId: op.id,
    summary: op.summary,
    tags: [op.tag],
    security: AUTH[op.auth],
    ...(params.length ? { parameters: params } : {}),
  };
  if (op.body) {
    o.requestBody = op.body === 'binary'
      ? { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } }
      : { required: true, content: { 'application/json': { schema: { $ref: `#/components/schemas/${op.body}` } } } };
  }
  o.responses = {
    ...responseFor(op.response),
    ...(op.auth !== 'none' ? { 401: { $ref: '#/components/responses/Error' }, 403: { $ref: '#/components/responses/Error' } } : {}),
    400: { $ref: '#/components/responses/Error' },
  };
  if (op.auth === 'admin') o.description = 'Requires an administrator.';
  (paths[p] ??= {})[op.method] = o;
  if (!usedTags.includes(op.tag)) usedTags.push(op.tag);
}

// Every named schema must exist.
for (const op of OPERATIONS) {
  for (const n of [op.body, op.response]) {
    if (n && !['binary', 'zip', 'event-stream', 'ok'].includes(n) && !SCHEMAS[n]) {
      console.error(`${op.id}: unknown schema ${n}`);
      process.exit(1);
    }
  }
}

const doc = {
  openapi: '3.1.0',
  info: {
    title: `${station.name} API`,
    version: station.version,
    summary: station.purpose,
    license: { name: 'AGPL-3.0-or-later', identifier: 'AGPL-3.0-or-later' },
  },
  servers: [{ url: 'http://localhost:8080', description: 'Local development' }],
  tags: usedTags.map((t) => ({ name: t })),
  paths,
  components: {
    securitySchemes: {
      bearer: { type: 'http', scheme: 'bearer', description: 'Session token from /api/auth/login' },
      signedToken: { type: 'apiKey', in: 'query', name: 't', description: 'Signed, expiring token issued by a *-url endpoint' },
      shareSession: { type: 'apiKey', in: 'header', name: 'x-share-session', description: 'Only for password-protected links; from /api/s/{token}/unlock' },
    },
    responses: {
      Error: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' }, message: { type: 'string' } }, required: ['error', 'message'] },
      ...SCHEMAS,
    },
  },
};

const out = 'api/openapi.yaml';
emit(out, header(out, 'tools/openapi/build.mjs') + stringify(doc, { lineWidth: 0, aliasDuplicateObjects: false }));
done('openapi');
