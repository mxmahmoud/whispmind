# The recorder of the README's clips: a browser, ffmpeg, the WebP tools and the Inter font. See README.md.
# The browser and playwright-core are those of the screenshots: the digest here, the one in screenshots/run.sh and the version
# in screenshots/package.json move together. Built from the folder scripts/.
FROM mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg=7:6.1.1-3ubuntu5 webp=1.3.2-0.4build3 fonts-inter=4.0+ds-1 \
  && rm -rf /var/lib/apt/lists/*
# The app asks for the system's font: here that is Inter.
COPY demos/fonts.conf /etc/fonts/local.conf
RUN fc-cache -f
WORKDIR /work
COPY screenshots/package.json screenshots/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
