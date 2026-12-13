const db = require("../../../db");
const pet = require("../../../lib/companion");
const { say } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "9893cc7b-8de5-49f2-8e6a-52547b1c38f8",
	name: "status",
	parent: "companion",
	description: "See how your companion is doing.",
	slash: false,
	async execute(message) {
		const row = await db.prisma.companion.findUnique({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
		});
		if (!row) {
			return message.reply(say(`You don't have a companion yet.\n\`companion adopt <species> <name>\`\nSpecies: ${Object.keys(pet.SPECIES).join(", ")}`));
		}
		return message.reply(say(pet.renderStatus(row)));
	},
};
