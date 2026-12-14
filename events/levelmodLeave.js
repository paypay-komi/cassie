// Clears hops when a bunny leaves, if that burrow asked for it.
const { Events } = require("discord.js");

module.exports = {
	name: Events.GuildMemberRemove,
	async execute(client, member) {
		try {
			await require("../lib/levelmod/runtime").onLeave(client, member);
		} catch {
			/* leave reset is optional */
		}
	},
};
