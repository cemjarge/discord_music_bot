# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Self-hosted Discord music bot that plays from YouTube. It is TypeScript (discord.js v14, `lavalink-client`) and talks to a Lavalink 4 audio server, all in Docker Compose. It runs 24/7 on this machine as a home server. The original 2022 Python bot is under the git tag `legacy-2022`.

## Commands

Node is **not** installed on the host. Run all npm/tsc commands through a container:

```bash
# Typecheck (there is no test suite and no linter; tsc strict mode is the check)
docker run --rm -u $(id -u):$(id -g) -v $PWD/bot:/app -w /app node:24-slim npx tsc -p . --noEmit

# Add/upgrade a dependency (keeps bot/package-lock.json in sync)
docker run --rm -u $(id -u):$(id -g) -e npm_config_cache=/tmp/npm -v $PWD/bot:/app -w /app node:24-slim npm i <pkg>

docker compose up -d --build bot        # rebuild + restart the bot after code changes
docker compose logs -f bot              # bot logs ([discord], [lavalink], [commands] prefixes)
docker compose logs -f lavalink         # YouTube/plugin/OAuth errors show up here
./update.sh                             # update YouTube plugin + images, recreate everything
```

Test YouTube playback without Discord, from inside the Lavalink container (only `expose`d, no published ports):

```bash
docker exec music-lavalink sh -c 'curl -s -o /dev/null -w "%{http_code} %{content_type}\n" -H "Authorization: $LAVALINK_SERVER_PASSWORD" "http://localhost:2333/youtube/stream/<videoId>?itag=251"'
docker exec music-lavalink sh -c 'curl -s -G -H "Authorization: $LAVALINK_SERVER_PASSWORD" --data-urlencode "identifier=ytsearch:<text>" http://localhost:2333/v4/loadtracks'
```
A 200 with `audio/webm` for itag 251 means best-quality Opus works. A JSON error means YouTube is blocking. `withClient=<TV|ANDROID_VR|IOS|WEB>` tests one client at a time.

Commands register to `DEV_GUILD_ID` (instant) when it is set in `.env`, otherwise globally. This happens on every startup in `bot/src/deploy.ts`.

## Architecture

Three compose services: `bot` → `lavalink` (port 2333, password `LAVALINK_PASSWORD`) → `yt-cipher` (port 8001, `YT_CIPHER_TOKEN`). The bot never touches audio. It forwards Discord voice gateway packets to Lavalink (`client.on("raw") → lavalink.sendRawData`), and Lavalink connects to Discord voice itself, including DAVE E2EE. That requires the glibc (non-alpine) Lavalink image.

- **`bot/src/lavalink.ts`** sets up `LavalinkManager`. It holds all player lifecycle policy:
  - `autoSkip`
  - `onEmptyQueue.destroyAfterMs` (idle leave)
  - the `autoPlayFunction`, which queues a random unplayed track from YouTube's `list=RD<id>` mix, but only if the per-guild autoplay setting is on
  - `onDisconnect.destroyPlayer`
  - the `voiceStateUpdate` listener behind the "alone in channel" leave timer
  - Lavalink events (`trackStart`, `queueEnd`, `playerDestroy`, …) drive the now-playing UI.
- **State is per guild and lives on the lavalink-client `Player`** (`lavalink.getPlayer(guildId)`): queue, repeat mode, filters, and the now-playing message ref via `player.set/get("nowPlayingMessage")`. The only state that survives a player being destroyed or a container restart is `bot/src/settings.ts`, a JSON file in `/app/data` (bind-mounted to `./data`), which currently holds just `autoplay`.
- **Commands:** each command is a `Command` object (`commands/types.ts`) grouped in `music.ts`, `queue.ts` and `extras.ts`, and aggregated in `commands/index.ts`. `/help` is generated from each command's `category`, `usage` and description. Shared logic is in `commands/helpers.ts`:
  - `ensurePlayer`: join, permission checks, one-channel-per-guild rule
  - `controllablePlayer`: the user must be in the bot's voice channel
  - `enqueue`: add, start if idle, build the reply embed
  - `searchTracks`: URL vs `ytsearch`
