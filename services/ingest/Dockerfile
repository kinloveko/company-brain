# syntax=docker/dockerfile:1

# ── build stage: full deps + tsc → dist ───────────────────────────────────────
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ── runtime stage: production deps + compiled dist only ───────────────────────
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
EXPOSE 3000
# Default command runs the webhook server. The worker reuses this same image
# with an overridden command: node dist/queue/worker.js
# (gcal poller, if ever used: node dist/jobs/gcal-poll.js)
# Config comes from the container ENVIRONMENT only — no .env is copied in.
CMD ["node", "dist/index.js"]
