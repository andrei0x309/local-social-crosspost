FROM oven/bun:1.4.3 AS build

WORKDIR /workspace
COPY . .
RUN bun install --frozen-lockfile
RUN bun run build

FROM node:22-alpine

ENV NODE_ENV=production
ENV APP_DATA_DIR=/data
WORKDIR /app
COPY --from=build /workspace/apps/selfhost/.output ./
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "/app/server/index.mjs"]
