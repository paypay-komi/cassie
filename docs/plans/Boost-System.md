---
plan name: Boost-System
plan description: Per-guild boosting lifecycle
plan status: active
---

## Idea

Implement a complete, per-guild Discord server boost system for Cassie. Extend the existing partial boost models, event handler, commands, and dashboard instead of replacing them. The system must track raw boost start/resume/stop transitions, continuous boost tenure with grace, active and milestone role rewards with safe ownership and retry handling, configurable Components V2 notifications, and full parity between `c.boost` commands and the web dashboard.

The raw gateway `GUILD_MEMBER_UPDATE` packet is the primary detection path because discord.js omits `premiumSinceTimestamp` from `GuildMember.equals()`. Startup/resume reconciliation and a periodic sweep provide recovery. Existing boosters are seeded at observation time (tenure starts at zero) so milestones are never granted retroactively.

## Implementation

- Add boost schema and a safe additive migration for config, templates, reward rules, role grants, milestone awards, event log, and expanded member state.
- Build shared `lib/boost/` services for defaults, validation, placeholder parsing, Components V2 rendering, member state transitions, tenure calculation, reward evaluation, role ownership, notifications, reconciliation, and health reporting.
- Replace the high-level-only boost listener with raw packet detection plus high-level fallback, member join/remove handling, startup reconciliation, and a periodic grace/milestone maintenance scheduler.
- Implement the complete `c.boost` command suite for config, messages, streaks, active roles, milestones, members, health, testing, and resets using the shared services.
- Replace the minimal boost dashboard with tabbed General, Messages, Roles & Milestones, Members & Health, and Advanced panels backed by shared APIs.
- Add server-side authorization, guild scoping, placeholder validation, safe mentions, role hierarchy checks, duplicate suppression, retries, and audit logging.
- Add dependency-free tests for tenure, grace, milestones, reward ownership, template rendering, validation, and idempotent transitions.
- Run syntax/tests, generate Prisma client, validate the additive migration against a temporary database, and verify only on the approved test server.

## Required Specs
<!-- SPECS_START -->
<!-- SPECS_END -->
