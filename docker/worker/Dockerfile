# Stage 1: Build
FROM node:24-alpine AS builder

RUN corepack enable && corepack prepare pnpm@11.15.1 --activate

WORKDIR /app

# Copy workspace manifests
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY tsconfig.base.json ./
COPY nx.json ./
COPY eslint.config.mjs ./

# Copy package.json files for all workspace packages
COPY packages/types/package.json ./packages/types/
COPY packages/measurements/package.json ./packages/measurements/
COPY packages/fit-engine/package.json ./packages/fit-engine/
COPY packages/db/package.json ./packages/db/
COPY packages/extraction-core/package.json ./packages/extraction-core/
COPY packages/extraction/package.json ./packages/extraction/
COPY packages/ai-extraction/package.json ./packages/ai-extraction/
COPY apps/worker/package.json ./apps/worker/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy full source
COPY . .

# Generate Prisma client (worker depends on it)
RUN cd packages/db && pnpm exec prisma generate

# Build the worker (not the API)
RUN pnpm exec nx run worker:build

# Stage 2: Runtime
FROM node:24-alpine

RUN corepack enable && corepack prepare pnpm@11.15.1 --activate

# WR-3: run the worker as a dedicated non-root user so a compromised Chromium
# renderer cannot escalate to container root. Chromium still uses --no-sandbox
# (the minimal Alpine runtime lacks the namespaces the sandbox needs); this is
# an accepted, documented trade-off contained by the SSRF allow-list (CR-1).
RUN addgroup -S playwright && adduser -S playwright -G playwright

WORKDIR /app

# Copy workspace manifests for production install
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/db/package.json ./packages/db/
COPY packages/types/package.json ./packages/types/
COPY packages/measurements/package.json ./packages/measurements/
COPY packages/fit-engine/package.json ./packages/fit-engine/
COPY packages/extraction-core/package.json ./packages/extraction-core/
COPY packages/extraction/package.json ./packages/extraction/
COPY packages/ai-extraction/package.json ./packages/ai-extraction/
COPY apps/worker/package.json ./apps/worker/

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Install Playwright Chromium in the runtime stage (Pitfall 6) — the browser
# binaries are NOT carried across COPY --from=builder, so they MUST be
# installed here where `playwright` is present as a worker --prod dependency.
RUN pnpm exec playwright install --with-deps chromium

# redis-cli for the worker healthcheck (node:24-alpine lacks it)
RUN apk add --no-cache redis

# Copy built output from builder (webpack emits to apps/worker/dist per worker webpack.config.js)
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist
COPY --from=builder /app/packages/db/src/generated ./packages/db/src/generated

# Ensure the non-root user can read the app + the Chromium binaries installed above.
RUN chown -R playwright:playwright /app

# No EXPOSE — the worker is a headless ApplicationContext (no HTTP port).
# Chromium needs a writable HOME for its profile/cache as the non-root user.
ENV HOME=/home/playwright
USER playwright

CMD ["node", "apps/worker/dist/main.js"]
