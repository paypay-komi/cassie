const { time, TimestampStyles } = require("discord.js");
const db = require("../../../db");
const pet = require("../../../lib/companion");
const { say, ERR, OK } = require("../../../lib/v2Panel");

module.exports = {
	commandId: "d3cca002-72b9-4f82-9718-fa8c97f765ac",
	name: "play",
	parent: "companion",
	description: "Play with your companion.",
	slash: false,
	async execute(message) {
		const row = await db.prisma.companion.findUnique({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
		});
		if (!row) return message.reply(say("Adopt a companion first.", ERR));
		const ready = pet.cooldownReady(row.lastPlayed, Date.now(), pet.PLAY_COOLDOWN_MS);
		if (!ready.ok) {
			return message.reply(say(`They need a rest. Try again ${time(ready.next, TimestampStyles.RelativeTime)}.`, ERR));
		}
		const live = pet.applyDecay(row);
		const saved = await db.prisma.companion.update({
			where: { guildId_userId: { guildId: message.guildId, userId: message.author.id } },
			data: {
				hunger: pet.clamp(live.hunger - 8),
				happiness: pet.clamp(live.happiness + 25),
				tendedAt: new Date(),
				lastPlayed: new Date(),
			},
		});
		return message.reply(say(pet.renderStatus(saved), OK));
	},
};
