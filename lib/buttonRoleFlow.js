const { MessageFlags, PermissionsBitField } = require("discord.js");
const { planRoleToggle } = require("./buttonRoles");

async function handleButton(client, interaction) {
	const [, panelId, roleId] = interaction.customId.split(":");
	const prisma = client.db.prisma;
	const panel = await prisma.buttonRolePanel.findUnique({
		where: { id: panelId },
		include: { entries: true },
	});
	if (!panel || panel.guildId !== interaction.guildId) {
		return interaction.reply({
			content: "That role menu is gone.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}
	const entry = panel.entries.find((item) => item.roleId === roleId);
	if (!entry) {
		return interaction.reply({
			content: "That role is no longer on the menu.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}

	const guild = interaction.guild;
	const me = guild.members.me;
	const role = guild.roles.cache.get(roleId);
	if (!role || !me?.permissions?.has(PermissionsBitField.Flags.ManageRoles) || role.position >= me.roles.highest.position) {
		return interaction.reply({
			content: "I can't change that role. Move my role above it and give me Manage Roles.",
			flags: MessageFlags.Ephemeral,
		}).catch(() => {});
	}

	const member = await guild.members.fetch(interaction.user.id).catch(() => null);
	if (!member) return;
	const current = [...member.roles.cache.keys()];
	const plan = planRoleToggle({
		mode: panel.mode,
		roleIds: panel.entries.map((item) => item.roleId),
		currentRoleIds: current,
		clickedRoleId: roleId,
	});
	if (plan.remove.length) await member.roles.remove(plan.remove).catch(() => {});
	if (plan.add.length) await member.roles.add(plan.add).catch(() => {});
	const added = plan.add.includes(roleId);
	return interaction.reply({
		content: added ? `Gave you ${role}.` : `Removed ${role}.`,
		flags: MessageFlags.Ephemeral,
	}).catch(() => {});
}

module.exports = { handleButton };
