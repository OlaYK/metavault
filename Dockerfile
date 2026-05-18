FROM node:20-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=10000 \
    METAVAULT_DATA_DIR=/tmp/metavault-data \
    METAVAULT_TMP_DIR=/tmp/metavault-tmp

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    ffmpeg \
    libimage-exiftool-perl \
    poppler-utils \
  && rm -rf /var/lib/apt/lists/*

COPY backend/package.json ./backend/package.json
WORKDIR /app/backend
RUN npm install --omit=dev

WORKDIR /app
COPY backend ./backend
COPY frontend ./frontend

WORKDIR /app/backend
EXPOSE 10000

CMD ["npm", "start"]
