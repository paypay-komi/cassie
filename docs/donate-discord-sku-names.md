# Discord portal SKU names (donate UX)

Cassie is a bunny. Tier labels use bunny energy (Soft Boop, Cozy Flop, Loud Thump, Golden Carrot, Spotlight, Cassie Sustainer, etc.). Discord’s published SKU `name` fields are still generic (`shout out in server`, `dono monthly`), which makes checkout feel like the wrong product after a `c.donate` or `/donate` click.

## What to rename in the Discord Developer Portal

Match each published store SKU name to the Cassie title (price stays as configured):

| Price | Cassie title |
|------:|--------------|
| $0.99 | Soft Boop |
| $1.99 (one-time) | Cozy Flop |
| $2.99 | Loud Thump |
| $3.99 | Spotlight |
| $10.99 | Stage Light |
| $15.99 | Headliner |
| $30.99 | Standing Ovation |
| $54.99 | Encore |
| $69.99 | Golden Carrot |
| $99.99 | Legendary Shout |
| $399.99 | Server Megaphone |
| $1.99 / month | Cassie Sustainer |

## Why

Tester feedback (Discord-first and web-first): link previews and the Discord store shell show the portal SKU name, not Cassie’s title. Aligning portal names removes the last-step “did I click the wrong item?” hesitation. Code already deep-links by SKU id; this is a portal content change only.
