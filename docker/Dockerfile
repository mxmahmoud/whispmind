# syntax=docker/dockerfile:1
# Single Whispmind image: Fastify API + built web interface. Data in /data.
# The tag names the Node release, which the desktop app ships too: moving it moves NODE_VERSION and NODE_SHA256 in
# apps/desktop/scripts/prepare-local-server.mjs (apps/server/test/node-version.test.ts fails until they match).

FROM node:26.15.0-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS build
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
# Node 25+ no longer ships corepack: pnpm is installed with npm, at the version package.json names.
RUN npm install -g --ignore-scripts "$(node -p "require('./package.json').packageManager")"
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build \
 && pnpm --filter @whispmind/server deploy --prod --legacy /out \
 && rm -rf /out/src /out/test /out/build.mjs /out/drizzle.config.ts /out/tsconfig.json /out/dist \
 && cp -r apps/server/dist apps/server/migrations CHANGELOG.md changelog /out/ \
 && cp -r apps/web/dist /out/web \
 && sed 's/\r$//' docker/entrypoint.sh > /out/entrypoint.sh

FROM node:26.15.0-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS runtime
ARG VERSION=dev
LABEL org.opencontainers.image.title="Whispmind" \
      org.opencontainers.image.description="Open-source, self-hosted notes app with databases" \
      org.opencontainers.image.source="https://github.com/mxmahmoud/whispmind" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production \
    WHISPMIND_VERSION=${VERSION} \
    PORT=3000 \
    DATA_DIR=/data \
    WEB_DIR=/app/web
WORKDIR /app
# Text of attached PDFs (poppler) and OCR of images and scans (tesseract, French and English), for search.
RUN apk upgrade --no-cache \
 && apk add --no-cache poppler-utils tesseract-ocr tesseract-ocr-data-fra tesseract-ocr-data-eng \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /out /app
COPY LICENSE /app/LICENSE
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]
CMD ["node", "dist/index.js"]
