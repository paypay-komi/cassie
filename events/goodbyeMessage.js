const { Events } = require("discord.js");
const { getLogger } = require("../lib/logger");

const log = getLogger("GoodbyeMessage");
const DEFAULT_MESSAGE =
	"**{user.tag}** left **{guild}**. We now have {memberCount} members.";

function render(template, vars) {
	return String(template)
		.replaceAll("{user.tag}", vars.userTag ?? vars.user ?? "")
		.replaceAll("{user}", vars.user ?? "")
		.replaceAll("{guild}", vars.guild ?? "")
		.replaceAll("{memberCount}", String(vars.memberCount ?? ""));
}

module.exports = {
	name: Events.GuildMemberRemove,

	async execute(client, member) {
		if (!member?.guild || member.user?.bot) return;

		const prisma = client.db.prisma;
		const guild = member.guild;

		const config = await prisma.guildGoodbyeConfig
			.findUnique({ where: { guildId: guild.id } })
			.catch(() => null);
		if (!config || config.enabled === false || !config.channelId) return;

		const channel = guild.channels.cache.get(config.channelId);
		if (!channel || !channel.isTextBased()) return;

		const content = render(config.message || DEFAULT_MESSAGE, {
			user: member.toString(),
			userTag: member.user.tag,
			guild: guild.name,
			memberCount: guild.memberCount,
		});

		await channel
			.send({ content, allowedMentions: { parse: [] } })
			.catch((err) =>
				log.warn(`Failed to send goodbye message: ${err.message}`),
			);
	},
};