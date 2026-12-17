// Vote boosts, timed unbans, and weekly/monthly highlight posts.
const { Events: DiscordEvents } = require("discord.js");
const voteEmitter = require("../lib/voteEmitter");

const TIMER = Symbol.for("cassie.levelmod.timer");
const VOTE = Symbol.for("cassie.levelmod.vote");

module.exports = {
	name: DiscordEvents.ClientReady,
	once: true,
	async execute(client) {
		const runtime = require("../lib/levelmod/runtime");
		if (globalThis[VOTE]) voteEmitter.off("vote", globalThis[VOTE]);
		const onVote = (payload) => {
			runtime.onVote(client, payload).catch(() => {});
		};
		globalThis[VOTE] = onVote;
		voteEmitter.on("vote", onVote);

		if (globalThis[TIMER]) clearInterval(globalThis[TIMER]);
		const timer = setInterval(() => {
			runtime.tick(client).catch(() => {});
		}, 15 * 60 * 1000);
		timer.unref?.();
		globalThis[TIMER] = timer;
		runtime.tick(client).catch(() => {});
	},
};
