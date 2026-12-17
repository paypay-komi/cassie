// Reaction hops (given and received). Role buttons stay in the reaction-role events.
const { Events } = require("discord.js");

module.exports = {
	name: Events.MessageReactionAdd,
	async execute(client, reaction, user) {
		try {
			await require("../lib/levelmod/runtime").awardReaction(client, reaction, user);
		} catch {
			/* reaction xp is optional */
		}
	},
};
