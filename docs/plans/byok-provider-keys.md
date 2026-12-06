---
plan name: byok-provider-keys
plan description: Secure external lookup credentials
plan status: active
---

## Idea
Add BYOK (bring-your-own-key) support for paid IP-intelligence providers while keeping the built-in local provider as the free default. Guild admins can select ipinfo, proxycheck, or IPQualityScore in the Alt-Guard dashboard, paste their own API key, and the bot uses that key only for their guild. Keys are encrypted at rest with AES-256-GCM, never returned to the client or written to logs, and can be tested or cleared from the dashboard. Access is gated by a simple per-guild entitlement flag granted manually for now. No payment, checkout, or subscription code is in scope; Discord SKUs will be handled later, so keep a clean hook for entitlement sync. If a guild is not entitled, no key is stored, decryption fails, or the provider errors, verification falls back to the local provider so verification never breaks.

## Implementation
- Add ProviderCredential (guildId, provider, ciphertext, iv, authTag, keyVersion, keyLast4, createdBy, createdAt, updatedAt; unique guildId+provider) and GuildEntitlement (guildId unique, plan, status, grantedBy, grantedAt, expiresAt, notes) Prisma models plus migration. Do not add payment or SKU fields.
- Create lib/byokCrypto.js using AES-256-GCM with a versioned master key from BYOK_ENCRYPTION_KEY, a random IV per encryption, auth-tag verification, and helpers that never log or return plaintext.
- Create lib/entitlements.js with getGuildPlan, hasPaidAccess, grant, and revoke; default to free, handle expiry, and expose a documented hook for future Discord SKU entitlement sync.
- Add an owner-only command (for example byok grant|revoke|status <guildId>) to manage entitlements manually with moderator-log audit entries and no billing code.
- Extend the Alt-Guard VPN dashboard section: when entitled show a provider picker (local, ipinfo, proxycheck, ipqualityscore) plus a masked key input with Save, Test, and Clear controls and last-4/status display; when not entitled show a not-available note and keep local selected.
- Add authenticated actions under routes/api/data/guild-altguard.js using requireGuildAccess to save, test, and clear provider keys; validate guild access, rate-limit, encrypt before write, and redact secrets from every response.
- Implement provider key testing: run a harmless lookup with the submitted key and return only ok or error plus provider status; do not persist a key until the test passes unless the admin explicitly forces a save.
- Wire provider resolution in routes/api/verify.js: use local by default; when the guild is entitled and a stored provider key exists, decrypt and pass it to ipIntel.lookup; on missing entitlement, missing key, decrypt failure, or provider error fall back to local and log the fallback without secrets.
- Handle data lifecycle and security: delete credentials on revoke and on purge-user/purge-guild, support master-key rotation through keyVersion, exclude secrets from logs, and add tests for crypto round-trip and tamper detection, entitlement gating, secret redaction, and local fallback.
- Update docs/alt-guard.md and dashboard copy: local is free and default; BYOK providers require an entitlement that is currently granted manually; Discord SKUs and payments are intentionally out of scope for this phase.

## Required Specs
<!-- SPECS_START -->
<!-- SPECS_END -->
