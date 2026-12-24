# Server skor, statistik, dan dashboard. Tanpa dependensi npm; game-nya sendiri di-hosting terpisah.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 DB_PATH=/data/scores.db
# package.json menandai berkas .ts sebagai modul ES.
COPY package.json ./
COPY server/*.ts server/
COPY server/assets server/assets
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/server.ts"]
