# Dukor AFK Client

Dukor is a Windows desktop control panel for multiple Minecraft Java Edition accounts. It uses Electron for the desktop UI and Mineflayer for Java server connections.

## Features

- Multi-account profile management; staggered connect/disconnect and batch chat.
- Offline-mode profiles for privately administered offline-mode test servers.
- Microsoft device-code sign-in through Mineflayer / Prismarine authentication.
- Account-level server/version, SOCKS4/4a/5 proxy, AuthMe, reconnect and optional anti-AFK settings.
- Live chat, Minecraft/ANSI formatting cleanup, filtering and auto-scroll.
- Inventory snapshot, health/food/ping and connection statistics.
- TPA / Sethome / Home quick commands and an allow-listed script language.
- OS-backed encrypted storage for proxy and AuthMe secrets through Electron safeStorage.
- Custom background image picker and portable Windows x64 executable packaging.

## Local development

Requirements: Node.js 22.12+ and npm.

1. npm install
2. npm start

## Windows portable EXE

On Windows (or a Windows GitHub Actions runner):

1. npm install
2. npm test
3. npm run dist:win

The portable executable is generated in release/ as Dukor-1.1.0-Portable.exe.

## Minecraft protocol support

- The upstream Mineflayer 4.39.1 engine is used for automatic version detection and supported versions through Minecraft 26.1.
- Explicit selections 26.2, 26.3, 26.4 and 26.4.1 use the separately published @wp2508/mineflayer 4.42.11 fork. This path is labelled experimental; it is not the upstream PrismarineJS package.
- Common legacy versions include 1.8.9, 1.12.2, 1.16.5, 1.18.2, 1.20.1, 1.20.4, 1.21.1, 1.21.4 and 1.21.11.
- Unsupported or mismatched protocols produce a readable connection error. Automatic version detection uses upstream Mineflayer; for 26.2+ choose the explicit experimental version.

Protocol support depends on the selected Mineflayer package and its minecraft-protocol / minecraft-data dependencies. Re-check upstream releases and the experimental fork before adding newer versions.

## Authentication and local data

- Offline auth is intended only for private servers explicitly configured with online-mode=false. It is not a way to join online-mode servers without a valid account.
- Microsoft auth uses Mineflayer's device-code flow. Dukor opens the Microsoft verification page and lets Mineflayer / prismarine-auth manage its token cache in the app's userData directory.
- Proxy passwords and AuthMe passwords are encrypted with Electron safeStorage before they are written to the app's local secret file. If OS-backed encryption is unavailable, Dukor refuses to persist those secrets.
- Account secrets are never returned to the renderer process. Profiles and settings are kept under Electron's userData directory.

## Proxy, AuthMe and AFK notes

- Proxy tunnelling currently supports SOCKS4/4a and SOCKS5 for the Minecraft TCP connection. Proxy credentials use safeStorage.
- AuthMe automation is opt-in and sends the configured /login or /register command after spawn. Use it only where the server permits automation.
- Anti-AFK movement is off by default. It can perform light jump/look/sneak actions at the configured interval. Follow each server's rules; Dukor does not attempt anti-cheat evasion.

## Script language

One command per line. Lines starting with # are comments:

- say <message>
- wait <seconds> (0–3600)
- jump
- sneak on|off
- look <yaw> <pitch>
- move forward|back|left|right|stop

Scripts are parsed through a fixed allow-list; arbitrary JavaScript, shell commands and filesystem access are not supported.

## Project layout

- electron/: main process, preload bridge, profile and encrypted-secret stores
- src/: renderer UI, Mineflayer manager and bot/proxy adapters
- src/core/: version catalogue, chat parser and script runner
- assets/: Dukor SVG logo
- tests/: Node built-in unit tests
- .github/workflows/: Windows portable EXE build and artifact workflow

BU PROJE BİR TÜRK TARAFINDAN YAPILMIŞTIR PROGRAM TAMAMEN HELALDİR GÜVENLE İNDİREBİLİRSİNİZ
