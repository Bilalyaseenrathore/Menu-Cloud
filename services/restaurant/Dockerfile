FROM node:22-bookworm-slim AS build

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY services/auth/package.json services/auth/package.json
COPY services/restaurant/package.json services/restaurant/package.json
COPY services/menu/package.json services/menu/package.json
RUN npm ci

COPY . .
RUN npx prisma generate --schema=services/restaurant/prisma/schema.prisma
RUN npm run build --workspace @menucloud/restaurant

FROM node:22-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY services/auth/package.json services/auth/package.json
COPY services/restaurant/package.json services/restaurant/package.json
COPY services/menu/package.json services/menu/package.json
RUN npm ci --omit=dev

COPY --from=build /app/services/restaurant/dist services/restaurant/dist
COPY --from=build /app/services/restaurant/generated services/restaurant/generated

USER node
EXPOSE 3002
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3002/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"
CMD ["node", "services/restaurant/dist/server.js"]

