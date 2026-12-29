# Build context: the repository root (see service-map.yaml).

# Stage 1: build the SPA
# Node 24: React Router 8 needs Node >= 22.22, Vite 8 >= 22.12.
FROM node:24-alpine AS builder

# The release tag (vX.Y.Z), or the branch name on a branch build, shown in
# the user menu. Unset locally.
ARG VERSION
ENV VITE_VERSION=$VERSION

# Substituted with IDEAL_BASE_PATH when the container starts;
# see docker-entrypoint.d/40-base-path.sh.
ENV VITE_BASE_PATH=/__IDEAL_BASE_PATH__/

# odo's UI library is vendored under src/core, so the app builds alone.
WORKDIR /ui/ideal
COPY src/ui/ideal/package*.json ./
RUN npm ci

COPY src/ui/ideal/ ./
RUN npm run build

# Stage 2: serve with nginx
FROM nginx:alpine

# nginx config template and the startup script that renders it and places
# the app at IDEAL_BASE_PATH (default /ideal).
COPY src/ui/ideal/nginx.conf.template /etc/nginx/templates-ideal/default.conf.template
COPY --chmod=755 src/ui/ideal/docker-entrypoint.d/40-base-path.sh /docker-entrypoint.d/40-base-path.sh

# The pristine build stays root-owned; the startup script copies it into
# the served directory and substitutes the base path there.
COPY --from=builder /ui/ideal/dist /usr/share/nginx/html-dist

# Run as a non-root user.
RUN addgroup -g 1010 -S nginx-user && \
    adduser -S nginx-user -u 1010 -G nginx-user && \
    chown -R nginx-user:nginx-user /usr/share/nginx/html && \
    chown -R nginx-user:nginx-user /var/cache/nginx && \
    chown -R nginx-user:nginx-user /var/log/nginx && \
    chown -R nginx-user:nginx-user /etc/nginx/conf.d && \
    touch /var/run/nginx.pid && \
    chown -R nginx-user:nginx-user /var/run/nginx.pid

USER nginx-user

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
