const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { listPacks, getGuildTheme } = require("../../../lib/themes");

module.exports = {
	commandId: "f0643e9c-e18f-459b-8524-32c0cda776fc",
	name: "list",
	parent: "theme",
	description: "List available theme packs",
	aliases: ["ls"],
	dmUse: false,
	guildUse: true,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message) {
		const prisma = message.client.db.prisma;
		const current = await getGuildTheme(prisma, message.guild.id);
		const packs = listPacks();

		const lines = [
			"## Theme packs",
			`**Current:** ${current.name} (\`${current.id}\`)`,
			"",
		];

		for (const pack of packs) {
			const marker = pack.id === current.id ? " (current)" : "";
			lines.push(
				`**${pack.name}** \`${pack.id}\`${marker} - ${pack.description}`,
			);
		}

		lines.push("", "Use `theme set <pack>` to change it.");
		return message.reply(buildMessage(lines.join("\n"), 0x5865f2));
	},
};
