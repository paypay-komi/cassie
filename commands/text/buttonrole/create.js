const { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField } = require("discord.js");
const db = require("../../../db");
const { parsePairs } = require("../../../lib/buttonRoles");
const { buildMessage, buildPanel } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "e18c95e5-8a95-4eb5-a370-4346076b56d5",
	name: "create",
	parent: "buttonrole",
	description: "Post a button menu that gives roles.",
	slash: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageRoles],
	async execute(message, args) {
		const channel = message.mentions.channels.first() || message.channel;
		const unique = args.includes("--unique");
		const text = args
			.filter((arg) => arg !== "--unique" && !arg.startsWith("<#"))
			.join(" ");
		const parsed = parsePairs(text);
		if (parsed.error === "count" || parsed.error) {
			return message.reply(buildMessage("Usage: `buttonrole create [#channel] Label @Role | Label @Role`\nAdd `--unique` so members can hold only one role from the menu."));
		}
		const me = message.guild.members.me;
		for (const pair of parsed.pairs) {
			const role = message.guild.roles.cache.get(pair.roleId);
			if (!role) return message.reply(buildMessage("One of those roles is missing."));
			if (role.position >= me.roles.highest.position) {
				return message.reply(buildMessage(`Move my role above ${role} first.`));
			}
		}
		if (!channel?.isTextBased?.()) return message.reply(buildMessage("That's not a text channel."));
		const mode = unique ? "unique" : "toggle";
		const placeholderId = `pending-${message.id}`;
		const created = await db.prisma.buttonRolePanel.create({
			data: {
				guildId: message.guildId,
				channelId: channel.id,
				messageId: placeholderId,
				mode,
				title: "Pick your roles",
				entries: { create: parsed.pairs },
			},
			include: { entries: true },
		});
		const rows = [];
		for (let i = 0; i < created.entries.length; i += 5) {
			const row = new ActionRowBuilder();
			for (const entry of created.entries.slice(i, i + 5)) {
				row.addComponents(
					new ButtonBuilder()
						.setCustomId(`brole:${created.id}:${entry.roleId}`)
						.setLabel(entry.label.slice(0, 80))
						.setStyle(ButtonStyle.Secondary),
				);
			}
			rows.push(row);
		}
		const note = mode === "unique" ? "\nYou can hold one role from this menu." : "\nPress a button again to remove that role.";
		const sent = await channel.send(buildPanel(`## Pick your roles${note}`, rows));
		await db.prisma.buttonRolePanel.update({
			where: { id: created.id },
			data: { messageId: sent.id },
		});
		return message.react("✅").catch(() => {});
	},
};
