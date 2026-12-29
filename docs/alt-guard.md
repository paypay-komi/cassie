# Verification, Alt Guard & Alt Detection

Privacy-conscious verification with optional alternate-account and
VPN/proxy/Tor detection. Discord does not expose member IPs, so an IP is only
ever observed through the public web verification page when a member clicks
**Verify**.

The newer **Alt Detection** system adds a cross-server relationship graph on top
of the same verification data. Shared IPs and device digests are evidence, not
proof. There are no global bans: every enforcement action is server-specific.

## How it works

1. A persistent **Verify** panel is posted in a configured channel (captcha-bot
   style). The button replies, ephemerally, with a short-lived signed link.
   **Auto set up everything** creates the Verified role and verify channel,
   denies View Channels for `@everyone`, allows it for the Verified role,
   enables verification, and posts the panel.
2. Members can also get the link via a join DM (if enabled) or `c.verify`.
3. The `/verify` page collects privacy-safe browser digests and POSTs them with
   the token to `/api/verify` when the member clicks Verify.
4. The server captures `req.ip`, computes a **guild-scoped HMAC hash** and a
   **versioned global HMAC hash**, HMAC-hashes browser/device digests, classifies
   the connection (optional), grants the verified role, stores the hashes, and
   records account observations.
5. The global IP hash (and global device digest) is always collected at
   verification (and disclosed on the verification page / privacy policy). It is
   used for cross-server matching only when a server opts in with **Use global IP
   hash for matching**.
6. When a member is banned, the server records the ban and queues a post-ban
   scan from that account through the relationship graph. Candidate accounts are
   turned into reviewable detections; automatic enforcement is off by default.
7. If **Check existing members on ban** is disabled, ban scans do not create
   detections for current members. Instead, each new join is checked against the
   server's active bans (future-join scanning).

## Privacy guarantees

- Raw IPs are **never stored or logged** in verification / alt-guard tables.
  `/verify` and `/api/verify` are also excluded from visit logging.
- Guild hashes are `HMAC(secret, guildId + ":" + ip)` - scoped per guild, so
  they are not comparable across servers.
- Global hashes are `HMAC(globalSecret, version + ":" + ip)` and are **never
  exposed** through APIs, commands, logs, or the owner portal. They exist only
  to detect the same connection across servers after a server opts in.
- Browser/device signals are digests only (Client Hints, HttpOnly device cookie,
  canvas / WebGL / WebGPU / WebRTC / audio / font digests, interaction timing,
  coarse hardware/locale/display). Cassie HMAC-hashes them again before storage;
  raw UA strings and canvas images are not kept for alt matching.
- Optional TLS JA3/JA4 hashes come from reverse-proxy headers only
  (`x-ja4`, `x-ja3`, `cf-ja4`, `cf-ja3`, `x-tls-fingerprint`). Configure the
  proxy to forward a fingerprint header; the app stores an HMAC of that value.
- ASN ids are hashed for supporting evidence; organization names are not stored
  for matching.
- Global hashes, IP/device-derived evidence, observations, and resolved
  detections are kept until a moderator explicitly purges them. There is no
  automatic retention deletion, because old evidence is still useful for alt
  detection.
- Members can ask a moderator to purge their stored global hashes, guild
  hashes, device digests, fingerprint evidence, observations, and account
  metadata. Non-fingerprint behavioral evidence (shared-server, join-timing,
  ban-pattern) and review history are kept; affected relationships are
  recomputed.
- Guild lookups and ban scans exclude global IP evidence unless the server has
  enabled global IP matching. With matching off, global-IP evidence is excluded
  but independently enabled non-IP signals remain available.
- Unknown / provider-error results are never punished by default.
- Shared-server, join-timing, ban-pattern, browser/soft fingerprint, and
  subnet-only evidence are weak or supporting additions. Automatic enforcement
  requires `guild_ip`, `global_ip`, or `manual` evidence by default.
  Administrators can opt into weak-only automatic enforcement globally
  (`allowWeakAlone`) or per confidence rule.
- A per-detection cooldown suppresses repeat notifications and enforcement while
  the same detection is within its cooldown window.

## Dashboard

- **Verification** (`views/dashboard/altguard.*`) configures the panel, roles,
  join DMs, VPN/proxy detection, logging, exemptions, data deletion, and the
  legacy same-server alt review queue.
- **Alt Detection** (`views/dashboard/altdetect.*`) configures cross-server
  matching, evidence weights, confidence rules, exemptions, the review queue,
  and account lookup. It is backed by `routes/api/data/guild-altdetect.js`.
