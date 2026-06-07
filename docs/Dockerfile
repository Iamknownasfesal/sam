# --- build stage ---------------------------------------------------------
FROM oven/bun:1.3 AS build
WORKDIR /app

# Pagefind (Starlight's search indexer) shells out to Node, which the bun image lacks. Without it
# the search index is silently skipped. Install Node here, in a cached layer ahead of the source.
RUN apt-get update && apt-get install -y --no-install-recommends nodejs npm && rm -rf /var/lib/apt/lists/*

# Manifests first for better layer caching.
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile || bun install

COPY . .
RUN bun run build

# --- run stage -----------------------------------------------------------
FROM nginx:1.27-alpine AS run
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
# nginx:alpine ships its own CMD; nothing else to do.