- **Component interactions are routed by `customId` prefix in `index.ts`:**
  - `np:*` → now-playing buttons (`ui/nowPlaying.ts`)
  - `queue:<page>` → queue paging (`ui/queue.ts`)
  - `search:<interactionId>` → the `/search` select menu. Results are cached in memory in `pendingSearches` in `music.ts` for 5 minutes.
- **Radio mode** (`bot/src/radio/`): `radio.ts` keeps a per-guild `RadioSession` (a module-level Map, cleared on `playerDestroy`).
  - While a session exists, `player.queue` holds **only radio tracks**. User songs from `/play`/`/search` go to `session.held` via `enqueue()`, and `/remove`, `/clear`, `/shuffle` and `ui/queue.ts` operate on `held` instead.
  - `stopRadio` moves `held` back into the queue.
  - Genre sessions stay `LOOKAHEAD` tracks ahead via `topUpRadio`, which is called on `trackStart`, on skip, and from `recoverRadio` on `queueEnd`.
  - Station sessions play a Radio Browser stream through Lavalink's HTTP source, which is why `sources.http: true` is set. `/play` rejects non-YouTube URLs so that source isn't exposed.
  - Station track `info` is overwritten with the station name and favicon, and the now-playing embed reads the session for stations.
- **Requester:** `track.requester` is normalized by `requesterTransformer` to `{id, username, avatarUrl}`. Autoplay tracks use id `"autoplay"`, and radio tracks use `"radio"`.
- **Intents:** only `Guilds` and `GuildVoiceStates`, with no privileged intents. Voice channel checks read `guild.voiceStates.cache`.
- **Healthcheck:** the bot writes `/tmp/healthy` every 15 seconds while both Discord and the Lavalink node are connected.

## YouTube: fragile by nature

- **SABR workaround.** Since late 2026 YouTube serves many videos SABR-only, which plugin release 1.18.2 can't play. `lavalink/application.yml` therefore pins a **snapshot** build of `dev.lavalink.youtube:youtube-plugin` (a commit hash, `snapshot: true`).
  - `update.sh` follows newer snapshots until a release newer than `DEV_BUILD_BASE_RELEASE` (1.18.2) exists, then switches to it.
  - Keep that logic in mind when editing the plugin line.
- **OAuth uses a throwaway Google account, with one refresh token per client.** The snapshot config shape is `plugins.youtube.oauth.tv.refreshToken` and `oauth.vr.refreshToken`, not the older flat `oauth.refreshToken`.
  - `YT_OAUTH_REFRESH_TOKEN` (TV) handles signed-in playback.
  - `YT_OAUTH_VR_REFRESH_TOKEN` (ANDROID_VR) is what unlocks Opus itag 251. Without it, playback falls back to a muxed MP4/AAC stream.
  - An empty token makes Lavalink print a `google.com/device` code in its log. After sign-in, the log prints `Token retrieved successfully ... (<token>)`.
- **Client order matters:** `TV, ANDROID_VR, IOS, WEB, WEBEMBEDDED, MUSIC`. TV has no search or metadata support, so loading falls through to the others.
- **Env-only changes:** Lavalink reads secrets from env vars via Spring `${VAR:}` placeholders in `application.yml`. Changing `.env` needs `docker compose up -d`, which recreates the container; `restart` won't pick up new values.

## Gotchas

- **Verify lavalink-client APIs against its types before using them.** Check `bot/node_modules/lavalink-client/dist/index.d.ts` (and `index.mjs` for behavior) rather than relying on memory. Examples: `player.skip(n)` takes a 1-based queue position, `stopPlaying(clearQueue, executeAutoplay)`, and `queueEnd` sets `queue.current = null` and `playing = false`.
- **TypeScript 7 strict config:** `noUncheckedIndexedAccess` and `verbatimModuleSyntax` are on, with ESM `nodenext`. Relative imports need the `.js` extension.
- **Audio quality:** volume ≠ 100 or any filter forces Lavalink to re-encode, at Opus quality 10 with HIGH resampling. Otherwise YouTube's Opus is passed through to Discord unchanged.
