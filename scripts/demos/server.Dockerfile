# The server the clips are filmed on: Whispmind as it is, with a clock that starts on a spring morning (libfaketime),
# so that the dates in the clips don't depend on the day of the recording. libfaketime stands here without a version: Alpine
# keeps only the latest one of a package, so a pinned one would soon be missing.
ARG APP
FROM ${APP}
USER root
RUN apk add --no-cache libfaketime
USER node
ENV LD_PRELOAD=/usr/lib/faketime/libfaketime.so.1
