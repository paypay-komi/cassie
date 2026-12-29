const { Events, MessageFlags } = require("discord.js");
const { buildMessage } = require("../lib/v2Reply");
const { render, carriedText, ACCENT } = require("../lib/econ/text");
const { MONEY_COMMANDS } = require("../lib/econ/commands");
const { runButton, actorFrom } = require("../lib/econ/runner");
const { PermissionsBitField } = require("discord.js");

const ROUTES = {
	lotto: ["lottery", ["buy", "1"]],
	scratch: ["scratchcard", []],
	banner: ["bannerpull", null],
	race: ["animalrace", null],
	quest: ["quests", null],
};

module.exports = {
	name: Events.InteractionCreate,
	description: "Buttons for the burrow economy",
	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		const id = interaction.customId || "";
		if (!id.startsWith("econ:")) return;
		const [, action, arg] = id.split(":");
		const route = ROUTES[action];
		if (!route) return;
		let args = route[1];
		if (action === "banner") args = [arg || "meadow", "1"];
		if (action === "race") args = [arg, "25"];
		if (action === "quest") args = ["claim", arg];
		try {
			if (MONEY_COMMANDS.has(route[0])) {
				if (!interaction.guild) {
					return interaction.reply({ content: "That one only works in a server.", flags: MessageFlags.Ephemeral });
				}
				// Buttons follow the same server economy settings as the commands.
				const config = await client.db.economy.getConfig(interaction.guildId);
				if (!config.enabled) {
					const { renderGuildThemeMessage } = require("../lib/themes");
					const text = await renderGuildThemeMessage(client.db.prisma, interaction.guildId, "economyDisabled");
					return interaction.reply({ content: text, flags: MessageFlags.Ephemeral });
				}
				const lockId = config.economyChannel?.replace(/[<#>]/g, "");
				if (lockId && lockId !== interaction.channelId && interaction.guild.channels.cache.has(lockId)) {
					return interaction.reply({ content: `Economy commands can only be used in <#${lockId}>.`, flags: MessageFlags.Ephemeral });
				}
			}
			await interaction.deferReply();
			const member = interaction.member;
			const { result, currency, carried } = await runButton(
				{
					userId: interaction.user.id,
					guildId: interaction.guildId,
					channelId: interaction.channelId,
					actor: {
						manageGuild: Boolean(member?.permissions?.has?.(PermissionsBitField.Flags.ManageGuild)),
						roleIds: [...(member?.roles?.cache?.keys?.() || [])],
					},
				},
				route[0],
				args,
			);
			const view = render(route[0], result, currency);
			const text = carried ? `${view.text}\n${carriedText(carried, currency)}` : view.text;
			await interaction.editReply(buildMessage(text, ACCENT));
		} catch {
			if (interaction.deferred || interaction.replied) {
				await interaction.editReply(buildMessage("🐰 That button thumped the wrong way. Nothing was saved.", ACCENT)).catch(() => {});
			} else {
				await interaction.reply({
					content: "🐰 That button thumped the wrong way.",
					flags: MessageFlags.Ephemeral,
				}).catch(() => {});
			}
		}
	},
};

// actorFrom is available if a later caller wants the message shape.
module.exports.actorFrom = actorFrom;