- **Owner Intelligence** (`/owner/intelligence`) is owner-only and shows global
  totals, configured servers, top relationships, recent detections, recent
  bans, and audit activity. It never shows hashes. Access is audit-logged as
  `owner_intelligence_view`.

## Commands

| Command | Permission | Purpose |
| --- | --- | --- |
| `c.alt status` | Moderate Members | Configuration and queue counts. |
| `c.alt flags [status]` | Moderate Members | Recent detections. |
| `c.alt review <id> [dismiss\|exempt\|enforce]` | Moderate Members (Manage Server for exempt/enforce) | Resolve a detection. |
| `c.alt lookup <user>` | Manage Server | Linked accounts, bans, detections. |
| `c.alt exempt <user\|role> <id> [scope]` | Manage Server | Add an exemption. |
| `c.alt unexempt <exemptionId>` | Manage Server | Remove an exemption. |
| `c.alt purge <user> confirm` | Manage Server | Delete a user's IP-derived data. |

Detection notifications also include **Review**, **Dismiss**, **Exempt**, and
**Enforce** buttons. The buttons use the same guards as the commands.

## Configuration

Every guild stores its own `AltDetectionConfig`:

- Independent switches for `guild_ip`, `global_ip`, `subnet`, `shared_server`,
  `join_timing`, and `ban_pattern`, each with its own weight.
- `globalIpMatchingEnabled` is the global-IP opt-in; `useGlobalIpForConfidence`
  controls whether global-IP evidence contributes to scoring.
- `minConfidence` (direct) and `indirectMinConfidence` (multi-hop) thresholds.
- `allowIndirectDetection`, `allowIndirectNotification`, and
  `allowIndirectEnforcement` independently control multi-hop behavior.
- `allowGlobalIpAlone` and `allowWeakAlone` control automatic enforcement
  edge cases. Both default to off.
- `maxPathHops = -1` means unlimited depth, bounded by `maxAccountsPerCheck`;
  `maxRelationshipsPerNode` caps each node.
- `banTriggerDepth` and `retroDepth` are independent; `-1` means unlimited
  within the path cap. `retroBatchSize` controls how many active bans a queued
  retrospective page processes.
- `checkExistingMembersOnBan` selects ban-time existing-member scans or
  future-join scans. Future-join scans check the newest active bans up to
  `maxAccountsPerInvestigation` per join.
- `cooldownMinutes` suppresses repeat alerts/enforcement for a detection.
- Each confidence rule can set its own action, duration, review requirement,
  indirect permission, weak-only permission, and notification/log flags. Default
  bands ship with generated reason/message copy; blank fields fall back to the
  default for that band. The guild-level `requireReview` is the default for new
  rules; each rule's own switch decides whether it can act automatically.
- Failed dashboard saves reload the persisted config so the UI does not show
  unsaved values as if they were saved.

## Evidence and confidence

| Type | Default weight | Source |
| --- | --- | --- |
| `guild_ip` | 90 | Same-server verification hash. |
| `global_ip` | 70 | Versioned global hash match (opt-in matching). |
| `subnet` | 60 | Coarse network similarity. |
| `shared_server` | 25 | Other servers both accounts are observed in. |
| `join_timing` | 20 | Joins/verifications within 10 minutes in a shared server. |
| `ban_pattern` | 40 | Both accounts banned in two or more servers. |
| `manual` | 100 | Reserved for explicit moderator evidence. |

Edge confidence is a noisy-OR of evidence weights. Path confidence is
multiplicative: `100 * product(edge / 100)`, so multi-hop links decay. Confidence
labels are `low` below 50, `medium` from 50-79, and `high` at 80+. The
`confirmed` exemption scope additionally matches 100% links and links with
manual evidence.

Default rules: 0-49 none, 50-69 notify, 70-89 notify, 90-100 notify; every
non-none band is review-gated by default. Auto-enforcement requires the master
opt-in, a non-review rule, the guild's indirect-enforcement opt-in plus the
rule's indirect toggle for multi-hop detections, and non-exempt membership. A
lone global-IP match never auto-enforces unless **Allow global IP alone** is
explicitly enabled. Weak-only rules require the global or per-rule
**Allow weak-only** switch.

## IP intelligence provider

Detection always uses the built-in `local` provider on the bot host:

| Provider | Requirement | Notes |
| --- | --- | --- |
| `local` | - (no key) | Matches against free public datasets (Tor exit list + public VPN/datacenter IP lists) auto-downloaded by `startuptasks/schedulers/altGuardFeeds.js`, plus Team Cymru DNS ASN/hosting checks. Clears private/bogon IPs. |

