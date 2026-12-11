const { requireGuildAccess } = require("../../../lib/guildGuard");
const {
	createRoleLink,
	updateRoleLink,
	deleteRoleLink,
	syncGuildRoleLinks,
} = require("../../../lib/roleLinks");

function bad(res, error) {
	return res.status(400).json({ ok: false, error });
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

			if (action === "delete") {
				if (!id) return bad(res, "missing id");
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