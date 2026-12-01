const { PermissionsBitField } = require("discord.js");
const db = require("../../db");
const { buildMessage } = require("../../lib/v2Reply");
const honeypot = require("../../lib/honeypot");

const PUNISHMENTS = honeypot.ACTIONS;

function isSnowflake(value) {
	return /^\d{17,20}$/.test(String(value || ""));
}

module.exports = {
	commandId: "3f856171-51b2-4399-b09a-8ebad904d734",
	name: "honeypot",
	description: "Trap channels that auto-punish anyone who posts in them.",
	usage:
		"honeypot list | add <#channel> [punishment] [seconds] | remove <#channel> | toggle <#channel> | exempt <@user|@role> | unexempt <@user|@role>",
	aliases: ["honeypots"],
	dmUse: false,
	category: {
		name: "Moderation",
		emoji: "🪤",
		description: "Punish, jail, and keep the server clean.",
		order: 35,
	},
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const sub = (args[0] || "list").toLowerCase();

		if (sub === "list") {
			const [channels, exemptions] = await Promise.all([
				prisma.honeypotChannel.findMany({
					where: { guildId: guild.id },
					orderBy: { createdAt: "asc" },
				}),
				prisma.honeypotExemption.findMany({ where: { guildId: guild.id } }),
			]);
			if (!channels.length) {
				return message.reply(
					buildMessage(
						"No honeypot channels yet. Add one with `honeypot add #channel [punishment]`.",
					),
				);
			}
			const lines = ["## 🪤 Honeypot channels"];
			for (const c of channels) {
				const timeout = c.action === "timeout" ? ` (${c.timeoutSeconds || 3600}s)` : "";
				lines.push(
					`<#${c.channelId}> → \`${c.action}\`${timeout}${c.enabled ? "" : " (disabled)"}`,
				);
			}
			if (exemptions.length) {
				const who = exemptions
					.map((e) => (e.targetType === "role" ? `<@&${e.targetId}>` : `<@${e.targetId}>`))
					.join(", ");
				lines.push("", `**Exempt:** ${who}`);
			}
			return message.reply(buildMessage(lines.join("\n"), 0x5865f2));
		}

		if (sub === "add") {
			const channel = message.mentions.channels.first();
			if (!channel) {
				return message.reply(
					buildMessage("Mention a channel: `honeypot add #channel [punishment] [seconds]`."),
				);
			}
			const rest = args.slice(1).filter((a) => !a.startsWith("<#"));
			const punishment = (rest[0] || "warn").toLowerCase();
			if (!PUNISHMENTS.includes(punishment)) {
				return message.reply(
					buildMessage(`Invalid punishment. Choose: ${PUNISHMENTS.join(", ")}.`),
				);
			}
			const timeoutSeconds = honeypot.clampInt(rest[1], 3600, 1, 2419200);
			await prisma.honeypotChannel.upsert({
				where: { guildId_channelId: { guildId: guild.id, channelId: channel.id } },
				create: {
					guildId: guild.id,
					channelId: channel.id,
					action: punishment,
					timeoutSeconds,
				},
				update: { action: punishment, timeoutSeconds, enabled: true },
			});
			honeypot.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(
					`Honeypot set on ${channel}: **${punishment}**${
						punishment === "timeout" ? ` for ${timeoutSeconds}s` : ""
					}.`,
					0x57f287,
				),
			);
		}

		if (sub === "remove") {
			const channel = message.mentions.channels.first();
			if (!channel) {
				return message.reply(buildMessage("Mention a channel: `honeypot remove #channel`."));
			}
			const result = await prisma.honeypotChannel.deleteMany({
				where: { guildId: guild.id, channelId: channel.id },
			});
			honeypot.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(
					result.count ? `Removed honeypot from ${channel}.` : "That channel is not a honeypot.",
					result.count ? 0x57f287 : 0xe05252,
				),
			);
		}

		if (sub === "toggle") {
			const channel = message.mentions.channels.first();
			if (!channel) {
				return message.reply(buildMessage("Mention a channel: `honeypot toggle #channel`."));
			}
			const existing = await prisma.honeypotChannel.findUnique({
				where: { guildId_channelId: { guildId: guild.id, channelId: channel.id } },
			});
			if (!existing) {
				return message.reply(buildMessage("That channel is not a honeypot."));
			}
			const row = await prisma.honeypotChannel.update({
				where: { id: existing.id },
				data: { enabled: !existing.enabled },
			});
			honeypot.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(
					`Honeypot on ${channel} is now **${row.enabled ? "enabled" : "disabled"}**.`,
					0x5865f2,
				),
			);
		}

		if (sub === "exempt" || sub === "unexempt") {
			const role = message.mentions.roles.first();
			const member = message.mentions.members.first();
			const raw = args[1] && !String(args[1]).startsWith("<") ? args[1] : null;
			let targetType = null;
			let targetId = null;
			if (role) {
				targetType = "role";
				targetId = role.id;
			} else if (member) {
				targetType = "user";
				targetId = member.id;
			} else if (isSnowflake(raw)) {
				targetType = "user";
				targetId = String(raw);
			}
			if (!targetType) {
				return message.reply(
					buildMessage("Mention a role or user: `honeypot exempt @role` or `@user`."),
				);
			}

			if (sub === "exempt") {
				await prisma.honeypotExemption.upsert({
					where: {
						guildId_targetType_targetId: { guildId: guild.id, targetType, targetId },
					},
					create: { guildId: guild.id, targetType, targetId },
					update: {},
				});
				honeypot.invalidateGuild(guild.id);
				const mention = targetType === "role" ? `<@&${targetId}>` : `<@${targetId}>`;
				return message.reply(buildMessage(`Exempted ${mention}.`, 0x57f287));
			}

			const result = await prisma.honeypotExemption.deleteMany({
				where: { guildId: guild.id, targetType, targetId },
			});
			honeypot.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(
					result.count ? "Exemption removed." : "That target was not exempt.",
					result.count ? 0x57f287 : 0xe05252,
				),
			);
		}

		return message.reply(
			buildMessage(
				"Usage: `honeypot list | add <#channel> [punishment] [seconds] | remove <#channel> | toggle <#channel> | exempt <@user|@role> | unexempt <@user|@role>`.",
			),
		);
	},
};
