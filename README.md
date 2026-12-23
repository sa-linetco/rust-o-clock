<img src="src-tauri/icons/128x128.png" alt="" width="96" align="right">

# rust-o-clock

**English** · [Deutsch](README.de.md)

An unofficial desktop client for [Clockodo](https://www.clockodo.com) on Linux.

Clockodo is a web service for time tracking. Companies use it to record working hours per customer
and project, along with vacation and sick days. rust-o-clock puts your own time sheet into a fast
desktop window: a week calendar in which you book, move and copy entries with the mouse or the
keyboard.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/en-dark.png">
  <img src="docs/images/en-light.png" alt="Week calendar with colored time entries, an absence and public holidays. A card shows the details of the selected entry.">
</picture>

> This is an independent project. It is not affiliated with, endorsed by or supported by Clockodo.
> You need a Clockodo account of your own.

## Features

- **Week calendar** with a 15-minute grid, daily and weekly totals and an adjustable time range
- **Book quickly:** click or drag in the calendar, or use favorite buttons with your own labels
- **Rearrange:** move entries between days, resize them at the edges, copy, cut and paste
- **Colors per customer and project.** Clockodo itself only has one color per customer.
- **Overtime and undertime** per day and for the week shown, as Clockodo calculates it, with a
  mark for breaks Clockodo deducted automatically
- **Absences:** vacation, overtime reduction, sick days and off-site work, plus public holidays
- **Tidy lists:** hide customers, projects and services you never book on
- **Stays at hand:** closing the window keeps the app in the system tray, if your desktop has one
- Light and dark mode, English and German

It is meant for tracking your own time. There is no stopwatch, no offline mode and no reporting or
team administration.

## Installation

You need Linux on x86_64. Download it from the [releases page](../../releases), or
[build it](#development) yourself.

**Debian and Ubuntu:** install the `.deb` package. It adds the app to the application menu and pulls
in the libraries it needs. Tested on Ubuntu 22.04 and 24.04 and on Debian 12.

```sh
sudo apt install ./rust-o-clock_*_amd64.deb
```

**Arch Linux and derivatives such as CachyOS:** install the `.pkg.tar.zst` package. It also adds the
app to the application menu and pulls in the libraries it needs.

```sh
sudo pacman -U rust-o-clock-*-x86_64.pkg.tar.zst
```

**Any other distribution:** use the AppImage. It needs no installation, but glibc 2.36 or newer (for
example a current Arch or Fedora). Make it executable and start it:

```sh
chmod +x rust-o-clock_*.AppImage
./rust-o-clock_*.AppImage
```

On first start, enter your email address and your API key. You can find the key in Clockodo under
"Personal data".

**If something doesn't work**

- *No FUSE on your system (AppImage):* start it with `--appimage-extract-and-run`.
- *Empty window or crash, mostly on Wayland:* try `GDK_BACKEND=x11` or
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` in front of the command. The app is developed on X11 and has
  not been tested much on Wayland.
- *The dock or taskbar shows a cogwheel instead of the icon (AppImage):* turn on *Show in the
  application menu* in the settings. If the icon doesn't appear after a few seconds, restart the app.
- *You have to sign in every time:* the app needs a running keyring such as GNOME Keyring or
  KWallet.

## Your data

The app talks to the Clockodo API and to nothing else. Every request includes your email address
as the technical contact, because Clockodo requires one.

- **API key:** stored in the system keyring, never in a file.
- **Settings:** stored in `rust-o-clock.config.json` next to the AppImage, or in
  `~/.config/rust-o-clock/` for the Debian and Arch packages or if that folder is not writable.
  Copy the file to take your colors and favorites to another computer.
- **Optional:** if `CLOCKODO_API_USER` and `CLOCKODO_API_KEY` are set as environment variables or in
  a `.env` file next to the AppImage or in the current folder, the app signs in with those instead.

## Usage

| Action | How |
|---|---|
| New entry | Click in the calendar (15 minutes) or drag over a period |
| Details, edit, duplicate, delete | Click an entry |
| Move or resize | Drag the entry or its top or bottom edge, `Esc` cancels |
| Copy / cut | `Ctrl+C` / `Ctrl+X` |
| Paste into the day under the mouse | `Ctrl+V` |
| Add an absence | Click or drag in the row below the day headers |
| Save a form | `Ctrl+Enter` |
| Previous / next / current week | `←` / `→` / `T` |
| New entry without the mouse | `N` |
| Refresh | `R` |

What you can do with absences depends on your rights in Clockodo. Regular employees submit requests
and can withdraw them until they are approved.

## Development

Built with [Tauri 2](https://tauri.app), Rust, Svelte 5 and TypeScript. All you need is Docker with
Compose. Toolchains and dependencies stay inside the image and Docker volumes.

```sh
docker compose up                # app with hot reload, window via X11
docker compose run --rm test     # type check, lints, unit and API tests
docker compose run --rm e2e      # UI tests, screenshots in e2e/screenshots
docker compose run --rm build    # AppImage and .deb in dist-appimage/
docker compose run --rm package-arch   # Arch package from that .deb
docker compose run --rm shell    # shell in the container
docker compose --profile tools down --volumes   # remove everything again
```

If your user ID is not 1000, build the image first with
`env UID=$(id -u) GID=$(id -g) docker compose build app`.

None of these need a Clockodo account: the tests run against a mock server. The exception is
`docker compose run --rm live`, which checks the client against the real API. **Only use it with a
trial account.** It creates and deletes time entries and absences for the account in `.env`.

[SPEC.md](SPEC.md) describes the requirements and [AGENTS.md](AGENTS.md) the code structure (both in
German).

Issues and pull requests are welcome. Please never include API keys or a `.env` file.

## License

[MIT](LICENSE). Clockodo is a trademark of its respective owner.
