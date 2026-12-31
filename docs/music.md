# Music playback

Cassie can join a voice channel and play a per-server queue.

Default prefix is `c.`. `c.play <song>` is an alias for `c.music play <song>`. A misspelled subcommand such as `c.music pla` is reported as not found and suggests the closest command. Song names still work with `c.music <song>` and `c.play <song>`.

## Commands

| Command | What it does |
| --- | --- |
| `c.music play <song or url>` | Search or open a URL, join your voice channel, and play or queue it. A YouTube playlist URL queues every available video |
| `c.music queue` | List the current song and upcoming songs |
| `c.music nowplaying` | Show the current song |
| `c.music watch` | Open the video Activity for the current song |
| `c.music skip` | Skip the current song |
| `c.music pause` / `c.music resume` | Pause or resume |
| `c.music stop` | Stop, clear the queue, and leave |
| `c.music clear` | Clear upcoming songs and keep the current one |
| `c.music remove <position>` | Remove a queued song by its 1-based position |
| `c.music shuffle` | Shuffle upcoming songs |
| `c.music reorder <from> <to>` | Move a queued song from one 1-based position to another |
| `c.music loop [off\|track\|queue]` | Repeat the current track or the queue |
| `c.music volume [level]` | Show or set volume. 100 is normal; no upper limit, and higher values amplify and distort |
| `c.music speed [rate]` | Show or set playback speed. 1 is normal; any number greater than 0 |

Queue positions stay consecutive after a removal or reorder. `c.skip` is still the skip GIF action; music skip is `c.music skip` or `c.play skip`.

## Video Activity

Cassie can show the video of the current song in a Discord Activity. The picture is muted and follows the audio Cassie plays in voice, including pauses and skips. Tracks without video, such as SoundCloud songs and audio files, show their artwork and a note instead.

Discord only lets an app open an Activity as the first answer to an interaction:

- `/music play` opens the Activity right away when it starts playback. Queueing another song while one is playing does not reopen it.
- `c.play` and the dashboard's Play button post the now-playing message with a **Watch video** button. Pressing it opens the Activity.
- `/music watch` opens the Activity. `c.music watch` posts a **Watch video** button.

Video is encoded only while someone is watching. It is capped at 480p, 24 fps and about 0.5 Mbps per viewer, and at most four servers stream video at once. Encoding stops 30 seconds after the last viewer leaves. Only servers on shard 0 can use it, because the web server runs there.

### Setup

1. Deploy this version of Cassie and restart it.
2. In the Discord Developer Portal, open Cassie's app, then **Activities → URL Mappings**. Add prefix `/` with target `cassiethebot.com` (no `https://`).
3. Under **Activities → Settings**, turn on **Enable Activities**.
4. Allow Discord's proxy through Cloudflare for requests to `/` that carry `frame_id` and `instance_id`, and for `/music-activity/*`. A bot challenge on those requests keeps the Activity from loading.
5. Make sure members have the **Use Activities** permission in the channel.

Until the app is verified, only the developer team and app testers can open the Activity, in servers with fewer than 25 members. Set `MUSIC_ACTIVITY=0` to turn the feature off.

The page uses a bundled copy of Discord's Embedded App SDK (`views/music-activity/discord-sdk.min.mjs`, version 2.5.0).

## Links

- **Spotify** track, album, and playlist links. Cassie reads the title and artist from Spotify and plays a matching upload from YouTube or SoundCloud. Album and playlist songs are matched as their turn comes up. At most 100 songs are added from one link.
- **YouTube** and **SoundCloud** links. If YouTube blocks the host, Cassie looks for the same song on SoundCloud.
- **YouTube playlists.** A playlist URL (`youtube.com/playlist?list=…`) queues every available video in order and skips unavailable ones. Cassie reports how many videos were added. A watch link that also contains a `list=` plays that one video, unless the command includes the word `playlist` (`c.play playlist <watch link>`). Playlist videos are listed up front and looked up when their turn comes, so a long playlist does not stall the command. The queue limit still applies.
- **Direct audio files**, including a file attached to a bare `c.play` message.
- Links wrapped as `<https://...>` work too. Other links get an unsupported-link error.

## Host requirements

- **FFmpeg** on `PATH` (Cassie already uses it for GIF commands). `@discordjs/voice` uses FFmpeg to turn audio into Discord-ready Opus. The `ffmpeg-static` package is a fallback when `ffmpeg` is not on `PATH`. Direct links are downloaded by Node and piped into FFmpeg, so FFmpeg itself does not need HTTPS support.
- **yt-dlp**, installed with `youtube-dl-exec`. On Linux the wrapper needs **Python 3.11+** as `python3`. Windows uses the bundled `yt-dlp.exe`.
- Direct `.mp3` / `.ogg` / `.wav` links can play through FFmpeg alone.

Optional settings:

- `YTDLP_PATH` uses a different yt-dlp binary.
- `YTDLP_COOKIES` points at a cookies file for yt-dlp, which can help when YouTube asks the host to sign in.

Search tries YouTube first, then SoundCloud. Some hosts (including many cloud IPs) are blocked by YouTube; a direct audio URL or a SoundCloud result still works.

Each guild's queue lives on the shard that owns that guild. While the queue still has songs, Cassie saves the current track, upcoming songs, voice channel, paused state, position, volume, speed, and loop mode. After a restart she rejoins that voice channel and resumes playback when she still has permission to connect. An empty queue is not restored. `music stop`, leaving because the channel is empty, and leaving after the queue ends clear the saved session. If Cassie is disconnected from voice without those commands, the saved queue stays and a later restart can put it back.

## Dashboard

The dashboard's Music tab saves per-server defaults in `MusicConfig`: starting volume, starting loop mode, queue limit, an optional DJ role, how long Cassie waits before leaving, and whether new songs are announced. Starting volume has no upper limit. The same tab controls the live player and queue through the music commands above.
