# Generates every icon and image of the brand from assets/brand/*.svg, in a container.
#   docker build -f scripts/brand/Dockerfile --output type=local,dest=. .
# The files land at their final paths in the working tree; review and commit them.
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS tools
RUN apt-get update \
 && apt-get install -y --no-install-recommends librsvg2-bin imagemagick icnsutils fonts-inter \
 && rm -rf /var/lib/apt/lists/*

FROM tools AS generate
WORKDIR /brand
COPY assets/brand/ ./
COPY scripts/brand/generate.sh ./
RUN --network=none sh ./generate.sh /out

FROM scratch
COPY --from=generate /out/ /
