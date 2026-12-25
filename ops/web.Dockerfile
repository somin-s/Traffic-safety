FROM node:22-bookworm-slim AS build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app/web
COPY M01/ /app/M01/
COPY --from=build /app/web/build ./build
COPY --from=build /app/web/package.json ./
COPY --from=build /app/web/node_modules ./node_modules
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DATA_DIR=/app/M01
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --retries=10 CMD ["node","-e","fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","build"]
