const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const db = require("../../../db");

const STATUSES = new Set([
	"pending",
	"notified",
	"reviewed",
	"dismissed",
	"exempt",
	"actioned",
]);

function fmtDate(value) {
	if (!value) return "-";
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? "-" : `<t:${Math.floor(date.getTime() / 1000)}:R>`;
}

module.exports = {
	commandId: "b10ebd98-a5c8-4715-8a06-f020be54429b",
	name: "flags",
	parent: "alt",
	aliases: ["list", "queue"],
	description: "List recent alt detections.",
	usage: "alt flags [pending|notified|reviewed|dismissed|exempt|actioned|all]",
	requiredUserPermissions: [PermissionsBitField.Flags.ModerateMembers],
	dmUse: false,

	async execute(message, args) {
		const prisma = db.prisma;
		const guildId = message.guildId;
		const filter = (args[0] || "pending").toLowerCase();
		let where = { guildId };
		if (filter === "pending") where.status = { in: ["pending", "notified"] };
		else if (filter === "all") where = { guildId };
		else if (STATUSES.has(filter)) where.status = filter;
		else {
			return message.reply(
				buildMessage(
					`Unknown status \`${filter}\`. Use \`pending\`, \`notified\`, \`reviewed\`, \`dismissed\`, \`exempt\`, \`actioned\`, or \`all\`.`,
					0xe05252,
				),
			);
		}

		const rows = await prisma.altDetection.findMany({
			where,
			orderBy: { createdAt: "desc" },
			take: 10,
		});
		if (!rows.length) {
			return message.reply(
				buildMessage(
					`No ${filter === "all" ? "" : filter + " "}detections.`,
					0x57f287,
				),
			);
		}

		const lines = [`## Alt detections (${filter})`];
		for (const row of rows) {
			const evidence = (row.types || []).join(", ") || "unknown";
			lines.push(
				`**<@${row.targetUserId}>** - ${row.confidence}% ${row.confidenceLabel}, ${row.hops} hop${row.hops === 1 ? "" : "s"}, \`${row.status}\``,
			);
			if (row.bannedUserId) lines.push(`Banned account: <@${row.bannedUserId}>`);
			lines.push(`Evidence: ${evidence} - ${fmtDate(row.createdAt)}`);
			lines.push(`\`${row.id}\``);
		}
		if (rows.length === 10) lines.push("_Showing the 10 most recent. Narrow by status or use the dashboard._");
		lines.push("", "`alt review <id> [dismiss|exempt|enforce]`");
		return message.reply(buildMessage(lines.join("\n"), 0xfaa61a));
	},
};