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
| `c.music volume [0-100]` | Show or set volume |

Queue positions stay consecutive after a removal. `c.skip` is still the skip GIF action; music skip is `c.music skip` or `c.play skip`.

## Host requirements

- **FFmpeg** on `PATH` (Cassie already uses it for GIF commands). `@discordjs/voice` uses FFmpeg to turn audio into Discord-ready Opus. The `ffmpeg-static` package is a fallback when `ffmpeg` is not on `PATH`. Direct links are downloaded by Node and piped into FFmpeg, so FFmpeg itself does not need HTTPS support.
- **yt-dlp**, installed with `youtube-dl-exec`. On Linux the wrapper needs **Python 3.11+** as `python3`. Windows uses the bundled `yt-dlp.exe`.
- Direct `.mp3` / `.ogg` / `.wav` links can play through FFmpeg alone.

Search tries YouTube first, then SoundCloud. Some hosts (including many cloud IPs) are blocked by YouTube; a direct audio URL or a SoundCloud result still works.

Each guild's queue lives on the shard that owns that guild. Queues are in memory and reset if that shard restarts.

## Dashboard

The dashboard's Music tab saves per-server defaults in `MusicConfig`: starting volume, starting loop mode, queue limit, an optional DJ role, how long Cassie waits before leaving, and whether new songs are announced. Starting volume has no upper limit. The same tab controls the live player and queue through the music commands above.
