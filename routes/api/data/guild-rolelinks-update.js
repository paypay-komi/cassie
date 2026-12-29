const { requireGuildAccess } = require("../../../lib/guildGuard");
const { getGuildRoles } = require("../../../lib/guildRoles");
const {
	getRoleLink,
	createRoleLink,
	updateRoleLink,
	deleteRoleLink,
	syncGuildRoleLinks,
} = require("../../../lib/roleLinks");

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
}

// Returns an error message when a role is missing from the guild or managed.
async function checkRoles(client, guildId, roleIds) {
	const guild = await getGuildRoles(client, guildId);
	if (!guild) return "Could not load this server's roles.";
	for (const roleId of roleIds) {
		const role = guild.roles.get(String(roleId));
		if (!role) return "One of the selected roles does not exist in this server.";
		if (role.managed) return "Managed roles cannot be used in role links.";
	}
	return null;
}

module.exports = {
	path: "/api/data/guild-rolelinks-update",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, action, id } = req.body || {};
		if (!guildId || !action) return bad(res, "missing required fields");

		const guard = await requireGuildAccess(
			req.session,
			guildId,
			req.app?.locals?.client,
		);
		if (!guard.ok) {
			return res.status(guard.status).json({ ok: false, error: guard.error });
		}

		try {
			if (action === "sync") {
				const result = await syncGuildRoleLinks(
					req.app?.locals?.client,
					guildId,
				);
				if (!result.ok) return bad(res, result.error);
				return res.json({ ok: true, ...result });
			}

			if (action === "delete" || action === "update") {
				if (!id || typeof id !== "string") return bad(res, "missing id");
				// Link IDs are global, so make sure this one belongs to the guild.
				const existing = await getRoleLink(id);
				if (!existing || existing.guildId !== guildId) {
					return res.status(404).json({ ok: false, error: "role link not found" });
				}
			}

			if (action === "delete") {
				await deleteRoleLink(id);
				return res.json({ ok: true });
			}

			const payload = {
				guildId,
				name: req.body.name,
				targetRoleId: req.body.targetRoleId,
				sourceRoleIds: req.body.sourceRoleIds,
				enabled: req.body.enabled,
			};

			if (action === "create" || action === "update") {
				// Only check roles being written, so toggling an older link still works.
				const roleIds = [];
				if (payload.targetRoleId) roleIds.push(payload.targetRoleId);
				if (Array.isArray(payload.sourceRoleIds)) roleIds.push(...payload.sourceRoleIds);
				if (roleIds.length) {
					const error = await checkRoles(req.app?.locals?.client, guildId, roleIds);
					if (error) return bad(res, error);
				}
			}

			if (action === "create") {
				const link = await createRoleLink(payload);
				syncGuildRoleLinks(req.app?.locals?.client, guildId).catch(() => {});
				return res.json({ ok: true, link });
			}

			if (action === "update") {
				if (!id) return bad(res, "missing id");
				const link = await updateRoleLink(id, payload);
				syncGuildRoleLinks(req.app?.locals?.client, guildId).catch(() => {});
				return res.json({ ok: true, link });
			}

			return bad(res, "invalid action");
		} catch (err) {
			if (err?.code === "P2002") {
				return bad(res, "That name or target role is already linked.");
			}
			return bad(res, err.message || "Could not save role link.");
		}
	},
};