FROM node:20-bookworm-slim AS builder

WORKDIR /workspace
COPY shared ./shared
COPY backend/package*.json ./backend/
COPY backend/prisma ./backend/prisma

WORKDIR /workspace/backend
RUN npm ci
RUN npx prisma generate

COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

FROM node:20-bookworm-slim AS runner

# Install Chromium and Unicode fonts (including Devanagari & Telugu) for Playwright PDF rendering
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-noto-core \
    fonts-noto-extra \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /workspace/backend
COPY --from=builder /workspace/backend/package*.json ./
COPY --from=builder /workspace/backend/node_modules ./node_modules
COPY --from=builder /workspace/backend/dist ./dist
COPY --from=builder /workspace/backend/prisma ./prisma
COPY --from=builder /workspace/backend/src/db/migrations ./dist/backend/src/db/migrations

RUN mkdir -p /workspace/backend/storage-private && chown -R node:node /workspace/backend
USER node

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:4000/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "npx prisma migrate deploy && node dist/backend/src/server.js"]
