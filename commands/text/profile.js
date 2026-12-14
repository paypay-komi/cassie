const db = require("../../db");
const levels = require("../../lib/levels");
const profile = require("../../lib/profile");
const { buildMessage } = require("../../lib/v2Reply");

function coin(config, amount) {
	const label = Math.abs(amount) === 1 ? config.currencyName : config.currencyNamePlural;
	return `${config.currencySymbol} ${amount.toLocaleString()} ${label}`;
}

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
			return message.reply(buildMessage(bio ? "Bio saved." : "Bio cleared."));
		}

		const target = message.mentions.users.first() || message.author;
		if (target.bot) return message.reply(buildMessage("Bots don't keep a profile here."));
		const [row, xp, econUser, config] = await Promise.all([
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
		]);
		const prog = xp ? levels.levelFromXp(xp.xp) : null;
		let achievementLine = null;
		try {
			const nekos = await db.prisma.serveropsAchievement.findMany({
				where: { guildId: message.guildId, userId: target.id },
			});
			achievementLine = require("../../lib/serverops/community").formatNekos(nekos);
		} catch {
			achievementLine = null;
		}
		const text = profile.renderProfile({
			username: target.username,
			bio: row?.bio || "",
			reputation: row?.reputation || 0,
			levelLine: prog ? `**Level:** ${prog.level} (${prog.current}/${prog.needed} XP)` : null,
			balanceLine: config?.enabled && econUser ? `**Balance:** ${coin(config, econUser.balance)}` : null,
			achievementLine,
		});
		return message.reply(buildMessage(text));
	},
};
