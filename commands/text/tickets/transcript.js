const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

module.exports = {
	commandId: "a7d9ca49-0f61-4961-8973-9bfa6854d10a",
	name: "transcript",
	parent: "tickets",
	description: "Generate a transcript of a ticket",
	usage: "tickets transcript [channel]",
	dmUse: false,
	requiredBotPermissions: [
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.AttachFiles,
	],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const mentioned = message.mentions.channels?.first?.();
		const raw = mentioned?.id || (args[0] || "").replace(/[<#>]/g, "");
		if (raw && !/^\d{17,20}$/.test(raw)) {
			return message.reply(
				buildMessage("Mention a channel or provide a valid channel ID.", 0xe05252),
			);
		}
		const channelId = raw || message.channel.id;

		if (channelId === message.channel.id) {
			const ticket = await tickets.getTicketByChannel(
				prisma,
				guild.id,
				channelId,
			);
			if (ticket) {
				if (
					!tickets.canManageTicket({
						member: message.member,
						ticket,
						option: ticket.option,
					})
				) {
					return message.reply(
						buildMessage("You cannot view this ticket's transcript.", 0xe05252),
					);
				}
			} else {
				const isSupport = await tickets.isGuildSupportMember({
					prisma,
					guildId: guild.id,
					member: message.member,
				});
				if (!isSupport) {
					return message.reply(
						buildMessage("Only support staff can generate transcripts.", 0xe05252),
					);
				}
			}
		} else {
			const isSupport = await tickets.isGuildSupportMember({
				prisma,
				guildId: guild.id,
				member: message.member,
			});
			if (!isSupport) {
				return message.reply(
					buildMessage("Only support staff can generate transcripts.", 0xe05252),
				);
			}
		}

		const result = await tickets.generateTranscript(guild, channelId);
		if (result.error) {
			return message.reply(buildMessage(result.error, 0xe05252));
		}

		const attachment = tickets.buildTranscriptAttachment(
			result,
			`transcript-${channelId}.txt`,
		);
		const truncated = result.truncated ? " (truncated)" : "";
		return message.reply({
			content: `## 📜 Transcript\n${result.messageCount} messages${truncated}.`,
			files: [attachment],
			allowedMentions: { parse: [] },
		});
	},
};
