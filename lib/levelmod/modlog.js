// Posts a case line to the levelmod mod-log channel, as an embed or plain text.
const { EmbedBuilder } = require("discord.js");
const { formatModLog } = require("./defaults");

async function maybeSend(client, guild, entry) {
	const prisma = client?.db?.prisma;
	if (!prisma?.levelmodGuild || !guild) return false;
	const settings = await prisma.levelmodGuild
		.findUnique({ where: { guildId: guild.id } })
		.catch(() => null);
	if (!settings?.modLogChannelId) return false;
	const channel = guild.channels?.cache?.get(settings.modLogChannelId);
	if (!channel?.isTextBased?.()) return false;
	const body = formatModLog(settings.modLogStyle, entry);
	if (typeof body === "string") {
		await channel.send({ content: body.slice(0, 2000), allowedMentions: { parse: [] } }).catch(() => {});
		return true;
	}
	const embed = new EmbedBuilder()
		.setColor(body.color || 0xf4a7c3)
		.setTitle(body.title)
		.setDescription(body.description);
	await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
	return true;
}

module.exports = { maybeSend };
