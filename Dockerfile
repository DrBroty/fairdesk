# Fairdesk: build the web app + Bun server (API, help articles, requests)
FROM oven/bun:1.4.5-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
RUN bun install --frozen-lockfile
COPY . .
# commit for the build number (optional build arg)
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
RUN bun run build

FROM oven/bun:1.4.5-alpine
WORKDIR /app
COPY --from=build /app /app
# ENV from the build stage does not carry over: without this /api/health shows "unknown"
ARG GIT_SHA=unknown
ENV NODE_ENV=production PORT=3300 GIT_SHA=$GIT_SHA
EXPOSE 3300
USER bun
CMD ["bun", "apps/server/src/main.ts"]
