const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const {
	listRoleLinks,
	createRoleLink,
	updateRoleLink,
	deleteRoleLink,
	syncGuildRoleLinks,
} = require("../../../lib/roleLinks");

function resolveRole(guild, input) {
	const value = String(input || "").trim();
	if (!value) return null;
	const id = value.replace(/[<@&>!]/g, "");
	if (/^\d{17,20}$/.test(id)) {
		return guild.roles.cache.get(id) || null;
	}
	const lower = value.toLowerCase();
	return (
		guild.roles.cache.find((role) => role.name.toLowerCase() === lower) ||
		null
	);
}

module.exports = {
	commandId: "c8f4b2a1-7d3e-4a9b-8c6f-2e5d1a9b3c7f",
	name: "rolelink",
	aliases: ["rolelinks", "linkedroles"],
	description: "Link roles together so one role grants another.",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.EmbedLinks,
		PermissionsBitField.Flags.ManageRoles,
	],
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	category: {
		name: "Bot",
		emoji: "dY-",
		description: "Bot information and configuration.",
		order: 10,
	},

	async execute(message, args) {
		const guild = message.guild;
		const prefix = message.client.prefix || "c.";
		if (!guild) {
			return message.reply({
				content: "This command only works in a server.",
				allowedMentions: { parse: [] },
			});
		}

		const sub = String(args.shift() || "list").toLowerCase();
		const usage = `Usage: \`${prefix}rolelink add @Target @Source1 [@Source2...]\` | \`remove @Target\` | \`list\` | \`sync\``;

		if (sub === "list") {
			const links = await listRoleLinks(guild.id, { force: true });
			if (!links.length) {
				return message.reply({
					content: `No role links configured. ${usage}`,
					allowedMentions: { parse: [] },
				});
			}
			const embed = new EmbedBuilder()
				.setTitle("Role Links")
				.setColor(0x5865f2)
				.setDescription(
					links
						.map((link) => {
							const target = guild.roles.cache.get(link.targetRoleId);
							const sources = link.sourceRoleIds
								.map((id) => guild.roles.cache.get(id))
								.filter(Boolean);
							return `**${link.name}**\nTarget: ${target || "`deleted role`"}\nSources: ${
								sources.length
									? sources.join(", ")
									: "`none`"
							}${link.enabled ? "" : "\n*disabled*"}`;
						})
						.join("\n\n"),
				);
			return message.reply({
				embeds: [embed],
				allowedMentions: { parse: [] },
			});
		}

		if (sub === "sync") {
			const result = await syncGuildRoleLinks(message.client, guild.id);
			return message.reply({
				content: result.ok
					? `Synced role links: scanned **${result.scanned}** members, added **${result.added}**, removed **${result.removed}**.`
					: `Could not sync role links: ${result.error}`,
				allowedMentions: { parse: [] },
			});
		}

		const target = resolveRole(guild, args.shift());
		if (!target || target.managed || target.id === guild.id) {
			return message.reply({
				content: `Mention a valid target role (not @everyone or a managed role). ${usage}`,
				allowedMentions: { parse: [] },
			});
		}

		const existing = (await listRoleLinks(guild.id, { force: true })).find(
			(link) => link.targetRoleId === target.id,
		);

		if (sub === "remove" || sub === "delete") {
			if (!existing) {
				return message.reply({
					content: `No role link targets ${target}.`,
					allowedMentions: { parse: [] },
				});
			}
			await deleteRoleLink(existing.id);
			return message.reply({
				content: `Removed the role link for ${target}. Existing members keep the role.`,
				allowedMentions: { parse: [] },
			});
		}

		if (sub !== "add" && sub !== "set") {
			return message.reply({
				content: usage,
				allowedMentions: { parse: [] },
			});
		}

		const sources = args.map((arg) => resolveRole(guild, arg)).filter(Boolean);
		if (!sources.length) {
			return message.reply({
				content: `Mention at least one source role. ${usage}`,
				allowedMentions: { parse: [] },
			});
		}
		if (sources.some((role) => role.managed || role.id === guild.id)) {
			return message.reply({
				content: "Source roles cannot be @everyone or managed roles.",
				allowedMentions: { parse: [] },
			});
		}
		if (sources.some((role) => role.id === target.id)) {
			return message.reply({
				content: "The target role cannot also be a source role.",
				allowedMentions: { parse: [] },
			});
		}

		const sourceRoleIds = [...new Set(sources.map((role) => role.id))];
		const saved = existing
			? await updateRoleLink(existing.id, {
					name: target.name,
					sourceRoleIds,
					enabled: true,
				})
			: await createRoleLink({
					guildId: guild.id,
					name: target.name,
					targetRoleId: target.id,
					sourceRoleIds,
				});

		const result = await syncGuildRoleLinks(message.client, guild.id);
		return message.reply({
			content:
				`${existing ? "Updated" : "Created"} role link **${saved.name}**: ${sources.join(", ")} → ${target}.` +
				(result.ok
					? `\nSynced **${result.scanned}** members (added **${result.added}**, removed **${result.removed}**).`
					: `\nCould not sync existing members: ${result.error}`),
			allowedMentions: { parse: [] },
		});
	},
};