FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/package.json
COPY services/auth/package.json services/auth/package.json
COPY services/restaurant/package.json services/restaurant/package.json
COPY services/menu/package.json services/menu/package.json
RUN npm ci

COPY . .
RUN npm run build --workspace @menucloud/frontend

FROM nginx:1.29-alpine AS production
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1/ || exit 1

