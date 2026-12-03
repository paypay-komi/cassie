"use strict";
/**
 * sporelink — a tiny mold courier bun.
 * Watches lop-media, sprouts clearer embeds, and leaves Cassie alone.
 */
const { Client, GatewayIntentBits, Events, Partials } = require("discord.js");
const { loadEnv, ENV_PATH } = require("./lib/env");
const { handleMessage, handleUnsprout, isUnsproutId, allowedIdsFromEnv } = require("./lib/handler");

loadEnv();

const token = process.env.DISCORD_TOKEN;
if (!token) {
	console.error(`DISCORD_TOKEN missing (expected in ${ENV_PATH})`);
	process.exit(1);
}

const log = {
	info: (m) => console.log(`[sporelink] ${m}`),
	warn: (m) => console.warn(`[sporelink] ${m}`),
};

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.MessageContent,
	],
	partials: [Partials.Channel],
	allowedMentions: { parse: [] },
});

client.once(Events.ClientReady, (c) => {
	log.info(`ready as ${c.user.tag}`);
});

client.on(Events.MessageCreate, (message) => {
	handleMessage(message, { log, allowedIds: allowedIdsFromEnv() }).catch((e) => {
		log.warn(`message handler: ${e.message}`);
	});
});

client.on(Events.InteractionCreate, (interaction) => {
	if (!interaction.isButton() || !isUnsproutId(interaction.customId)) return;
	handleUnsprout(interaction, { log }).catch((e) => {
		log.warn(`unsprout handler: ${e.message}`);
	});
});

client.login(token).catch((e) => {
	log.warn(`login failed: ${e.message}`);
	process.exit(1);
});

function shutdown(signal) {
	log.info(`got ${signal}, tucking in`);
	client.destroy();
	process.exit(0);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
