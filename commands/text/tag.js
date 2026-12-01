const { PermissionsBitField } = require("discord.js");
const { parseTagName } = require("../../lib/tagArgs");

module.exports = {
	commandId: "9d0b8ce5-bb87-42a4-bd84-ac47b288ceb8",
	name: "tag",
	description: "View a tag or manage tags for this guild.",
	aliases: ["tags"],
	dmUse: false,
	category: {
		name: "Social",
		emoji: "💬",
		description: "Community features and interactions.",
		order: 60,
	},
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],

	async execute(message, args) {
		const db = require("../../db");
		const first = args[0]?.toLowerCase();
		const tagCommand = message.client?.textCommands?.get("tag");
		const subcommand = first ? tagCommand?.subcommands?.[first] : null;

		if (subcommand && subcommand !== module.exports) {
			return subcommand.execute(message, args.slice(1));
		}

		if (first === "add" && !subcommand) {
			const canManage = message.member
				? message.member
						.permissionsIn(message.channel)
						.has(PermissionsBitField.Flags.ManageGuild)
				: false;

			if (!canManage) {
				return message.reply(
					"You need the Manage Server permission to use this command.",
				);
			}

			try {
				const addCommand = require("./tag/add");
				return addCommand.execute(message, args.slice(1));
			} catch (err) {
				const { getLogger } = require("../../lib/logger");
				getLogger("TagCmd").error("Failed to load tag add fallback:", err);
				return message.reply("The `tag add` command is unavailable right now.");
			}
		}

		if (!args.length) {
			return message.reply(
				"Usage: `c.tag <name>` — multi-word names work too, e.g. `c.tag rules of life`.",
			);
		}

		const name = parseTagName(args);

		const tag = await db.prisma.guildTag.findUnique({
			where: {
				guildId_name: { guildId: message.guildId, name },
			},
		});

		if (!tag) {
			return message.reply(
				`No tag named \`${name}\` exists in this server. Use \`c.tag add "${name}" <content>\` to create it (requires Manage Server).`,
			);
		}

		// Increment use count (fire and forget)
		await db.prisma.guildTag.update({
			where: { id: tag.id },
			data: { uses: { increment: 1 } },
		});

		await message.channel.send(tag.content);
	},
};
