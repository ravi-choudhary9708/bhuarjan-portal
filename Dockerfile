FROM node:24-alpine

WORKDIR /app

# Install root, client, and server dependencies
COPY package.json package-lock.json ./
COPY client/package.json client/package-lock.json ./client/
COPY server/package.json server/package-lock.json ./server/

RUN npm --prefix client ci --no-audit --no-fund \
  && npm --prefix server ci --omit=dev --omit=optional --no-audit --no-fund

# Copy source and build frontend bundle
COPY client ./client
COPY server ./server
COPY uploads/.gitkeep ./uploads/.gitkeep

RUN npm --prefix client run build \
  && rm -rf client/node_modules

ENV NODE_ENV=production
ENV PORT=5000
ENV HOST=0.0.0.0
ENV BHUARJAN_DB_PATH=/data/bhuarjan.db
ENV BHUARJAN_UPLOADS_DIR=/data/uploads

RUN mkdir -p /data/uploads
VOLUME ["/data"]

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/src/index.js"]
