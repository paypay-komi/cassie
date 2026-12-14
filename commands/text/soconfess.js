const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const { category, hop, snowflake } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11cf",
	name: "soconfess",
	aliases: ["pawconfess"],
	description: "Confession queue with approval, reply threads, blocks, and a role ping.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "queue").toLowerCase();
		const prisma = message.client.db.prisma;
		const flags = runtime.permFlags(message.member);
		if (action === "channel" || action === "review") {
			if (!community.configAllowed(flags)) return message.reply(hop("🥕 You need Manage Server for that."));
			const id = snowflake(args[1]) || message.channelId;
			const key = action === "review" ? "confessReviewId" : "confessChannelId";
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => ({ ...cfg, [key]: id }));
			return message.reply(hop(`🐰 ${action === "review" ? "Review" : "Public"} channel saved.`, { egg: true }));
		}
		if (action === "ping") {
			if (!community.configAllowed(flags)) return message.reply(hop("🥕 You need Manage Server for that."));
			const id = snowflake(args[1]);
			await runtime.mergeConfig(message.client, message.guildId, "community", (cfg) => ({ ...cfg, confessPingRoleId: id }));
			return message.reply(hop(id ? "🐰 Approved confessions can ping that role." : "🥕 Mention a role.", { egg: true }));
		}
		if (action === "block" || action === "unblock") {
			const blockedId = snowflake(args[1]);
			if (!blockedId || blockedId === message.author.id) return message.reply(hop("🥕 Mention someone else to block."));
			if (action === "block") {
				await prisma.serveropsConfessionBlock.upsert({
					where: { guildId_userId_blockedId: { guildId: message.guildId, userId: message.author.id, blockedId } },
					create: { guildId: message.guildId, userId: message.author.id, blockedId },
					update: {},
				});
			} else {
				await prisma.serveropsConfessionBlock.deleteMany({ where: { guildId: message.guildId, userId: message.author.id, blockedId } });
			}
			return message.reply(hop(action === "block" ? "🐰 They can't reply on your confessions." : "🐰 Block lifted.", { egg: true }));
		}
		if (action === "send") {
			const content = args.slice(1).join(" ").trim().slice(0, 800);
			if (content.length < 10) return message.reply(hop("🥕 Write at least 10 characters."));
			const cfg = runtime.bag(await runtime.loadConfig(message.client, message.guildId), "community");
			if (!cfg.confessReviewId) return message.reply(hop("🥕 A manager still needs `soconfess review`."));
			const row = await prisma.serveropsConfession.create({
				data: { guildId: message.guildId, authorId: message.author.id, content, pingRoleId: cfg.confessPingRoleId || null },
			});
			const channel = message.guild.channels.cache.get(cfg.confessReviewId);
			const buttons = new ActionRowBuilder().addComponents(
				new ButtonBuilder().setCustomId(`serverops:confess:ok:${row.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
				new ButtonBuilder().setCustomId(`serverops:confess:no:${row.id}`).setLabel("Deny").setStyle(ButtonStyle.Danger),
				new ButtonBuilder().setCustomId(`serverops:confess:re:${row.id}`).setLabel("Thread").setStyle(ButtonStyle.Secondary),
			);
			if (channel?.isTextBased()) {
				await channel.send({
					content: `🐰 **Confession waiting** (\`${row.id.slice(-6)}\`)\n${content}`,
					components: [buttons],
					allowedMentions: { parse: [] },
				}).catch(() => {});
			}
			if (message.deletable) await message.delete().catch(() => {});
			return null;
		}
		if (action === "queue" || action === "approve" || action === "deny") {
			if (!community.reviewAllowed(flags)) return message.reply(hop("🥕 You need Manage Messages for the queue."));
			if (action === "queue") {
				const rows = await prisma.serveropsConfession.findMany({ where: { guildId: message.guildId, status: "queued" }, take: 10 });
				if (!rows.length) return message.reply(hop("🐰 No confessions waiting."));
				return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.content.slice(0, 80)}`).join("\n"), { egg: true }));
			}
			const rows = await prisma.serveropsConfession.findMany({ where: { guildId: message.guildId } });
			const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
			if (!row) return message.reply(hop("🥕 Name a confession id."));
			const decision = community.decideReview({ flags, response: args.slice(2).join(" ") || (action === "approve" ? "Posted." : "") }, action);
			if (!decision.ok) return message.reply(hop(`🥕 ${decision.reason}.`));
			await prisma.serveropsConfession.update({ where: { id: row.id }, data: { status: decision.status, response: decision.response } });
			if (decision.status === "approved") {
				const cfg = runtime.bag(await runtime.loadConfig(message.client, message.guildId), "community");
				const channel = message.guild.channels.cache.get(cfg.confessChannelId || cfg.confessReviewId);
				const ping = row.pingRoleId ? `<@&${row.pingRoleId}> ` : "";
				const buttons = new ActionRowBuilder().addComponents(
					new ButtonBuilder().setCustomId(`serverops:confess:re:${row.id}`).setLabel("Reply in thread").setStyle(ButtonStyle.Secondary),
				);
				if (channel?.isTextBased()) {
					const sent = await channel.send({
						content: `${ping}🐰 **Confession**\n${row.content}\n_${decision.response}_`,
						components: [buttons],
						allowedMentions: row.pingRoleId ? { parse: [], roles: [row.pingRoleId] } : { parse: [] },
					}).catch(() => null);
					if (sent) await prisma.serveropsConfession.update({ where: { id: row.id }, data: { messageId: sent.id } });
				}
			}
			return message.reply(hop(`🐰 Marked ${decision.status}.`, { egg: true }));
		}
		return message.reply(hop("🥕 Try `send`, `queue`, `approve`, `deny`, `block`, `channel`, `review`, or `ping`."));
	},
};
