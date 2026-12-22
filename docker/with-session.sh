#!/bin/sh
# Runs a command with its own D-Bus and keyring inside the container.
# The host's keyring is neither reachable nor needed.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime-dev}"
mkdir -p "$XDG_RUNTIME_DIR" && chmod 700 "$XDG_RUNTIME_DIR"
exec dbus-run-session -- sh -c '
    printf container | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    exec "$@"' sh "$@"
