# The Rust image matches CI's (.github/workflows/ci.yml): bump them
# together.
FROM rust:1.99-bookworm AS build-stage

WORKDIR /build

COPY src/rust/ideal/ ideal/

WORKDIR /build/ideal

RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/ideal/target \
    cargo build --release && \
    cp target/release/ideal /usr/local/bin/ideal

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libssl3 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1010 appuser

COPY --from=build-stage /usr/local/bin/ideal /usr/local/bin/ideal

USER appuser
WORKDIR /app

ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/ideal"]
