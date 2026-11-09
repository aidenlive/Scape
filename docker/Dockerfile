# syntax=docker/dockerfile:1.7
# Scape — self-hosted server + web app in one image.
#   docker build -f docker/Dockerfile -t ghcr.io/aidenlive/scape .
#   docker run -p 8080:8080 -v scape-data:/data scape

FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /src
# Manifests first for layer caching.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@aidenlive/scape-server..." --filter "@aidenlive/scape-web..." --filter "@aidenlive/scape-core"
COPY packages packages
COPY apps/server apps/server
COPY apps/web apps/web
RUN pnpm --filter @aidenlive/scape-web build && pnpm --filter @aidenlive/scape-server build
# Production-only server package (fastify + @fastify/static); @aidenlive/scape-core is bundled into dist.
RUN pnpm --filter @aidenlive/scape-server deploy --prod --legacy /out \
 && rm -rf /out/src /out/test /out/build.mjs /out/tsconfig.json

FROM node:22-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg tini ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 10001 scape \
 && useradd --system --uid 10001 --gid scape --home /app --shell /usr/sbin/nologin scape \
 && mkdir -p /data && chown scape:scape /data
WORKDIR /app
COPY --from=build --chown=scape:scape /out /app/server
COPY --from=build --chown=scape:scape /src/apps/web/dist /app/web
ENV NODE_ENV=production \
    PORT=8080 \
    SCAPE_HOST=0.0.0.0 \
    SCAPE_DATA_DIR=/data \
    SCAPE_WEB_DIR=/app/web \
    SCAPE_STEMS=off \
    NODE_NO_WARNINGS=1
USER scape
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/server/dist/index.js"]
