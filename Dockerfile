# Entwicklungsumgebung: enthält Toolchains und Systembibliotheken, keinen Quellcode.
FROM node:26-bookworm-slim AS node

FROM rust:1.100-bookworm AS tauri-driver
RUN cargo install tauri-driver --locked

FROM rust:1.100-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
        libwebkit2gtk-4.1-dev \
        libayatana-appindicator3-dev \
        librsvg2-dev \
        libxdo-dev \
        libssl-dev \
        patchelf \
        file \
        xdg-utils \
        fonts-dejavu-core \
        adwaita-icon-theme \
        locales \
        dbus \
        gnome-keyring \
        webkit2gtk-driver \
        xvfb \
        openbox \
        xauth \
    && sed -i 's/^# *\(de_DE.UTF-8\|en_US.UTF-8\)/\1/' /etc/locale.gen && locale-gen \
    && rm -rf /var/lib/apt/lists/*

COPY --from=tauri-driver /usr/local/cargo/bin/tauri-driver /usr/local/bin/tauri-driver
COPY docker/with-session.sh /usr/local/bin/with-session
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && rustup component add rustfmt clippy

# Gleiche UID/GID wie auf dem Host, damit erzeugte Dateien nicht root gehören.
ARG UID=1000
ARG GID=1000
RUN groupadd --non-unique --gid "$GID" dev \
    && useradd --non-unique --uid "$UID" --gid "$GID" --create-home dev \
    && mkdir -p /app/node_modules /cache/cargo /cache/target /home/dev/.cache /home/dev/.npm /home/dev/.local/share \
    && chown -R "$UID:$GID" /app /cache /home/dev

ENV CARGO_HOME=/cache/cargo \
    CARGO_TARGET_DIR=/cache/target \
    APPIMAGE_EXTRACT_AND_RUN=1

USER dev
WORKDIR /app
