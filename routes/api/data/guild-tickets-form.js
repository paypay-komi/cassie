const db = require("../../../db");
const tickets = require("../../../lib/tickets");
const { requireGuildAccess } = require("../../../lib/guildGuard");
const { getLogger } = require("../../../lib/logger");

const log = getLogger("TicketFormAPI");

function bad(res, error, status = 400) {
	return res.status(status).json({ ok: false, error });
}

function cleanQuestion(value) {
	return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

module.exports = {
	path: "/api/data/guild-tickets-form",
	method: "post",

	handler: async (req, res) => {
		if (!req.session?.user) {
			return res.status(401).json({ ok: false, error: "unauthorized" });
		}

		const { guildId, panelId, optionId, action, fieldId, question, required } = req.body || {};
		if (!guildId || !panelId || !optionId || !action) {
			return bad(res, "missing guildId, panelId, optionId, or action");
		}
		if (!["add", "update", "remove"].includes(action)) return bad(res, "invalid action");
		if (required !== undefined && typeof required !== "boolean") return bad(res, "required must be true or false");

		const guard = await requireGuildAccess(req.session, guildId, req.app?.locals?.client);
		if (!guard.ok) return res.status(guard.status).json({ ok: false, error: guard.error });

		try {
			const prisma = db.prisma;
			const panel = await prisma.ticketPanel.findFirst({
				where: { id: panelId, guildId },
				include: { options: true },
			});
			if (!panel) return bad(res, "ticket panel not found", 404);
			const option = panel.options.find((item) => item.id === optionId);
			if (!option) return bad(res, "ticket option not found", 404);

			if (action === "add") {
				// The option `tickets form` edits keeps using the shared default form.
				const main = await tickets.getPanel(prisma, guildId);
				const formName = main?.options?.[0]?.id === option.id ? "default" : `option-${option.id}`;
				const result = await tickets.addFormQuestion(prisma, guildId, option, {
					question: cleanQuestion(question),
					required: required ?? true,
					formName,
				});
				if (result.error) return bad(res, result.error);
				return res.json({ ok: true, field: result.field });
			}

			const form = await tickets.getOptionForm(prisma, option);
			const field = form?.guildId === guildId ? form.fields.find((item) => item.id === fieldId) : null;
			if (!field) return bad(res, "form question not found", 404);

			if (action === "remove") {
				await prisma.ticketFormField.delete({ where: { id: field.id } });
				return res.json({ ok: true, fieldId: field.id });
			}

			const data = {};
			if (question !== undefined) {
				const label = cleanQuestion(question);
				if (!label) return bad(res, "Enter a question.");
				if (label.length > tickets.MAX_FORM_QUESTION_LENGTH) {
					return bad(res, `Questions must be ${tickets.MAX_FORM_QUESTION_LENGTH} characters or fewer.`);
				}
				data.label = label;
			}
			if (required !== undefined) data.required = required;
			if (!Object.keys(data).length) return bad(res, "no changes provided");
			const updated = await prisma.ticketFormField.update({ where: { id: field.id }, data });
			return res.json({ ok: true, field: updated });
		} catch (err) {
			log.error("Ticket form update failed: " + err.message);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
