const { Events } = require("discord.js");
const { handleActionCommand } = require("../lib/actionCommandHandler");
const { getActionCommands } = require("../lib/actionUserCommand");
const { RETURN_PREFIX, handleActionReturn } = require("../lib/actionReturn");

module.exports = {
	name: Events.InteractionCreate,
	description: "returns an action gif to the person who sent it",

	async execute(client, interaction) {
		if (!interaction.isButton()) return;
		if (!interaction.customId?.startsWith(RETURN_PREFIX)) return;

		return handleActionReturn(interaction, {
			resolveCommand(action) {
				return getActionCommands(client).get(action) || null;
			},
			executeAction(message, args, command) {
				return handleActionCommand(message, args, command, {
					allowReturn: false,
				});
			},
		});
	},
};
