FROM node:22-bookworm-slim
WORKDIR /app
COPY M01/ /app/M01/
COPY services/ ./services/
ENV NODE_ENV=production PORT=4004 HOST=0.0.0.0 DATA_DIR=/app/M01
USER node
EXPOSE 4004
HEALTHCHECK --interval=5s --timeout=3s --retries=10 CMD ["node","-e","fetch('http://127.0.0.1:4004/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","services/mcp/server.mjs"]
