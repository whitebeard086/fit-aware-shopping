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
COPY packages/ai-extraction/package.json ./packages/ai-extraction/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy full source
COPY . .

# Generate Prisma client (api depends on it)
RUN cd packages/db && pnpm exec prisma generate

# Build the API
RUN pnpm exec nx run api:build

# Stage 2: Runtime
FROM node:24-alpine

RUN corepack enable && corepack prepare pnpm@11.15.1 --activate

WORKDIR /app

# Copy workspace manifests for production install
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/db/package.json ./packages/db/
COPY packages/types/package.json ./packages/types/
COPY packages/measurements/package.json ./packages/measurements/
COPY packages/fit-engine/package.json ./packages/fit-engine/
COPY packages/extraction-core/package.json ./packages/extraction-core/
COPY packages/ai-extraction/package.json ./packages/ai-extraction/

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy built output from builder (webpack emits to apps/api/dist per webpack.config.js)
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/packages/db/src/generated ./packages/db/src/generated

EXPOSE 3000

CMD ["node", "apps/api/dist/main.js"]
