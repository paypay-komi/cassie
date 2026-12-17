/**
 * Spores for Cassie: x-link fix, emote echo, button panel.
 * Shared logic lives next to this file (xfix.js, echo.js, panel.js, ...);
 * this file only builds the context Cassie's events/commands hand to them.
 */
const { getLogger } = require("../logger");
const { loadConfig } = require("./config");
const { createPrismaStore } = require("./store");
const { makeEchoState } = require("./echo");
const dispatch = require("./dispatch");

let ctx = null;

/** Lazily built once per process. */
function getCtx() {
	if (!ctx) {
		const config = loadConfig();
		ctx = {
			config,
			log: getLogger("Spores"),
			store: createPrismaStore(() => require("../../db").prisma),
			echo: makeEchoState(config),
		};
	}
	return ctx;
}

module.exports = {
	getCtx,
	onMessage: (message) => dispatch.onMessage(message, getCtx()),
	// /spores is owned by Cassie's text-command layer, so skip the raw slash route
	onInteraction: (interaction) =>
		dispatch.onInteraction(interaction, getCtx(), { slashCommand: false }),
};
