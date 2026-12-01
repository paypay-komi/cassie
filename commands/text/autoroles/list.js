const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const { formatAutoroleList } = require("../../../lib/autoroleList");

module.exports = {
	commandId: "b1b358c8-b3bf-4f68-9591-7613c9cc46c0",
	name: "list",
	description: "List configured auto roles",
	parent: "autorole",
	aliases: ["ls", "show", "view"],
	dmUse: false,
	guildUse: true,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageRoles],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const requirements =
			await prisma.guildMemberRoleRequirement.findMany({
				where: { guildId: guild.id },
				orderBy: { createdAt: "asc" },
			});

		if (!requirements.length) {
			return message.reply(
				buildMessage(
					"## No auto roles\nThis server has no auto roles configured. Use `autorole create @role <requirement>` to add one.",
					0xfee75c,
				),
			);
		}

		const roles = await guild.roles
			.fetch()
			.catch(() => guild.roles.cache);
		const ordered = requirements.slice().sort((a, b) => {
			const aRole = roles.get(a.roleId);
			const bRole = roles.get(b.roleId);
			return (bRole?.position ?? -1) - (aRole?.position ?? -1);
		});

		const page = Number.parseInt(args[0], 10) || 1;
		const result = formatAutoroleList(ordered, {
			page,
			roleLabel: (id) => roles.get(id)?.toString() || `${roleMention(id)}`,
		});

		return message.reply(buildMessage(result.text, 0x5865f2));
	},
};
