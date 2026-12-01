const { PermissionsBitField } = require("discord.js");
const { broadcastAnnouncement } = require("../../../lib/broadcastAnnouncement");

module.exports = {
	commandId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
	name: "broadcast",
	aliases: ["announce", "bc"],
	description: "Send an announcement to all subscribed servers via webhook.",
	permissions: ["botOwner"],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],

	async execute(message, args) {
		if (args.length === 0) {
			const prefix = message.client.prefix;
			return message.reply(
				`Usage: \`${prefix}broadcast <message>\` — sends to all subscribed servers.`,
			);
		}

		const content = args.join(" ");
		const client = message.client;

		// Confirm
		const confirm = await message.reply(
			`⚠️ About to broadcast to **all subscribed servers**.\n\n` +
				`**Message preview:**\n${content.slice(0, 500)}\n\n` +
				`Reply with \`yes\` to confirm, or anything else to cancel.`,
		);

		const filter = (m) => m.author.id === message.author.id;
		const collected = await message.channel
			.awaitMessages({ filter, max: 1, time: 30000, errors: ["time"] })
			.catch(() => null);

		if (!collected || collected.first().content.toLowerCase() !== "yes") {
			return confirm.edit("Broadcast cancelled.");
		}

		await confirm.edit("Broadcasting...");

		const { sent, failed } = await broadcastAnnouncement(client, content);

		await confirm.edit(
			`📢 **Broadcast complete.**\n` +
				`✅ Sent to **${sent}** servers\n` +
				`❌ Failed in **${failed}** servers`,
		);
	},
};
