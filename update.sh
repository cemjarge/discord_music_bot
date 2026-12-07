#!/usr/bin/env bash
# Updates everything YouTube-related and restarts. Run this when songs stop playing, or about once a month.
set -euo pipefail
cd "$(dirname "$0")"

current=$(grep -oP 'youtube-plugin:\K[0-9.]+' lavalink/application.yml)
latest=$(curl -fsSL https://api.github.com/repos/lavalink-devs/youtube-source/releases/latest | grep -m1 '"tag_name"' | cut -d'"' -f4 || true)

if [[ -n "${latest}" && "${latest}" != "${current}" ]]; then
  sed -i "s/youtube-plugin:${current}/youtube-plugin:${latest}/" lavalink/application.yml
  echo "YouTube plugin: ${current} -> ${latest}"
else
  echo "YouTube plugin is up to date (${current})"
fi

docker compose pull lavalink yt-cipher
docker compose build --pull bot
# Recreate so Lavalink downloads the (new) plugin version.
docker compose up -d --force-recreate
docker compose ps
