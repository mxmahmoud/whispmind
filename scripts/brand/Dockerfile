# Generates every icon and image of the brand from assets/brand, in a container.
#   docker build -f scripts/brand/Dockerfile --output type=local,dest=. .
# The files land at their final paths in the working tree; review and commit them.
FROM node:26-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS tools
RUN apt-get update \
 && apt-get install -y --no-install-recommends librsvg2-bin imagemagick icnsutils webp pngquant zopfli fonts-inter \
 && rm -rf /var/lib/apt/lists/*

FROM tools AS generate
WORKDIR /brand
COPY assets/brand/ ./
COPY scripts/brand/generate.sh scripts/brand/pack.mjs ./
RUN --network=none sh ./generate.sh /out

FROM scratch
COPY --from=generate /out/ /
