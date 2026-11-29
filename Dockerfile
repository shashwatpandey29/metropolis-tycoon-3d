FROM node:22-slim
WORKDIR /app

# Install workspace dependencies with clean Linux native binaries
COPY package.json package-lock.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json
RUN npm ci

# Copy source (node_modules/.next/dist excluded via .dockerignore)
COPY . .

# Build both authoritative server and Next.js client for same-origin WSS routing
ENV NEXT_PUBLIC_SOCKET_URL=""
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "gateway.mjs"]
