// Idempotently ensure a member who is already verified in the database actually
// has the configured verified role. Never throws.
async function ensureVerifiedRole(member, cfg, reason = "Alt-guard: verified") {
	if (!cfg?.verifyRoleId) return { ok: true, hasRole: true, added: false };

	if (member?.roles?.cache?.has?.(cfg.verifyRoleId)) {
		return { ok: true, hasRole: true, added: false };
	}
	if (!member) {
		return { ok: false, hasRole: false, added: false, error: "member_unavailable" };
	}

	try {
		await member.roles.add(cfg.verifyRoleId, reason);
	} catch (err) {
		return {
			ok: false,
			hasRole: false,
			added: false,
			error: err?.message || String(err),
		};
	}

	if (cfg.unverifiedRoleId) {
		await member.roles.remove(cfg.unverifiedRoleId, reason).catch(() => {});
	}

	return { ok: true, hasRole: true, added: true };
}

module.exports = { ensureVerifiedRole };
