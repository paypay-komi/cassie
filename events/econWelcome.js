const { Events } = require("discord.js");
const store = require("../lib/econ/store");

module.exports = {
	name: Events.GuildMemberAdd,
	description: "Channel personas welcome a new member once",
	async execute(client, member) {
		if (!member?.guild || member.user?.bot) return;
		let personas = [];
		try {
			const world = await store.load();
			personas = world.guilds[member.guild.id]?.personas || [];
		} catch {
			return;
		}
		const sent = new Set();
		for (const persona of personas) {
			if (!persona.welcome || sent.has(persona.channelId)) continue;
			sent.add(persona.channelId);
			const channel = member.guild.channels.cache.get(persona.channelId);
			if (!channel?.send) continue;
			const line = String(persona.personality || "").replace(/\s+/g, " ").trim().slice(0, 180);
			await channel.send({
				content: `🐰 **${persona.name}** perks up. Welcome to the burrow, <@${member.id}>. ${line}`.slice(0, 500),
				allowedMentions: { users: [member.id] },
			}).catch(() => {});
		}
	},
};
