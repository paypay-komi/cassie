const config = require("../../config.json");
const { Collection } = require("discord.js");
const { getLogger } = require("../../lib/logger");
module.exports = {
	name: "initClientVars",
	description: "Initialize client variables on startup",
	reloadAble: true, // some times we might want to reset these without restarting the bot
	priority: 1000000000,
	execute(client) {
		const log = getLogger("InitClient");
		client.owners = config.owners || [];
		client.slashCommands = new Collection();
		client.textCommands = new Collection();
		client.subcommandMap = {}; // parent → { subName → command }
		client.commandSettings = {}; // future per-channel/role/user overrides
		client.afk = new Map();
		// Inactivity purge engine, exposed so shard-aware callers can run it via
		// client.shard.broadcastEval on the shard that owns a guild.
		client.inactivity = require("../../lib/inactivity");
		// Join-time automod checks, exposed for the shard-aware scheduler.
		client.automodJoin = require("../../lib/automodJoin");
		// Required-verification checks, exposed for the shard-aware job queue.
		client.unverifiedCheck = require("../../lib/unverifiedCheck");
		// Birthday logic, exposed so the shard-aware scheduler can announce via
		// client.shard.broadcastEval on the shard that owns a guild.
		client.birthday = require("../../lib/birthday");
		// Giveaway and poll settlement runs on shard 0 and is dispatched to
		// the shard that actually has the guild.
		client.giveaways = require("../../lib/giveawayFlow");
		client.polls = require("../../lib/pollFlow");
		log.info("✅ Client variables initialized on startup");
	},
};
