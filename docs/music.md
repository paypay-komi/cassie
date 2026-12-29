# Music playback

Cassie can join a voice channel and play a per-server queue.

Default prefix is `c.`. `c.play <song>` is an alias for `c.music play <song>`.

## Commands

| Command | What it does |
| --- | --- |
| `c.music play <song or url>` | Search or open a URL, join your voice channel, and play or queue it |
| `c.music queue` | List the current song and upcoming songs |
| `c.music nowplaying` | Show the current song |
| `c.music skip` | Skip the current song |
| `c.music pause` / `c.music resume` | Pause or resume |
| `c.music stop` | Stop, clear the queue, and leave |
| `c.music clear` | Clear upcoming songs and keep the current one |
| `c.music remove <position>` | Remove a queued song by its 1-based position |
| `c.music shuffle` | Shuffle upcoming songs |
| `c.music loop [off\|track\|queue]` | Repeat the current track or the queue |
| `c.music volume [level]` | Show or set volume. 100 is normal; no upper limit, and higher values amplify and distort |

Queue positions stay consecutive after a removal. `c.skip` is still the skip GIF action; music skip is `c.music skip` or `c.play skip`.

## Links

- **Spotify** track, album, and playlist links. Cassie reads the title and artist from Spotify and plays a matching upload from YouTube or SoundCloud. Album and playlist songs are matched as their turn comes up. At most 100 songs are added from one link.
- **YouTube** and **SoundCloud** links. If YouTube blocks the host, Cassie looks for the same song on SoundCloud.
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

Each guild's queue lives on the shard that owns that guild. Queues are in memory and reset if that shard restarts.

## Dashboard

The dashboard's Music tab saves per-server defaults in `MusicConfig`: starting volume, starting loop mode, queue limit, an optional DJ role, how long Cassie waits before leaving, and whether new songs are announced. Starting volume has no upper limit. The same tab controls the live player and queue through the music commands above.
