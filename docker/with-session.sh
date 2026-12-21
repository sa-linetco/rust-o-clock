#!/bin/sh
# Startet einen Befehl mit eigenem D-Bus und eigenem Schlüsselbund im Container.
# Der Schlüsselbund des Hosts ist dadurch nicht erreichbar und wird nicht gebraucht.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime-dev}"
mkdir -p "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"
exec dbus-run-session -- sh -c '
    printf container | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    exec "$@"' sh "$@"
