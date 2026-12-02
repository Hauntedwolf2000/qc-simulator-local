# QC Simulator on a hosted server: Node + the Chromium that matches playwright-core 1.65.2
FROM mcr.microsoft.com/playwright:v1.65.2-noble

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .

# cloud mode: password login, projects arrive by ZIP upload or GitHub link, data kept in /data (mount a disk there)
ENV NODE_ENV=production QC_CLOUD=1 QC_DATA=/data PORT=10000
RUN mkdir -p /data

EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||10000)+'/healthz',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "server.js", "--no-open"]
