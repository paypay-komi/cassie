const { AttachmentBuilder } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const levels = require("../../../lib/levels");
const rankCard = require("../../../lib/rankCard");

function textRank(target, prog, higher, totalXp, voiceHours) {
	const bar = levels.progressBar(prog.current, prog.needed);
	return [
		`## 🏅 ${target.username}`,
		`**Level:** ${prog.level}`,
		`**XP:** ${prog.current} / ${prog.needed}`,
		bar,
		`**Rank:** #${higher + 1}`,
		`**Total XP:** ${totalXp}`,
		`**Voice time:** ${voiceHours}h`,
	].join("\n");
}

module.exports = {
	commandId: "2fe844f7-d0ef-484a-a272-9174060b1894",
	name: "rank",
	parent: "levels",
	description: "Show your level and rank",
	dmUse: false,

	async execute(message) {
		const prisma = message.client.db.prisma;
		const target = message.mentions.users.first() || message.author;
		const m = await levels.getMember(prisma, message.guild.id, target.id);
		const prog = levels.levelFromXp(m.xp);
		const higher = await prisma.memberXP.count({
			where: { guildId: message.guild.id, xp: { gt: m.xp } },
		});
		const totalXp = m.xp.toString();
		const voiceHours = Math.floor(Number(m.totalVoiceSec) / 3600);
		const fallback = () => message.reply(buildMessage(
			textRank(target, prog, higher, totalXp, voiceHours),
			0x5865f2,
		));

		try {
			const accent = await rankCard.getAccent(prisma, target.id);
			const png = await rankCard.renderPng({
				username: target.username,
				level: prog.level,
				rank: higher + 1,
				current: prog.current,
				needed: prog.needed,
				total: Number(m.xp),
				accent,
			});
			return message.reply({
				content: `**${target.username}** is level **${prog.level}** (rank #${higher + 1}).`,
				files: [new AttachmentBuilder(png, { name: "rank-card.png" })],
				allowedMentions: { parse: [] },
			});
		} catch {
			return fallback();
		}
	},
};
