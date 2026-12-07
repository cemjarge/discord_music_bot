#!/usr/bin/env bash
# Updates everything YouTube-related and restarts. Run this when songs stop playing, or about once a month.
set -euo pipefail
cd "$(dirname "$0")"

CONFIG=lavalink/application.yml
# The release the pinned dev build is newer than. Once a release newer than this exists, we switch to it.
DEV_BUILD_BASE_RELEASE=1.18.2

current=$(grep -oP 'youtube-plugin:\K[0-9A-Za-z.\-]+' "$CONFIG")
release_json=$(curl -fsSL https://api.github.com/repos/lavalink-devs/youtube-source/releases/latest || true)
latest_release=$(grep -m1 '"tag_name"' <<<"$release_json" | cut -d'"' -f4 || true)

set_plugin() { # <version> <snapshot true|false>
  sed -i -E "s/youtube-plugin:[0-9A-Za-z.\-]+/youtube-plugin:$1/; s/^(\s+snapshot:) (true|false)/\1 $2/" "$CONFIG"
  echo "YouTube plugin: ${current} -> $1"
}

if [[ "$current" =~ ^[0-9a-f]{40}$ ]]; then
  # Currently on a development build (snapshot).
  if [[ -n "$latest_release" && "$latest_release" != "$DEV_BUILD_BASE_RELEASE" ]]; then
    set_plugin "$latest_release" false
  else
    newest_dev=$(curl -fsSL https://maven.lavalink.dev/snapshots/dev/lavalink/youtube/youtube-plugin/maven-metadata.xml \
      | grep -oP '<version>\K[0-9a-f]{40}(?=</version>)' | tail -1 || true)
    if [[ -n "$newest_dev" && "$newest_dev" != "$current" ]]; then
      set_plugin "$newest_dev" true
    else
      echo "YouTube plugin dev build is up to date (${current:0:8})"
    fi
  fi
elif [[ -n "$latest_release" && "$latest_release" != "$current" ]]; then
  set_plugin "$latest_release" false
else
  echo "YouTube plugin is up to date (${current})"
fi

docker compose pull lavalink yt-cipher
docker compose build --pull bot
# Recreate so Lavalink downloads the (new) plugin version.
docker compose up -d --force-recreate
docker compose ps
