# 🍄 spores in Cassie (integrated build)

Three features, wired into Cassie's existing loaders. **On by default**; nothing to configure and no channel IDs in code.
Nothing is deployed by this branch. It only adds files (no existing file is edited, no schema change, no new dependency).

## What you get

| spore | how it works in Cassie |
|---|---|
| **x-link fix** | In a channel where it's switched on, a plain `x.com`/`twitter.com` status link is reposted by Cassie as `fixupx.com` (credit: `posted by @user:` + their other text) and the original is deleted. Poster gets an **undo** button. No Manage Messages / has attachments → she replies with the fixed link and leaves the original. |
| **emote echo** | A message that is/contains a hug/pat emote gets a small **echo** button reply. Tap → that reply becomes the same emote. No auto-fire, expires after 3 min, 5 s per-user cooldown. |
| **button panel** | `c.spores panel` / `/spores panel` (Manage Server) posts persistent buttons: hug someone (user select), random emote (`buno_*` by default), toggle x-fix here (Manage Channels), help. |

## Turning x-fix on for a media channel

- run `c.spores xfix` (or `/spores xfix`) in the channel (Manage Channels), run it again to turn it off
- `c.spores xfix #channel` for another channel, `c.spores xfix list` to see them
- or tap **toggle x-fix here** on the panel

## Files added

```
lib/spores/{links,emotes,xfix,echo,panel,dispatch}.js   shared logic (identical to the standalone spore-module)
lib/spores/{index,config,store}.js                      Cassie glue: ctx, config, prisma store
events/sporeMessages.js        messageCreate  -> x-fix + echo prompt
events/sporeInteractions.js    interactionCreate -> buttons/select whose custom_id starts with "spore:"
commands/text/spores.js        router (+ spores/panel.js, spores/xfix.js, spores/help.js)
test/spores-*.test.js          28 tests (`node --test test/spores-*.test.js`)
```

`/spores panel|xfix|help` come for free from Cassie's text-command → slash generation. She bulk-deploys slash commands at startup, so nothing is registered separately.

## Config (optional)

Add a `spores` block to the gitignored `config.json` to override defaults (see `lib/spores/config.js`):

```json
"spores": {
  "xfix": { "host": "fxtwitter.com" },
  "echo": { "ttlSeconds": 120, "actions": { "hug": ["🫂", "buno_hamster_hug"], "pat": ["buno_pat"] } },
  "panel": { "randomPrefix": "buno_", "hugEmote": "🫂" }
}
```

## Storage

Per-guild x-fix channels live in the existing `GuildSettingsObject` table under their own row id `spore_settings` (JSON). No migration, no `db push`. Writes re-read the row first so shards can't clobber each other.

## Permissions

Message Content intent (already on) + in media channels: Send Messages, Manage Messages (to delete originals), Use External Emojis (custom echo emotes).

## Verified

`node --test test/spores-*.test.js` (28 pass) · `eslint` on every added file (clean) · Cassie's own `reloadTextcommands` + `autoGenerateSlashData` load `spores` with `panel/xfix/help` and generate `/spores` · `reloadEvents` loads both events · fake-message flow tests for repost, fallback, undo-owner-only, echo press/expiry/cooldown, panel toggle/hug/random.
**Not** verified against live Discord (no deploy, by design).

## Limits

- edits aren't re-checked (no `messageUpdate` listener)
- echo prompt timers are in memory (a restart drops the timers; stale buttons still expire on press)
- the default echo emote names (`buno_*`) are from the Halo Hutch; change them in config for other servers
