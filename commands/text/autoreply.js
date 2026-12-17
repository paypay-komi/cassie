const { PermissionsBitField } = require("discord.js");
const db = require("../../db");
const replies = require("../../lib/autoreply");
const { neuterPings } = require("../../lib/publicText");
const { buildMessage } = require("../../lib/v2Reply");

module.exports = {
	commandId: "ed990779-570b-4aec-951d-8708af2f72c6",
	name: "autoreply",
	aliases: ["arep"],
	description: "Reply automatically when a message matches a trigger.",
	slash: false,
	category: {
		name: "Automation",
		emoji: "📌",
		description: "Automated server behaviours.",
		order: 25,
	},
	async execute(message, args) {
		const action = (args[0] || "list").toLowerCase();
		const manage = message.member.permissions.has(PermissionsBitField.Flags.ManageGuild);
		if (action === "list") {
			const rows = await db.prisma.autoReply.findMany({
				where: { guildId: message.guildId },
				orderBy: { createdAt: "asc" },
				take: 20,
			});
			if (!rows.length) return message.reply(buildMessage("No auto replies yet."));
			const lines = rows.map((row) => `\`${row.id.slice(-6)}\` **${row.trigger}** (${row.matchMode})${row.enabled ? "" : " · off"}`);
			return message.reply(buildMessage(lines.join("\n")));
		}
		if (!manage) return message.reply(buildMessage("You need Manage Server to change auto replies."));
		if (action === "remove" || action === "delete") {
			const token = args[1];
			const rows = await db.prisma.autoReply.findMany({ where: { guildId: message.guildId } });
			const row = rows.find((item) => item.id === token || item.id.endsWith(token) || item.trigger.toLowerCase() === args.slice(1).join(" ").toLowerCase());
			if (!row) return message.reply(buildMessage("Name the trigger or the short id."));
			await db.prisma.autoReply.delete({ where: { id: row.id } });
			replies.invalidateReplies(message.guildId);
			return message.reply(buildMessage("Auto reply removed."));
		}
		if (action !== "add") {
			return message.reply(buildMessage("Usage: `autoreply add [--exact|--starts] trigger | response`\n`autoreply list` · `autoreply remove <trigger>`"));
		}
		const count = await db.prisma.autoReply.count({ where: { guildId: message.guildId } });
		if (count >= 25) return message.reply(buildMessage("This server already has 25 auto replies."));
		const parsed = replies.parseAutoReply(args.slice(1));
		if (parsed.error) return message.reply(buildMessage("Usage: `autoreply add hello | Hi there`\nFlags: `--exact` or `--starts`."));
		const row = await db.prisma.autoReply.create({
			data: {
				guildId: message.guildId,
				trigger: parsed.trigger,
				response: neuterPings(parsed.response),
				matchMode: parsed.matchMode,
			},
		});
		replies.invalidateReplies(message.guildId);
		return message.reply(buildMessage(`Saved **${row.trigger}** (${row.matchMode}).`));
	},
};
