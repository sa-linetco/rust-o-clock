#!/bin/sh
# Builds the Arch package from dist-appimage/*.deb inside an archlinux container.
# Run it with `docker compose run --rm package-arch` after `docker compose run --rm build`.
set -eu
version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' /app/package.json)
deb=/app/dist-appimage/rust-o-clock_${version}_amd64.deb
[ -f "$deb" ] || { echo "missing $deb, run the build service first" >&2; exit 1; }

# makepkg refuses to run as root.
useradd --create-home builder
work=/tmp/package
mkdir -p "$work"
cp /app/packaging/arch/PKGBUILD /app/LICENSE "$deb" "$work/"
chown -R builder "$work"
su builder -c "cd $work && RUST_O_CLOCK_VERSION=$version makepkg --nodeps --noconfirm"

# namcap checks the libraries against installed packages, so install the dependencies first.
# The install also proves that all dependencies exist in the Arch repositories.
pacman -Sy --noconfirm --needed namcap >/dev/null
pacman -U --noconfirm "$work"/rust-o-clock-"$version"-*.pkg.tar.zst >/dev/null
namcap "$work"/rust-o-clock-"$version"-*.pkg.tar.zst

cp "$work"/rust-o-clock-"$version"-*.pkg.tar.zst /app/dist-appimage/
# Owned by the host user, like the other build output
chown --reference=/app/package.json /app/dist-appimage/rust-o-clock-"$version"-*.pkg.tar.zst
