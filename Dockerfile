FROM node:26-alpine

# wqy-zenhei has the Chinese characters for the upper-air graph.
RUN apk add --no-cache ffmpeg font-wqy-zenhei

ENV NODE_ENV=production CACHE_DIR=/cache XDG_CACHE_HOME=/tmp
WORKDIR /app
# Runs the yarn in this repository, because the Node image has none.
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/releases .yarn/releases
RUN node .yarn/releases/yarn-*.cjs workspaces focus --production \
  && node .yarn/releases/yarn-*.cjs cache clean --all
COPY migrations ./migrations
COPY scripts ./scripts
COPY src ./src
RUN mkdir /cache && chown node:node /cache
USER node

HEALTHCHECK --interval=60s --timeout=5s --start-period=60s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-8081}/health" || exit 1
CMD ["node", "src/index.js"]
