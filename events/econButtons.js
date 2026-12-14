const { Events, MessageFlags } = require("discord.js");
const { buildMessage } = require("../lib/v2Reply");
const { render, ACCENT } = require("../lib/econ/text");
const { runButton, actorFrom } = require("../lib/econ/runner");
const { PermissionsBitField } = require("discord.js");

const ROUTES = {
	lotto: ["carrotlotto", ["buy", "1"]],
	scratch: ["scratchcard", []],
	banner: ["bannerpull", null],
	race: ["bunnyrace", null],
	quest: ["quests", null],
};

module.exports = {
	name: Events.InteractionCreate,
	description: "Buttons for the global burrow economy",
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
			await interaction.deferReply();
			const member = interaction.member;
			const result = await runButton(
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
			const view = render(route[0], result);
			await interaction.editReply(buildMessage(view.text, ACCENT));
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
