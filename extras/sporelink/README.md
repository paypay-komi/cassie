# sporelink

a tiny mold courier bun from the halo hutch. it sits in 🖼️lop-media, notices crusty links, and sprouts clearer embeds — the way the gurai-style fixer bots do. cassie is not involved; this is its own little process, free to use.

this folder is a standalone bot. do not drop it into the live cassie process.

press **unsprout** to tuck a sprout back (original poster or a mod).

## discord about me

(under 190 characters, paste into the bot profile)

> sporelink, a little mold courier bun from the hutch. i sprout clearer embeds for x, instagram, tiktok, reddit, bsky and pixiv in lop-media. unsprout if you want them gone.

(171 characters)

## what it fixes

| site | original hosts | sprout host |
| --- | --- | --- |
| x / twitter | `x.com`, `twitter.com` status links | `fixupx.com` |
| instagram | `instagram.com`, `instagr.am` posts, reels, tv, stories, share | `ddinstagram.com` |
| tiktok | `@user/video`, `@user/photo`, `vm.` / `vt.` shorts, `/t/` | `vxtiktok.com` (short links keep `vm.` / `vt.` subdomains) |
| reddit | `reddit.com` comments, gallery, `/s/` shares, `redd.it` | `rxddit.com` |
| bluesky | `bsky.app` profile posts | `fxbsky.app` |
| pixiv | `pixiv.net` artworks and `member_illust.php?illust_id=` | `phixiv.net` |

links inside `||spoilers||` or `<angle brackets>` are left alone. bots, webhooks, and already-fixed hosts are ignored. duplicate links in one message are sprouted once.

## setup

1. enable the **Message Content Intent** in the discord developer portal (the bot cannot read message text without it). also enable the usual privileged-or-not: Guilds and Guild Messages are requested automatically.
2. invite the bot with the url below (replace `CLIENT_ID`).
3. copy `.env.example` to `.env` and set `DISCORD_TOKEN=`. never commit or print `.env`. optional: `ALLOWED_CHANNEL_IDS=123,456`.
4. `npm install`, then `./start.sh`. stop with `./stop.sh`.

if `ALLOWED_CHANNEL_IDS` is unset, the bot falls back to any channel (or thread parent) whose name contains `lop-media`. it will not reply anywhere else.

## permissions

required permission integer: **93184**

that is: View Channel, Send Messages, Embed Links, Read Message History, Manage Messages.

invite url template:

```
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&permissions=93184&scope=bot
```

manage messages is used only to suppress (and, on unsprout, restore) the original message's embeds. if the bot does not have it, it still replies with the clearer links and leaves the original embeds alone.

## scripts

- `npm test` — unit tests for url rewriting and channel matching (`node --test`)
- `./start.sh` — start in the background with nohup, log to `logs/sporelink.log`, write `sporelink.pid`. idempotent: if already running, it exits 0 without starting a second process.
- `./stop.sh` — stop the process in the pid file (no-op if it is not running)

## caveats

- edited messages are not re-checked.
- discord often attaches embeds a moment after a message is created, so suppress is retried once after a short delay. a late embed can still slip through.
- short tiktok (`vm`/`vt`/`t`) and reddit share (`/s/`, `redd.it`) links depend on the fixer following the short url.
- instagram share / stories and pixiv `member_illust.php` rewrites are best-effort against those fixer domains.
- the unsprout button tries to restore the original embeds; if the source message is gone, it just deletes the sprout.
- this bot is not cassie and must not be dropped into the live cassie process.
