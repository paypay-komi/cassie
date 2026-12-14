const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const { category, hop, snowflake } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11ce",
	name: "sosuggest",
	aliases: ["pawsuggest"],
	description: "Review-first suggestions with an approve or deny response and a discussion thread.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "queue").toLowerCase();
		const prisma = message.client.db.prisma;
		const flags = runtime.permFlags(message.member);
		if (action === "channel") {
			if (!community.configAllowed(flags)) return message.reply(hop("🥕 You need Manage Server to pick the review channel."));
			const id = snowflake(args[1]) || message.channelId;
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => ({ ...cfg, suggestChannelId: id }));
			return message.reply(hop(`🐰 Suggestions wait in <#${id}> until a mod answers.`, { egg: true }));
		}
		if (action === "send") {
			const content = args.slice(1).join(" ").trim().slice(0, 800);
			if (content.length < 10) return message.reply(hop("🥕 Write at least 10 characters."));
			const cfg = runtime.bag(await runtime.loadConfig(message.client, message.guildId), "community");
			if (!cfg.suggestChannelId) return message.reply(hop("🥕 A manager still needs `sosuggest channel`."));
			const row = await prisma.serveropsSuggestion.create({
				data: { guildId: message.guildId, authorId: message.author.id, content },
			});
			const channel = message.guild.channels.cache.get(cfg.suggestChannelId);
			const buttons = new ActionRowBuilder().addComponents(
				new ButtonBuilder().setCustomId(`serverops:sug:ok:${row.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
				new ButtonBuilder().setCustomId(`serverops:sug:no:${row.id}`).setLabel("Deny").setStyle(ButtonStyle.Danger),
			);
			if (channel?.isTextBased()) {
				const sent = await channel.send({
					content: `🐰 **Suggestion waiting**\n${content}\nFrom <@${message.author.id}>`,
					components: [buttons],
					allowedMentions: { parse: [], users: [message.author.id] },
				}).catch(() => null);
				if (sent) await prisma.serveropsSuggestion.update({ where: { id: row.id }, data: { reviewMessageId: sent.id } });
			}
			return message.reply(hop(`🐰 Suggestion queued (\`${row.id.slice(-6)}\`). It stays in review first.`, { egg: true }));
		}
		if (action === "queue") {
			if (!community.reviewAllowed(flags)) return message.reply(hop("🥕 You need Manage Messages to see the queue."));
			const rows = await prisma.serveropsSuggestion.findMany({ where: { guildId: message.guildId, status: "queued" }, take: 10 });
			if (!rows.length) return message.reply(hop("🐰 The review burrow is empty."));
			return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.content.slice(0, 80)}`).join("\n"), { egg: true }));
		}
		if (action === "approve" || action === "deny") {
			const rows = await prisma.serveropsSuggestion.findMany({ where: { guildId: message.guildId } });
			const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
			if (!row) return message.reply(hop("🥕 Name a suggestion id from the queue."));
			const decision = community.decideReview({ flags, response: args.slice(2).join(" ") }, action);
			if (!decision.ok) return message.reply(hop(`🥕 ${decision.reason}.`));
			await prisma.serveropsSuggestion.update({ where: { id: row.id }, data: { status: decision.status, response: decision.response } });
			return message.reply(hop(`🐰 Marked ${decision.status}. ${decision.response}`, { egg: true }));
		}
		if (action === "thread") {
			if (!community.reviewAllowed(flags)) return message.reply(hop("🥕 You need Manage Messages to open a discussion thread."));
			const rows = await prisma.serveropsSuggestion.findMany({ where: { guildId: message.guildId } });
			const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
			if (!row?.reviewMessageId) return message.reply(hop("🥕 That suggestion has no review message to thread."));
			const cfg = runtime.bag(await runtime.loadConfig(message.client, message.guildId), "community");
			const channel = message.guild.channels.cache.get(cfg.suggestChannelId);
			const review = await channel?.messages?.fetch(row.reviewMessageId).catch(() => null);
			const thread = await review?.startThread({ name: `suggestion ${row.id.slice(-4)}` }).catch(() => null);
			if (!thread) return message.reply(hop("🥕 I couldn't open a thread. Check that I can create public threads there."));
			await prisma.serveropsSuggestion.update({ where: { id: row.id }, data: { threadId: thread.id } });
			return message.reply(hop("🐰 Discussion thread is open.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `send`, `queue`, `approve`, `deny`, `thread`, or `channel`."));
	},
};
