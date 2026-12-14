# syntax=docker/dockerfile:1

ARG NODE_IMAGE=node:22.24.0-alpine3.25@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
# Respaldo para node-gyp si bcrypt, sharp o sqlite3 no traen binario precompilado para musl.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
# tar, node-gyp y prebuild-install solo se usan al instalar; borrarlos los saca del escaneo.
RUN npm ci --omit=dev \
 && find /app/node_modules \( -path '*/node_modules/tar' -o -path '*/node_modules/node-gyp' -o -path '*/node_modules/prebuild-install' \) -prune -exec rm -rf {} + \
 && npm cache clean --force

FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# npm, corepack y yarn no se usan al ejecutar; quitarlos saca sus dependencias del escaneo.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
# Puntos de montaje de volúmenes (fotos y SQLite fuera de compose) con dueño node.
RUN mkdir -p data uploads && chown node:node data uploads
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health > /dev/null || exit 1
CMD ["node", "src/server.js"]
