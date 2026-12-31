# Real Linux, Firefox and Chromium for the tests. Nothing here is part of the extension.
FROM node:22-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    firefox-esr chromium poppler-utils \
    fonts-liberation fonts-dejavu-core fonts-noto-core fonts-crosextra-caladea \
  && rm -rf /var/lib/apt/lists/*
# The Firefox tests make a certificate for their own local server.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
ENV CHROME=/usr/bin/chromium FIREFOX=/usr/bin/firefox-esr
RUN chown node:node /app
USER node
