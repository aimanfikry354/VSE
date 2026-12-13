# VSE Sport Centre: the website (Vite build) and the API (Express) in one image.
# Express serves /api, /uploads and the built website from one port, so one Caddy rule is enough.

# --- 1. Build the website ---
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# --- 2. Run ---
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    TZ=Asia/Kuala_Lumpur
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
# server/ and scripts/ import shared code from src/ (constants, catalogue helpers)
COPY server ./server
COPY src ./src
COPY scripts ./scripts
COPY --from=build /app/dist ./dist
# Uploaded photos live in a volume; the folder must belong to the non-root user
RUN mkdir -p server/uploads && chown -R node:node server/uploads
USER node
EXPOSE 8101
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8101)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]
