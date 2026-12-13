const db = require("../../db");
const levels = require("../../lib/levels");
const profile = require("../../lib/profile");
const { coin } = require("../../lib/economyGate");
const { renderStatus } = require("../../lib/companion");
const { say, ERR, OK } = require("../../lib/v2Panel");

module.exports = {
	commandId: "df5d1b40-b7bd-4f26-bc32-b320e8487ee2",
	name: "profile",
	description: "Show a member profile, or set your bio.",
	slash: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},

	async execute(message, args) {
		if ((args[0] || "").toLowerCase() === "bio") {
			const bio = profile.cleanBio(args.slice(1).join(" "));
			await db.prisma.memberProfile.upsert({
				where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
				create: { guildId: message.guildId, userId: message.author.id, bio },
				update: { bio },
			});
			return message.reply(say(bio ? "Bio saved." : "Bio cleared.", OK));
		}

		const target = message.mentions.users.first() || message.author;
		if (target.bot) return message.reply(say("Bots don't keep a profile here.", ERR));
		const [row, xp, econUser, config, pet] = await Promise.all([
			db.prisma.memberProfile.findUnique({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
			}),
			db.prisma.memberXP.findUnique({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
			}),
			db.prisma.guildEconomyUser.findUnique({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
			}),
			message.client.db.economy.getConfig(message.guildId).catch(() => null),
			db.prisma.companion.findUnique({
				where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
			}),
		]);
		const prog = xp ? levels.levelFromXp(xp.xp) : null;
		const text = profile.renderProfile({
			username: target.username,
			bio: row?.bio || "",
			reputation: row?.reputation || 0,
			levelLine: prog ? `**Level:** ${prog.level} (${prog.current}/${prog.needed} XP)` : null,
			balanceLine: config?.enabled && econUser ? `**Balance:** ${coin(config, econUser.balance)}` : null,
			companionLine: pet ? renderStatus(pet).split("\n")[0] : null,
		});
		return message.reply(say(text));
	},
};
