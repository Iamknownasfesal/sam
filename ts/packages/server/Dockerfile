# Self-hosted SAM API + indexer (Bun + Elysia).
FROM oven/bun:1.3
WORKDIR /app

COPY package.json bun.lock* ./
COPY packages/sdk/package.json packages/sdk/
COPY packages/server/package.json packages/server/
COPY packages/web/package.json packages/web/
RUN bun install --frozen-lockfile || bun install

COPY . .

ENV NODE_ENV=production
ENV PORT=3001
ENV SAM_DB=/data/sam-indexer.sqlite
VOLUME /data
EXPOSE 3001

WORKDIR /app/packages/server
CMD ["bun", "src/index.ts"]
