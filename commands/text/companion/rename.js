const db = require("../../../db");
const gate = require("../../../lib/economyGate");
const pet = require("../../../lib/companion");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "871975c0-87ce-490c-b7d1-82f1dcc491e5",
	name: "rename",
	parent: "companion",
	description: "Rename your companion.",
	slash: false,
	async execute(message, args) {
		const config = await gate.requireEconomy(message);
		if (!config) return;
		const row = await db.prisma.companion.findUnique({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
		});
		if (!row) return message.reply(say("Adopt a companion first.", ERR));
		const name = pet.cleanPetName(args.join(" "));
		if (!name) return message.reply(say("Give a short name using letters or numbers.", ERR));
		try {
			await message.client.db.economy.removeBalance(
				message.guildId,
				message.author.id,
				pet.RENAME_COST,
				"companion",
				"Renamed a companion",
			);
		} catch (err) {
			if (err.message === "Insufficient balance") {
				return message.reply(say(`Renaming costs ${gate.coin(config, pet.RENAME_COST)}.`, ERR));
			}
			throw err;
		}
		await db.prisma.companion.update({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
			data: { name },
		});
		return message.reply(say(`Their name is **${name}** now.`, OK));
	},
};
