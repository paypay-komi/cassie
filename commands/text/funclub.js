const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { CATEGORY, PERMS, panel, say, needGuild } = require("../../lib/fun/present");
const clubs = require("../../lib/fun/clubs");
const persist = require("../../lib/fun/persist");

const HELP = [
	"🐰 **Clubs**",
	"`create <name>` · `join <name>` · `requests` · `accept @user` · `deny @user`",
	"`rank @user officer|member` · `bank deposit|withdraw <n>`",
	"`storage add|take <item> [qty]` · `skill forage|guard|cheer`",
	"`log` · `board` · `info` · `leave` · `disband`",
].join("\n");

async function membership(prisma, guildId, userId) {
	return prisma.funClubMember.findUnique({ where: { guildId_userId: { guildId, userId } } });
}

module.exports = {
	commandId: "6ebff29b-b217-46d1-acb5-a096f0d830d9",
	name: "funclub",
	aliases: ["warrenclub"],
	slash: false,
	description: "Dig a club burrow: ranks, requests, skills, bank, storage, and a board.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}funclub create Clover Patch",
	examples: ["{prefix}funclub board", "{prefix}funclub bank deposit 5"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(say(guildError));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(say("The burrow ledger is asleep."));
		const sub = String(args[0] || "info").toLowerCase();
		const guildId = message.guildId;
		const userId = message.author.id;
		if (sub === "help") return message.reply(say(HELP));

		if (sub === "board") {
			const rows = await prisma.funClub.findMany({ where: { guildId } });
			return message.reply(say(clubs.boardText(rows)));
		}

		if (sub === "create") {
			const name = args.slice(1).join(" ");
			const taken = await prisma.funClub.findUnique({
				where: { guildId_nameKey: { guildId, nameKey: clubs.nameKey(name) } },
			});
			const mine = await membership(prisma, guildId, userId);
			const result = clubs.createClub({ name, ownerId: userId, taken: Boolean(taken), alreadyInClub: Boolean(mine) });
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			const club = await prisma.funClub.create({
				data: { guildId, ...result.club },
			});
			await prisma.funClubMember.create({
				data: { clubId: club.id, guildId, userId, rank: "owner" },
			});
			await prisma.funClubLog.create({ data: { clubId: club.id, text: "The burrow was dug." } });
			return message.reply(say(result.message));
		}

		if (sub === "join") {
			const name = args.slice(1).join(" ");
			const club = await prisma.funClub.findUnique({
				where: { guildId_nameKey: { guildId, nameKey: clubs.nameKey(name) } },
			});
			if (!club) return message.reply(say("No club by that name. Check `c.funclub board`."));
			const mine = await membership(prisma, guildId, userId);
			const pending = await prisma.funClubRequest.findUnique({
				where: { clubId_userId: { clubId: club.id, userId } },
			});
			const result = clubs.requestJoin({
				userId,
				member: mine,
				pending: pending?.status === "pending",
			});
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClubRequest.upsert({
				where: { clubId_userId: { clubId: club.id, userId } },
				create: { clubId: club.id, guildId, userId, status: "pending" },
				update: { status: "pending" },
			});
			return message.reply(say(`${result.message} Club: **${club.name}**.`));
		}

		const mine = await membership(prisma, guildId, userId);
		if (!mine && sub !== "requests") {
			if (sub === "info") return message.reply(say("You haven't joined a club. `c.funclub create Name` or `c.funclub join Name`."));
		}
		const club = mine ? await prisma.funClub.findUnique({ where: { id: mine.clubId } }) : null;

		if (sub === "info") {
			if (!club) return message.reply(say(HELP));
			const skills = club.skills || {};
			return message.reply(say(
				`🐰 **${club.name}**\nBank: **${club.bank}** carrots\nSkills: forage ${skills.forage || 0}, guard ${skills.guard || 0}, cheer ${skills.cheer || 0}\nYour rank: **${mine.rank}**`,
			));
		}

		if (sub === "requests") {
			if (!club) return message.reply(say("Join a club before reading its requests."));
			const rows = await prisma.funClubRequest.findMany({
				where: { clubId: club.id, status: "pending" },
				take: 5,
			});
			if (!rows.length) return message.reply(say("No paws waiting at the door."));
			const row = rows[0];
			const buttons = new ActionRowBuilder().addComponents(
				new ButtonBuilder().setCustomId(`fun:club:yes:${row.id}`).setLabel("Welcome").setStyle(ButtonStyle.Success),
				new ButtonBuilder().setCustomId(`fun:club:no:${row.id}`).setLabel("Not now").setStyle(ButtonStyle.Secondary),
			);
			return message.reply(panel(
				`🐰 **${rows.length}** join request${rows.length === 1 ? "" : "s"}. First in line can be welcomed below, or use \`c.funclub accept @user\`.`,
				[buttons],
			));
		}

		if (sub === "accept" || sub === "deny") {
			const target = message.mentions?.users?.first?.();
			if (!target || !club) return message.reply(say("Mention the bunny and be in the club."));
			const request = await prisma.funClubRequest.findUnique({
				where: { clubId_userId: { clubId: club.id, userId: target.id } },
			});
			if (sub === "deny") {
				const result = clubs.denyRequest({ actor: mine, request });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				await prisma.funClubRequest.update({ where: { id: request.id }, data: { status: "denied" } });
				return message.reply(say(result.message));
			}
			const targetMember = await membership(prisma, guildId, target.id);
			const result = clubs.acceptRequest({ actor: mine, request, targetInClub: Boolean(targetMember) });
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClubMember.create({ data: { clubId: club.id, guildId, userId: target.id, rank: "member" } });
			await prisma.funClubRequest.update({ where: { id: request.id }, data: { status: "accepted" } });
			await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
			return message.reply(say(result.message));
		}

		if (sub === "rank") {
			const target = message.mentions?.users?.first?.();
			const rank = String(args[2] || args[1] || "").toLowerCase();
			if (!target || !club) return message.reply(say("Mention a member and a rank: officer or member."));
			const targetMember = await prisma.funClubMember.findUnique({
				where: { clubId_userId: { clubId: club.id, userId: target.id } },
			});
			const result = clubs.setRank({ actor: mine, target: targetMember, rank });
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClubMember.update({ where: { id: targetMember.id }, data: { rank: result.rank } });
			await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
			return message.reply(say(result.message));
		}

		if (sub === "bank") {
			const action = String(args[1] || "").toLowerCase();
			const amount = Number(args[2]);
			const profile = await persist.ensureProfile(prisma, guildId, userId);
			if (action === "deposit") {
				const result = clubs.deposit({ member: mine, profile, amount });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				await persist.saveProfile(prisma, profile, { carrots: result.carrots });
				await prisma.funClub.update({ where: { id: club.id }, data: { bank: club.bank + result.bankDelta } });
				await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
				return message.reply(say(result.message));
			}
			if (action === "withdraw") {
				const result = clubs.withdraw({ member: mine, bank: club.bank, amount });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				await prisma.funClub.update({ where: { id: club.id }, data: { bank: club.bank + result.bankDelta } });
				await persist.saveProfile(prisma, profile, { carrots: profile.carrots + result.carrotsDelta });
				await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
				return message.reply(say(result.message));
			}
			return message.reply(say("Use `c.funclub bank deposit 5` or `withdraw 5`."));
		}

		if (sub === "storage") {
			const action = String(args[1] || "").toLowerCase();
			const qty = Number(args.at(-1));
			const hasQty = Number.isInteger(qty);
			const name = (hasQty ? args.slice(2, -1) : args.slice(2)).join(" ");
			if (action === "add") {
				const result = clubs.addItem({ member: mine, name, qty: hasQty ? qty : 1 });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				await prisma.funClubItem.upsert({
					where: { clubId_name: { clubId: club.id, name: result.name } },
					create: { clubId: club.id, name: result.name, qty: result.qty },
					update: { qty: { increment: result.qty } },
				});
				await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
				return message.reply(say(result.message));
			}
			if (action === "take") {
				const itemName = clubs.cleanName(name).toLowerCase();
				const item = await prisma.funClubItem.findUnique({
					where: { clubId_name: { clubId: club.id, name: itemName } },
				});
				const result = clubs.takeItem({ member: mine, have: item?.qty || 0, qty: hasQty ? qty : 1 });
				if (result.error) return message.reply(say(`🥕 ${result.message}`));
				await prisma.funClubItem.update({
					where: { id: item.id },
					data: { qty: item.qty - result.qty },
				});
				return message.reply(say(result.message));
			}
			const items = club ? await prisma.funClubItem.findMany({ where: { clubId: club.id } }) : [];
			if (!items.length) return message.reply(say("Storage is empty. `c.funclub storage add clover 2`."));
			return message.reply(say(items.map((item) => `${item.name} × ${item.qty}`).join("\n")));
		}

		if (sub === "skill") {
			const result = clubs.trainSkill(club, mine, String(args[1] || "").toLowerCase());
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClub.update({
				where: { id: club.id },
				data: { bank: result.club.bank, skills: result.club.skills },
			});
			await prisma.funClubLog.create({ data: { clubId: club.id, text: result.log } });
			return message.reply(say(result.message));
		}

		if (sub === "log") {
			if (!club) return message.reply(say("Join a club to read its log."));
			const rows = await prisma.funClubLog.findMany({
				where: { clubId: club.id },
				orderBy: { createdAt: "desc" },
				take: 8,
			});
			if (!rows.length) return message.reply(say("The log is still blank."));
			return message.reply(say(`🐰 **Club log**\n${rows.map((row) => row.text).join("\n")}`));
		}

		if (sub === "leave") {
			const result = clubs.leave(mine);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClubMember.delete({ where: { id: mine.id } });
			await prisma.funClubLog.create({ data: { clubId: club.id, text: "A member hopped out." } });
			return message.reply(say(result.message));
		}

		if (sub === "disband") {
			const result = clubs.disband(mine);
			if (result.error) return message.reply(say(`🥕 ${result.message}`));
			await prisma.funClubLog.deleteMany({ where: { clubId: club.id } });
			await prisma.funClubItem.deleteMany({ where: { clubId: club.id } });
			await prisma.funClubRequest.deleteMany({ where: { clubId: club.id } });
			await prisma.funClubMember.deleteMany({ where: { clubId: club.id } });
			await prisma.funClub.delete({ where: { id: club.id } });
			return message.reply(say(result.message));
		}

		return message.reply(say(HELP));
	},
};
