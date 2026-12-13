const { ChannelType, PermissionsBitField } = require("discord.js");
const db = require("../../db");
const counters = require("../../lib/counters");
const { say, ERR, OK } = require("../../lib/v2Panel");

module.exports = {
	commandId: "166ebc5c-2dca-445e-82f4-e8552e1a5782",
	name: "counter",
	description: "Create a voice channel that shows a server stat.",
	slash: false,
	category: {
		name: "Automation",
		emoji: "📌",
		description: "Automated server behaviours.",
		order: 25,
	},
	requiredUserPermissions: [PermissionsBitField.Flags.ManageChannels],
	async execute(message, args) {
		const action = (args[0] || "list").toLowerCase();
		if (action === "list") {
			const rows = await db.prisma.statCounter.findMany({ where: { guildId: message.guildId } });
			if (!rows.length) return message.reply(say("No stat counters yet.\n`counter create members`"));
			return message.reply(say(rows.map((row) => `<#${row.channelId}> · ${row.kind}`).join("\n")));
		}
		if (action === "remove" || action === "delete") {
			const channel = message.mentions.channels.first();
			const id = channel?.id || args[1];
			const row = await db.prisma.statCounter.findFirst({
				where: { guildId: message.guildId, channelId: id },
			});
			if (!row) return message.reply(say("Mention a counter channel.", ERR));
			await db.prisma.statCounter.delete({ where: { id: row.id } });
			const voice = message.guild.channels.cache.get(row.channelId);
			if (voice) await voice.delete("Stat counter removed").catch(() => {});
			return message.reply(say("Counter removed.", OK));
		}
		if (action !== "create") {
			return message.reply(say("Usage: `counter create <members|humans|bots|boosts|role|goal> [@role] [goal] [step]`\n`counter list` · `counter remove #channel`", ERR));
		}

		const kind = (args[1] || "").toLowerCase();
		if (!counters.KINDS.has(kind)) {
			return message.reply(say("Kind must be members, humans, bots, boosts, role, or goal.", ERR));
		}
		const count = await db.prisma.statCounter.count({ where: { guildId: message.guildId } });
		if (count >= 10) return message.reply(say("This server already has 10 counters.", ERR));

		let roleId = null;
		let goal = null;
		let step = null;
		if (kind === "role") {
			roleId = message.mentions.roles.first()?.id || null;
			if (!roleId) return message.reply(say("Mention the role to count.", ERR));
		}
		if (kind === "goal") {
			const numbers = args.map(Number).filter((n) => Number.isInteger(n) && n > 0);
			goal = numbers[0];
			step = numbers[1] || null;
			if (!goal) return message.reply(say("Usage: `counter create goal <number> [step]`", ERR));
		}

		const template = counters.DEFAULT_TEMPLATES[kind];
		const preview = counters.renderCounterName({ kind, template, goal, step }, 0);
		const channel = await message.guild.channels.create({
			name: preview,
			type: ChannelType.GuildVoice,
			permissionOverwrites: [{
				id: message.guild.id,
				deny: [PermissionsBitField.Flags.Connect],
			}],
			reason: "Stat counter",
		});
		await db.prisma.statCounter.create({
			data: {
				guildId: message.guildId,
				channelId: channel.id,
				kind,
				roleId,
				template,
				goal,
				step,
			},
		});
		return message.reply(say(`Created ${channel}. It refuses joins so it can stay a sign. Names update about every 10 minutes.`, OK));
	},
};
