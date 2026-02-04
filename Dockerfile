# Multi-stage build for production-ready Docker image

# Stage 1: Build frontend
FROM node:18-alpine AS frontend-builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.json ./
COPY vite.config.ts ./

# Install dependencies
RUN npm ci

# Copy frontend source
COPY index.html ./
COPY index.tsx ./
COPY App.tsx ./
COPY types.ts ./
COPY utils ./utils

# Build frontend
RUN npm run build

# Stage 2: Build backend
FROM node:18-alpine AS backend-builder

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY tsconfig.server.json ./

# Install dependencies
RUN npm ci

# Copy backend source
COPY src/server ./src/server
COPY src/settings ./src/settings
COPY src/supabase ./src/supabase
COPY src/ingest ./src/ingest
COPY src/cli ./src/cli
COPY src/utils ./src/utils
COPY types.ts ./

# Build backend
RUN npm run build:server

# Stage 3: Production image
FROM node:18-alpine

WORKDIR /app

# Install production dependencies only
COPY package*.json ./
RUN npm ci --only=production

# Copy built frontend from stage 1
COPY --from=frontend-builder /app/dist ./dist

# Copy built backend from stage 2
COPY --from=backend-builder /app/dist/server ./dist/server

# Copy necessary runtime files
COPY src/server ./src/server
COPY src/settings ./src/settings
COPY src/supabase ./src/supabase
COPY src/ingest ./src/ingest
COPY src/utils ./src/utils
COPY types.ts ./

# Create data directory for SQLite
RUN mkdir -p /app/data && chown -R node:node /app/data

# Use non-root user
USER node

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/api/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Start server
CMD ["npm", "run", "server"]
