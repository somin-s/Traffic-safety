FROM node:22-bookworm-slim
WORKDIR /app
COPY services/package*.json ./services/
RUN npm --prefix services ci --omit=dev --ignore-scripts --no-fund --no-audit
COPY M01/ /app/M01/
COPY services/ ./services/
ENV NODE_ENV=production PORT=4001 HOST=0.0.0.0 DATA_DIR=/app/M01
USER node
EXPOSE 4001
HEALTHCHECK --interval=5s --timeout=3s --retries=10 CMD ["node","-e","fetch('http://127.0.0.1:4001/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","services/rainfall/server.mjs"]
