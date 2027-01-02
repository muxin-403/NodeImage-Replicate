# syntax=docker/dockerfile:1.7

FROM node:24-alpine AS web-build

WORKDIR /build/web

COPY web/package*.json ./
RUN npm ci

COPY public /build/public
COPY web/ ./
RUN npm run build


FROM node:24-alpine AS backend-deps

WORKDIR /build

RUN apk add --no-cache python3 make g++ sqlite sqlite-dev

COPY package*.json ./
RUN npm ci --omit=dev


FROM node:24-alpine AS runtime

WORKDIR /app

RUN apk add --no-cache libstdc++ \
    && mkdir -p uploads data

ENV NODE_ENV=production \
    PORT=7878 \
    WEB_DIST=/app/web/dist

COPY --from=backend-deps /build/node_modules ./node_modules
COPY package*.json server.js ./
COPY lib ./lib
COPY public ./public
COPY --from=web-build /build/web/dist ./web/dist

ARG APP_VERSION=""
ARG APP_REVISION=""
ENV APP_VERSION=$APP_VERSION \
    APP_REVISION=$APP_REVISION

RUN node --input-type=module -e 'import { readFile } from "node:fs/promises"; import { installedVersion } from "./lib/network.js"; installedVersion(JSON.parse(await readFile("./package.json", "utf8")).version, process.env.APP_VERSION);'

EXPOSE 7878
VOLUME ["/app/uploads", "/app/data"]

CMD ["node", "server.js"]
