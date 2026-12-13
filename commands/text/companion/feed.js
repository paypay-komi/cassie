const { time, TimestampStyles } = require("discord.js");
const db = require("../../../db");
const gate = require("../../../lib/economyGate");
const pet = require("../../../lib/companion");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "46ac94c6-0eb1-46cf-b0cc-47fc427fe727",
	name: "feed",
	parent: "companion",
	description: "Spend a little money to feed your companion.",
	slash: false,
	async execute(message) {
		const config = await gate.requireEconomy(message);
		if (!config) return;
		const row = await db.prisma.companion.findUnique({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
		});
		if (!row) return message.reply(say("Adopt a companion first.", ERR));
		const ready = pet.cooldownReady(row.lastFed, Date.now(), pet.FEED_COOLDOWN_MS);
		if (!ready.ok) {
			return message.reply(say(`They're still full. Try again ${time(ready.next, TimestampStyles.RelativeTime)}.`, ERR));
		}
		const live = pet.applyDecay(row);
		if (live.hunger >= 100) return message.reply(say("They're not hungry.", ERR));
		try {
			await message.client.db.economy.removeBalance(
				message.guildId,
				message.author.id,
				pet.FEED_COST,
				"companion",
				"Fed a companion",
			);
		} catch (err) {
			if (err.message === "Insufficient balance") {
				return message.reply(say(`Feeding costs ${gate.coin(config, pet.FEED_COST)}.`, ERR));
			}
			throw err;
		}
		const saved = await db.prisma.companion.update({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
			data: {
				hunger: pet.clamp(live.hunger + 35),
				happiness: pet.clamp(live.happiness + 5),
				tendedAt: new Date(),
				lastFed: new Date(),
			},
		});
		return message.reply(say(pet.renderStatus(saved), OK));
	},
};
