const community = require("../../lib/serverops/community");
const { category, hop } = require("../../lib/serverops/kit");

function delayOf(token) {
	const match = /^(\d+)([smhd])$/.exec(String(token || "").toLowerCase());
	if (!match) return null;
	const n = Number(match[1]);
	const unit = { s: 1, m: 60, h: 3600, d: 86400 }[match[2]];
	return n * unit;
}

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11cc",
	name: "soremind",
	aliases: ["pawremind"],
	description: "Save reminder presets, including a nudge for when a command is ready.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		const where = { guildId: message.guildId, userId: message.author.id };
		if (action === "list") {
			const rows = await prisma.serveropsReminderPreset.findMany({ where, take: 20 });
			if (!rows.length) return message.reply(hop("🥕 No presets. `soremind when daily 24h Carrots are ready` saves one."));
			return message.reply(hop(rows.map((row) => `**${row.name}**${row.readyCommand ? ` · after ${row.readyCommand}` : ""} — ${row.message}`).join("\n"), { egg: true }));
		}
		if (action === "clear") {
			await prisma.serveropsReminderPreset.deleteMany({ where });
			return message.reply(hop("🐰 Presets cleared.", { egg: true }));
		}
		if (action === "remove") {
			const name = String(args[1] || "").toLowerCase();
			await prisma.serveropsReminderPreset.deleteMany({ where: { ...where, name } });
			return message.reply(hop("🐰 Preset removed if it was yours.", { egg: true }));
		}
		if (action === "add" || action === "when") {
			const readyCommand = action === "when" ? args[1] : null;
			const delayToken = action === "when" ? args[2] : args[2];
			const name = action === "when" ? args[1] : args[1];
			const messageText = args.slice(action === "when" ? 3 : 3).join(" ");
			const parsed = community.parsePreset(name, delayOf(delayToken), messageText, readyCommand);
			if (!parsed.ok) return message.reply(hop("🥕 Usage: `soremind add nap 10m Rest your paws` or `soremind when daily 24h Daily is ready`."));
			await prisma.serveropsReminderPreset.upsert({
				where: { guildId_userId_name: { guildId: message.guildId, userId: message.author.id, name: parsed.name } },
				create: { guildId: message.guildId, userId: message.author.id, ...parsed },
				update: parsed,
			});
			return message.reply(hop(`🐰 Preset **${parsed.name}** saved. \`soremind use ${parsed.name}\` plants a real reminder.`, { egg: true }));
		}
		if (action === "use") {
			const name = String(args[1] || "").toLowerCase();
			const preset = await prisma.serveropsReminderPreset.findUnique({
				where: { guildId_userId_name: { guildId: message.guildId, userId: message.author.id, name } },
			});
			if (!preset) return message.reply(hop("🥕 That preset isn't yours."));
			const remindAt = new Date(Date.now() + Math.max(60, preset.delaySec || 60) * 1000);
			await prisma.reminder.create({
				data: {
					userId: message.author.id,
					content: preset.readyCommand ? `${preset.message} (\`${preset.readyCommand}\` should be ready)` : preset.message,
					remindAt,
					remindInChannel: true,
					channelId: message.channelId,
				},
			});
			return message.reply(hop(`🐰 I'll nudge you <t:${Math.floor(remindAt.getTime() / 1000)}:R>.`, { egg: true }));
		}
		return message.reply(hop("🥕 Try `add`, `when`, `use`, `remove`, `clear`, or `list`."));
	},
};
