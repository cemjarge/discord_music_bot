# 🎵 Discord Music Bot

A self-hosted Discord music bot that plays from **YouTube**: paste a link (song or playlist) or just type what you want to hear.
Built for 2026: TypeScript, discord.js v14 with slash commands, and a [Lavalink 4](https://lavalink.dev) audio server with the
[youtube-source](https://github.com/lavalink-devs/youtube-source) plugin. Discord's end-to-end encrypted voice (DAVE) is
supported. Everything runs in Docker.

> The original 2022 Python version is preserved under the git tag `legacy-2022`.

## Commands

| Command | What it does |
|---|---|
| `/play <link or text>` | Play a YouTube video or playlist, or search YouTube (with suggestions while you type) |
| `/search <text>` | Pick from the top 5 YouTube results |
| `/pause` `/resume` | Pause / resume |
| `/skip [to]` | Skip the song, or jump to a position in the queue |
| `/stop` | Stop and clear the queue |
| `/seek <1:30>` | Jump to a time in the song |
| `/volume <0-150>` | Change the volume |
| `/queue [page]` | Show the queue |
| `/nowplaying` | Show the current song with controls |
| `/loop <off/track/queue>` | Repeat the song or the queue |
| `/shuffle` | Shuffle the queue |
| `/remove <position>` | Remove a song from the queue |
| `/clear` | Clear upcoming songs |
| `/autoplay <on/off>` | Keep playing related songs when the queue ends (**off by default**, saved per server) |
| `/filter <effect>` | Bass boost, nightcore, vaporwave, 8D, or off |
| `/radio genre <genre>` | Endless radio from 54 genres (Turkish, rap, rock, chill, electronic, decades, …) or anything you type |
| `/radio station <name or style>` | A live internet radio station (Turkish stations first) |
| `/radio off` | Turn the radio off; songs added with /play during the radio start playing |
| `/leave` | Disconnect |
| `/help` | List commands |

Every "now playing" message has ⏯ ⏭ ⏹ 🔁 🔀 buttons. Only people in the bot's voice channel can control the music.
The bot leaves on its own after 2 minutes alone in the channel, or 5 minutes after the queue ends.

## Radio mode

- **Genre radio** keeps a couple of songs queued from YouTube Music searches for the genre, plus YouTube's related-song
  "Mix", with no repeats. Each batch starts from the genre search again, so the station stays on-genre. ⏭️ skips work as usual.
  Genres live in `bot/src/radio/genres.ts`. Each one is just a list of search phrases, so editing or adding is easy.
- **Live stations** come from the free [Radio Browser](https://www.radio-browser.info) directory. They are live streams,
  so there's no skipping, and quality depends on the station.
- While the radio is on, `/play` and `/search` put songs on a waiting list (see `/queue`), and `/radio off` starts it.
  `/remove`, `/clear` and `/shuffle` work on that waiting list.

## Sound quality

The bot asks YouTube for its best audio stream (Opus, ~160 kbps). **At 100% volume and with no filter, that audio is passed
to Discord untouched, with no re-encoding.** Changing the volume or using a filter re-encodes it at the highest quality setting.

Discord limits quality per voice channel: **Edit Channel → Bitrate**. The default is 64 kbps, up to 96 kbps on normal servers
and 384 kbps on boosted servers. Turn it up to hear the difference.

## Setup

### 1. Discord bot
1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and select your application.
2. **Bot → Reset Token** and copy it. Always reset it: the old token should be treated as leaked.
3. Copy the **Application ID** from *General Information*.
4. No privileged intents are needed. You can turn *Message Content*, *Server Members* and *Presence* off.
5. Invite the bot. Under **OAuth2 → URL Generator**, pick the scopes `bot` and `applications.commands` and the permissions *View Channels, Send Messages,
   Embed Links, Connect, Speak*, then open the generated URL.

### 2. Configure
```bash
cp .env.example .env     # skip if .env already exists
nano .env                # fill in DISCORD_TOKEN, CLIENT_ID, and optionally DEV_GUILD_ID
```
`LAVALINK_PASSWORD` can be any random string (`openssl rand -hex 24`).
With `DEV_GUILD_ID` set to your server's ID, commands appear instantly. Without it they register globally, which can
take a while the first time.

### 3. Start
```bash
docker compose up -d --build
docker compose logs -f
```

### 4. YouTube login (one time)
YouTube blocks most anonymous streaming, so Lavalink signs in with a Google account through YouTube's official device login.
**Use a throwaway Google account, never your main one.** In the worst case YouTube can suspend the account.

There are two logins, one for the **TV** client and one for the **VR** client. Use the same throwaway account for both.

1. `docker compose logs lavalink | grep "google.com/device" | tail -2` shows the current codes, one labelled `(TV)` and one `(VR)`.
   Only the newest codes are valid, and they expire after a while. `docker compose up -d --force-recreate lavalink` gets new ones.
2. Open https://www.google.com/device, enter a code, sign in with the **throwaway** account and allow it. Repeat for the other code.
3. The log then prints a refresh token for each (the long value in parentheses):
   `docker compose logs lavalink | grep -i "refresh token"`
4. Paste them into `.env` as `YT_OAUTH_REFRESH_TOKEN=...` (TV) and `YT_OAUTH_VR_REFRESH_TOKEN=...` (VR), then run
   `docker compose up -d` to restart.

> **Note (Dec 2026):** YouTube now serves many videos only through its new "SABR" streaming. The plugin's 1.18.2 release
> can't play those, so `lavalink/application.yml` pins a development build that can. `./update.sh` moves to the next
> official release automatically once one exists.

## Maintenance

YouTube changes things often. If songs stop playing:
```bash
./update.sh
```
This updates the YouTube plugin to its newest release, pulls the newest Lavalink 4.x, rebuilds the bot and restarts. It's a
good idea to run it about once a month anyway.

The containers have `restart: unless-stopped`, so they start again after a reboot as long as Docker is enabled
(`sudo systemctl enable docker`).

| Task | Command |
|---|---|
| Status / health | `docker compose ps` |
| Logs | `docker compose logs -f bot` / `docker compose logs -f lavalink` |
| Restart | `docker compose restart` |
| Stop | `docker compose down` |

### Troubleshooting
- **"No results" or songs skip immediately:** run `./update.sh`, then check that the YouTube login is done (step 4).
- **Still failing after updating:** check `docker compose logs yt-cipher`. The
  [yt-cipher](https://github.com/kikkia/yt-cipher) container decodes YouTube's signatures, and `./update.sh` also updates it.
  If the throwaway account was flagged, make a new one: clear `YT_OAUTH_REFRESH_TOKEN` in `.env` and repeat step 4.
- **Commands don't show up:** set `DEV_GUILD_ID` for instant registration, or wait for global commands to appear.
  If you switch from a dev guild to global, you may briefly see duplicate commands in that server.

## Project layout
```
docker-compose.yml        Lavalink + bot services
lavalink/application.yml  Lavalink + YouTube plugin config
bot/src/index.ts          Discord client and interaction routing
bot/src/lavalink.ts       Lavalink setup, autoplay, auto-leave
bot/src/commands/         Slash commands (music, queue, extras)
bot/src/ui/               Now-playing and queue embeds and buttons
update.sh                 One-command updater
```
