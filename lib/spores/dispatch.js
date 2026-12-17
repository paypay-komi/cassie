"use strict";
/**
 * Routing for the three spores, kept separate from discord.js client wiring
 * so a host bot can call these from its own event files (Cassie does).
 */
const { handleXfixMessage, handleUndo, UNDO_PREFIX } = require("./xfix");
const { handleEchoMessage, handleEchoPress, ECHO_PREFIX } = require("./echo");
const {
	handlePanelCommand, handlePanelButton, handleHugPick, PANEL_PREFIX, ID,
} = require("./panel");

/** messageCreate: the two message-driven spores are independent. */
function onMessage(message, ctx) {
	handleXfixMessage(message, ctx).catch((e) => ctx.log.error?.("[spores] xfix:", e));
	handleEchoMessage(message, ctx).catch((e) => ctx.log.error?.("[spores] echo:", e));
}

/**
 * interactionCreate.
 * @param {{ slashCommand?: boolean }} [opts] set slashCommand:false when the
 *   host bot already owns the /spores command (e.g. via its text-command layer).
 */
async function onInteraction(interaction, ctx, opts = {}) {
	const slashCommand = opts.slashCommand !== false;
	try {
		if (interaction.isChatInputCommand()) {
			if (slashCommand && interaction.commandName === "spores") {
				await handlePanelCommand(interaction);
			}
			return;
		}
		const id = interaction.customId;
		if (!id?.startsWith("spore:")) return;
		if (interaction.isButton()) {
			if (id.startsWith(UNDO_PREFIX)) return await handleUndo(interaction);
			if (id.startsWith(ECHO_PREFIX)) return await handleEchoPress(interaction, ctx);
			if (id.startsWith(PANEL_PREFIX)) return await handlePanelButton(interaction, ctx);
		} else if (interaction.isUserSelectMenu() && id === ID.hugPick) {
			return await handleHugPick(interaction, ctx);
		}
	} catch (e) {
		ctx.log.error?.("[spores] interaction:", e);
		if (interaction.isRepliable?.() && !interaction.replied && !interaction.deferred) {
			interaction.reply({ content: "the mold failed me, try again", ephemeral: true }).catch(() => {});
		}
	}
}

module.exports = { onMessage, onInteraction };
