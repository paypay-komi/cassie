const { Events } = require("discord.js");

module.exports = {
	name: Events.MessageCreate,
	description: "Reacts to a new member's first message when welcome asks for it",
	async execute(client, message) {
		if (!message.guild || message.author?.bot || !message.member) return;
		const prisma = client.db?.prisma;
		// Event file is welcomeFirstMessage.js; Prisma model is WelcomeGreeting.
		// Stale generated clients omit it until `npm run generate`.
		if (typeof prisma?.welcomeGreeting?.findUnique !== "function") return;
		const key = { guildId: message.guildId, userId: message.author.id };
		const row = await prisma.welcomeGreeting
			.findUnique({
				where: { guildId_userId: key },
			})
			.catch(() => null);
		if (!row?.pending) return;
		await prisma.welcomeGreeting
			.update({
				where: { guildId_userId: key },
				data: { pending: false },
			})
			.catch(() => {});
		if (typeof prisma.guildWelcomeConfig?.findUnique !== "function") return;
		const config = await prisma.guildWelcomeConfig
			.findUnique({
				where: { guildId: message.guildId },
			})
			.catch(() => null);
		if (!config?.reactEmoji) return;
		await message.react(config.reactEmoji).catch(() => {});
	},
};
