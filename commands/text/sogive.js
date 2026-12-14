const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const parseTime = require("../../lib/parseTime");
const runtime = require("../../lib/serverops/runtime");
const community = require("../../lib/serverops/community");
const { category, hop, snowflake } = require("../../lib/serverops/kit");
const { buildPanel } = require("../../lib/v2Reply");
const { DEFAULT_ACCENT } = require("../../lib/serverops/copy");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11d0",
	name: "sogive",
	aliases: ["pawgive"],
	description: "Burrow giveaways with bonus role entries, carrot or item prizes, and a public page.",
	slash: false,
	category,
	async execute(message, args) {
		if (!message.guild) return message.reply(hop("🥕 This burrow command only works inside a server."));
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		const flags = runtime.permFlags(message.member);
		if (action === "list") {
			const rows = await prisma.serveropsGiveaway.findMany({ where: { guildId: message.guildId }, orderBy: { createdAt: "desc" }, take: 10 });
			if (!rows.length) return message.reply(hop("🥕 No burrow giveaways. `c.giveaway` is the simpler one."));
			return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` **${row.prize}**${row.ended ? " · ended" : ""}${row.global ? " · global" : ""}`).join("\n"), { egg: true }));
		}
		if (action === "enter") {
			const rows = await prisma.serveropsGiveaway.findMany({ where: { OR: [{ guildId: message.guildId }, { global: true }], ended: false }, take: 20 });
			const row = rows.find((item) => item.id.endsWith(args[1] || "") || item.id === args[1]);
			if (!row) return message.reply(hop("🥕 That giveaway isn't open."));
			if (!row.global && row.guildId !== message.guildId) return message.reply(hop("🥕 That giveaway isn't global."));
			await prisma.serveropsGiveawayEntry.upsert({
				where: { giveawayId_userId: { giveawayId: row.id, userId: message.author.id } },
				create: { giveawayId: row.id, userId: message.author.id, guildId: message.guildId },
				update: {},
			});
			return message.reply(hop("🐰 You're entered once. Bonus entries come from roles, not from hopping twice.", { egg: true }));
		}
		if (!community.configAllowed(flags)) return message.reply(hop("🥕 You need Manage Server to host a burrow giveaway."));
		if (action === "start") {
			const duration = parseTime(String(args[1] || ""));
			const winners = Number(args[2]);
			const prize = args.slice(3).join(" ").trim().slice(0, 200);
			if (duration == null || duration < 15000 || !Number.isInteger(winners) || winners < 1 || winners > 20 || !prize) {
				return message.reply(hop("🥕 Usage: `sogive start 1h 1 Carrot cake`."));
			}
			const endsAt = new Date(Date.now() + duration);
			const row = await prisma.serveropsGiveaway.create({
				data: { guildId: message.guildId, channelId: message.channelId, hostId: message.author.id, prize, winnerCount: winners, endsAt },
			});
			const buttons = new ActionRowBuilder().addComponents(
				new ButtonBuilder().setCustomId(`serverops:gw:${row.id}`).setLabel("Hop in").setStyle(ButtonStyle.Primary),
			);
			const sent = await message.channel.send(buildPanel(
				`🐰 **${prize}**\n${winners} winner${winners === 1 ? "" : "s"} · ends <t:${Math.floor(endsAt.getTime() / 1000)}:R>\nPress Hop in. Your paw counts once.`,
				[buttons],
				{ color: DEFAULT_ACCENT },
			)).catch(() => null);
			if (sent) await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { messageId: sent.id } });
			await runtime.award(prisma, message.guildId, message.author.id, "giver");
			return message.reply(hop(`🐰 Giveaway \`${row.id.slice(-6)}\` is hopping.`, { egg: true }));
		}
		const rows = await prisma.serveropsGiveaway.findMany({ where: { guildId: message.guildId } });
		const row = rows.find((item) => item.id === args[1] || item.id.endsWith(args[1] || ""));
		if (!row) return message.reply(hop("🥕 Name a giveaway id from `sogive list`."));
		if (action === "bonus") {
			const roleId = snowflake(args[2]);
			const extra = Math.max(1, Math.min(10, Number(args[3]) || 1));
			if (!roleId) return message.reply(hop("🥕 Usage: `sogive bonus <id> @role 2`."));
			const bonusRoles = [...(Array.isArray(row.bonusRoles) ? row.bonusRoles : []), { roleId, extra }];
			await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { bonusRoles } });
			return message.reply(hop(`🐰 That role gets ${extra} extra entries.`, { egg: true }));
		}
		if (action === "prize") {
			const kind = args[2];
			if (kind === "carrots") {
				const prizeAmount = Math.max(1, Math.min(100000, Number(args[3]) || 0));
				await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { prizeKind: "carrots", prizeAmount } });
				return message.reply(hop(`🐰 Winners get ${prizeAmount} carrots if this server's economy is on.`, { egg: true }));
			}
			if (kind === "item") {
				const itemName = args.slice(3).join(" ").slice(0, 80);
				if (!itemName) return message.reply(hop("🥕 Name the shop item."));
				await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { prizeKind: "item", itemName } });
				return message.reply(hop("🐰 Item prize noted. The host still hands the item over if the shop doesn't match.", { egg: true }));
			}
			await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { prizeKind: "text" } });
			return message.reply(hop("🐰 Prize is the text on the giveaway.", { egg: true }));
		}
		if (action === "global") {
			await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { global: args[2] !== "off" } });
			return message.reply(hop("🐰 Global flag updated. Other servers can `sogive enter` when it's on.", { egg: true }));
		}
		if (action === "page") {
			const publicSlug = row.publicSlug || community.publicSlug();
			await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { publicSlug } });
			return message.reply(hop(`🐰 Public page: /burrow-giveaway/${publicSlug}`, { egg: true }));
		}
		if (action === "end") {
			await prisma.serveropsGiveaway.update({ where: { id: row.id }, data: { endsAt: new Date() } });
			return message.reply(hop("🐰 It will finish on the next burrow tick.", { egg: true }));
		}
		return message.reply(hop("🥕 Try `start`, `bonus`, `prize`, `global`, `page`, `enter`, `end`, or `list`."));
	},
};