No third-party API keys are used. Paid providers would require per-server BYOK
(admins entering their own key) and are not currently offered.

Results are cached in `IpLookupCache` keyed by the guild-scoped hash + provider
(24h TTL).

## Modes

- **VPN** - `off` / `monitor` (default) / `enforce`. In `enforce`, flagged members
  are blocked from verifying and asked to retry; after `vpnMaxAttempts` the
  configured `vpnAction` runs (warn / require_verification / timeout / kick / ban).
  Failed attempts reset once `vpnRetryTtlMinutes` passes without another
  attempt, and the retry link sent to the member lasts that long.
- **Required verification** - when `verificationRequired` is on with `warn` or
  `kick`, each new join schedules an `unverified_check` job for
  `unverifiedGraceDays` later. Existing members, staff, and exemptions are
  skipped.
- **Alt** - review-only by default (`altAutoAction = none`). Optional action runs
  only when detection is enabled and confidence >= `altConfidenceMin`. These
  verification-time settings are edited under Verification → Review & data.
  `altDetectionEnabled` follows the Alt Detection master switch only when that
  switch changes.
- **Cross-server alt detection** - matching is opt-in per server; the global
  hash is still collected. Enforcement is opt-in and server-specific.

## Environment variables

Optional: `ALTGUARD_HASH_SECRET` (falls back to `SESSION_SECRET`),
`ALTGUARD_TOKEN_SECRET` (falls back to `SESSION_SECRET`).

Global hash secret (auto-generated into `.env` if missing):

- `ALTGUARD_GLOBAL_HASH_SECRET_V1`
- `ALTGUARD_GLOBAL_HASH_VERSION` (default `v1`)
- Additional active versions can be supplied as `ALTGUARD_GLOBAL_HASH_SECRET_V2`, etc.

Rotation is environment-only: add the new `..._V2` secret and set
`ALTGUARD_GLOBAL_HASH_VERSION=v2`; new verifications store v2 while matching
still checks all configured versions. To retire a version, remove its secret
from `.env` and restart. Existing rows for that version can no longer match;
they remain stored until explicitly purged. Removing the secret does not expose
or rewrite old hashes.

Local provider (all optional): `ALTGUARD_LOCAL_DIR` (where datasets are stored;
defaults to `L:\cassie-altguard-feeds` if the `L:` drive exists, else
`./data/altguard-feeds`), `TOR_EXIT_LIST_URL`, `ALTGUARD_VPN_LIST_URL`,
`ALTGUARD_DC_LIST_URL`, `TOR_EXIT_LIST_PATH` (extra local file).

## Data model

Verification / VPN / legacy review:
`AltGuardConfig`, `AltGuardExemption`, `MemberVerification`, `IpAssociation`,
`AltFlag`, `IpLookupCache`, `VerificationLog`.

Alt detection / intelligence:
`GlobalIpAssociation`, `AltDetectionConfig`, `AltEnforcementRule`,
`AltExemption`, `AltAccount`, `AltObservation`, `AltEvidence`,
`AltRelationship`, `AltBan`, `AltDetection`, `AltNotification`, `AltJob`,
`AltAuditLog` (see `prisma/schema.prisma`).

A PostgreSQL partial unique index, `AltEvidence_global_unique`, enforces
uniqueness for global (`guildId IS NULL`) evidence on `(pairKey, type)` because
Prisma cannot express partial indexes in the schema. Apply it with
`scripts/ensure-alt-evidence-index.sql`; the script first deduplicates existing
global rows and is safe to re-run.

## Background work

- `events/altBanAdd.js` / `events/altBanRemove.js` record ban state.
- `events/altJoinObservation.js` records join timing when alt detection is on.
- `events/altJoinDetection.js` performs future-join checks when existing-member
  checks are disabled.
- `startuptasks/schedulers/altDetectionJobs.js` drains durable scan jobs and
  reaps stale jobs. It also resets detections stuck in `actioning` every 10
  minutes. Supported jobs: `ban_scan`, `relationship_recompute`, `retro_scan`,
  and `unverified_check`.
- `retro_scan` processes `retroBatchSize` active bans per job, enqueues the next
  cursor page, records per-ban failures, and enqueues a retry job for failed
  bans instead of silently marking the page complete.
- `lib/alt/signals.js` records shared-server, join-timing, and ban-pattern
  evidence during scans, only for enabled signals.
- `lib/alt/enforcer.js` supports both automatic enforcement and explicit
  moderator-confirmed enforcement (`manual: true`). It checks bot permissions
  and role hierarchy, atomically claims a detection before acting, and releases
  the claim if the Discord action fails. Stale `actioning` states are reset by
  the job scheduler.