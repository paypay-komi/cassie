const db = require("../../../db");
const gate = require("../../../lib/economyGate");
const pet = require("../../../lib/companion");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "a1863061-b714-468a-b62d-9c2cb5c4387c",
	name: "adopt",
	parent: "companion",
	description: "Adopt a companion.",
	slash: false,
	async execute(message, args) {
		const config = await gate.requireEconomy(message);
		if (!config) return;
		const species = (args[0] || "").toLowerCase();
		const name = pet.cleanPetName(args.slice(1).join(" "));
		if (!pet.SPECIES[species] || !name) {
			return message.reply(say(`Usage: \`companion adopt <${Object.keys(pet.SPECIES).join("|")}> <name>\``, ERR));
		}
		const existing = await db.prisma.companion.findUnique({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
		});
		if (existing) return message.reply(say(`You already have **${existing.name}**.`, ERR));
		try {
			await message.client.db.economy.removeBalance(
				message.guildId,
				message.author.id,
				pet.ADOPT_COST,
				"companion",
				"Adopted a companion",
			);
		} catch (err) {
			if (err.message === "Insufficient balance") {
				return message.reply(say(`Adopting costs ${gate.coin(config, pet.ADOPT_COST)}.`, ERR));
			}
			throw err;
		}
		await db.prisma.companion.create({
			data: { guildId: message.guildId, userId: message.author.id, name, species },
		});
		return message.reply(say(`${pet.SPECIES[species].emoji} **${name}** is yours.`, OK));
	},
};
