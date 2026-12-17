// Confirm buttons for levelmod. customIds always start with levelmod:.
const { Events, PermissionsBitField } = require("discord.js");
const access = require("../lib/levelmod/access");

module.exports = {
	name: Events.InteractionCreate,
	async execute(client, interaction) {
		if (!interaction.isButton?.()) return;
		const id = interaction.customId || "";
		if (!id.startsWith("levelmod:")) return;

		try {
			if (id === "levelmod:lvltest") {
				const { previewPayload } = require("../lib/levelmod/dispatch");
				const settings = await client.db.prisma.levelmodGuild.findUnique({
					where: { guildId: interaction.guildId },
				}).catch(() => null);
				const fake = {
					guild: interaction.guild,
					author: interaction.user,
					member: interaction.member,
					client,
				};
				const payload = await previewPayload(fake, settings);
				await interaction.reply({ ...payload, flags: 64 }).catch(async () => {
					await interaction.reply({ content: "🐰 Preview hop sent.", flags: 64 });
				});
				return;
			}

			if (id.startsWith("levelmod:massrole:")) {
				const [, , mode, roleId] = id.split(":");
				if ((mode !== "add" && mode !== "remove") || !/^\d{17,20}$/.test(roleId || "")) return;
				const perms = interaction.member?.permissions;
				const owner = interaction.guild?.ownerId === interaction.user.id;
				const admin = perms?.has?.(PermissionsBitField.Flags.Administrator);
				const manageRoles = perms?.has?.(PermissionsBitField.Flags.ManageRoles);
				const roleIds = interaction.member?.roles?.cache ? [...interaction.member.roles.cache.keys()] : [];
				const staff = await client.db.prisma.levelmodStaffRole.findMany({
					where: { guildId: interaction.guildId, kind: "moderator" },
				}).catch(() => []);
				const allowed = access.canModerate({
					owner,
					admin,
					manageRoles,
					roleIds,
					staffRoleIds: staff.map((row) => row.roleId),
				});
				if (!allowed) {
					await interaction.reply({ content: "🥕 Your paws can't do that.", flags: 64 });
					return;
				}
				await interaction.deferReply();
				const { applyMassRole } = require("../lib/levelmod/runtime");
				const result = await applyMassRole(interaction.guild, roleId, mode);
				const verb = mode === "add" ? "gave the role to" : "took the role from";
				await interaction.editReply(`🐰 I ${verb} **${result.done}** bunnies.${result.failed ? ` ${result.failed} were out of reach.` : ""}`);
			}
		} catch (err) {
			const payload = { content: `🐰 That button stumbled. ${err.message || "Unknown error"}`, flags: 64 };
			if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
			else await interaction.reply(payload).catch(() => {});
		}
	},
};
