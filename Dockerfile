# ==========================================
# Stage 1: Build Frontend (Vite)
# ==========================================
FROM node:20-alpine AS client-builder
WORKDIR /app/client

COPY client/package*.json ./
RUN npm install

COPY client/ ./
RUN npm run build

# ==========================================
# Stage 2: Production Server
# ==========================================
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

# Install backend dependencies
COPY server/package*.json ./server/
WORKDIR /app/server
RUN npm install --omit=dev

# Copy backend source code
COPY server/ ./

# Copy built frontend assets from stage 1
COPY --from=client-builder /app/client/dist /app/client/dist

# Expose default Cloud Run port
EXPOSE 8080

CMD ["node", "index.js"]
