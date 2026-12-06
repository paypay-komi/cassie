// AI-assisted: c.say posts through a webhook using the invoker's display name
// and avatar so the message appears to come from them. Auto-exposed as /say.
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	PermissionsBitField,
} = require("discord.js");
const {
	getImpersonationWebhook,
	recreateImpersonationWebhook,
} = require("../../lib/impersonationWebhook");
const { sayControlsRow } = require("../../lib/sayControls");
const { ArgsBuilder } = require("../../lib/argsBuilder");

function getAttachmentFiles(message) {
	if (!message.attachments?.size) return [];
	return [...message.attachments.values()]
		.slice(0, 10)
		.map((attachment) => attachment?.url)
		.filter(Boolean);
}

function isDirectChannel(channel) {
	if (!channel) return false;
	return (
		channel.type === ChannelType.DM ||
		channel.type === ChannelType.GroupDM ||
		!channel.guildId
	);
}

async function sendAsUser(message, text, authorName, avatarURL, files = []) {
	if (isDirectChannel(message.channel)) {
		// Webhooks do not exist in DMs; just post as Cassie.
		await message.channel.send({
			content: text || undefined,
			...(files.length ? { files } : {}),
			allowedMentions: { parse: ["users"] },
		});
		return;
	}

	const prisma = message.client.db.prisma;
	const webhook = await getImpersonationWebhook(prisma, message.channel);
	return webhook.send({
		content: text || undefined,
		...(files.length ? { files } : {}),
		username: authorName,
		avatarURL,
		components: [sayControlsRow(message.author.id)],
		allowedMentions: { parse: ["users"] },
	});
}

async function removeTrigger(message) {
	if (message._interaction) {
		await message._interaction.deleteReply().catch(() => {});
		return;
	}
	await message.delete().catch(() => {});
}

module.exports = {
	commandId: "c2e6d161-79e2-48a4-8605-cb0d6ac4df5e",
	name: "say",
	description: "Make Cassie say something as you, using your name and avatar.",
	usage: "say [message] [attachment]",
	aliases: ["echo-say"],
	args: ArgsBuilder.create()
		.string("message", { description: "Message to send" })
		.attachment("attachment", { description: "File to attach" }),
	category: {
		name: "Utility",
		emoji: "💬",
		description: "Utility and configuration commands.",
		order: 71,
	},
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],

	async execute(message, args) {
		const text = args.join(" ").trim().slice(0, 2000);
		const files = getAttachmentFiles(message);
		if (!text && files.length === 0) {
			return message.reply("Usage: `say [message] [attachment]`");
		}

		const authorName = (message.member?.displayName || message.author.username).slice(0, 80);
		const avatarURL = message.author.displayAvatarURL({ size: 256 });

		try {
			await sendAsUser(message, text, authorName, avatarURL, files);
			await removeTrigger(message);
			return;
		} catch (err) {
			if (err?.code === 10015 || err?.code === 50027) {
				await recreateImpersonationWebhook(message.client.db.prisma, message.channel).catch(
					() => {},
				);
				try {
					await sendAsUser(message, text, authorName, avatarURL, files);
					await removeTrigger(message);
					return;
				} catch {}
			}
		}

		const row = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId(`say:${message.author.id}`)
				.setLabel(`Sent by ${authorName}`.slice(0, 80))
				.setStyle(ButtonStyle.Secondary)
				.setDisabled(true),
		);
		return message.reply({
			content: text || undefined,
			...(files.length ? { files } : {}),
			components: [row],
		});
	},
};
