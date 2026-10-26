FROM node:20-alpine
# ffmpeg is only needed to turn RTSP/RTMP camera feeds into browser-playable HLS
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
ENV NODE_ENV=production
EXPOSE 5000
CMD ["node", "server.js"]
