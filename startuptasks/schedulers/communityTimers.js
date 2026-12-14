const { getLogger } = require("../../lib/logger");
const giveaways = require("../../lib/giveawayFlow");
const polls = require("../../lib/pollFlow");

const TICK_MS = 15_000;

async function dispatch(client, guildId, kind, id) {
	if (!client.shard) {
		if (!client.guilds.cache.has(guildId)) return;
		if (kind === "giveaway") return giveaways.settle(client, id);
		if (kind === "poll") return polls.closePoll(client, id);
		return;
	}
	await client.shard.broadcastEval(
		async (c, ctx) => {
			if (!c.guilds.cache.has(ctx.guildId)) return null;
			if (ctx.kind === "giveaway" && c.giveaways) return c.giveaways.settle(c, ctx.id);
			if (ctx.kind === "poll" && c.polls) return c.polls.closePoll(c, ctx.id);
			return null;
		},
		{ context: { guildId, id, kind } },
	).catch(() => {});
}

/** True when the generated Prisma client exposes giveaway + poll delegates. */
function hasCommunityModels(prisma) {
	return (
		typeof prisma?.giveaway?.findMany === "function" &&
		typeof prisma?.poll?.findMany === "function"
	);
}

async function tick(client, log, state = { warnedMissingModels: false }) {
	const prisma = client.db?.prisma;
	if (!prisma) return;
	// Stale generated clients (gitignored) omit Giveaway/Poll until `npm run generate`.
	if (!hasCommunityModels(prisma)) {
		if (!state.warnedMissingModels) {
			state.warnedMissingModels = true;
			log.warn(
				"Prisma client is missing giveaway/poll delegates; run `npm run generate` and restart",
			);
		}
		return;
	}
	const now = new Date();
	const dueGiveaways = await prisma.giveaway
		.findMany({
			where: { ended: false, endsAt: { lte: now } },
			select: { id: true, guildId: true },
			take: 25,
		})
		.catch(() => []);
	for (const row of dueGiveaways) {
		await dispatch(client, row.guildId, "giveaway", row.id);
	}
	const duePolls = await prisma.poll
		.findMany({
			where: { closed: false, endsAt: { not: null, lte: now } },
			select: { id: true, guildId: true },
			take: 25,
		})
		.catch(() => []);
	for (const row of duePolls) {
		await dispatch(client, row.guildId, "poll", row.id);
	}
}

module.exports = {
	name: "communityTimers",
	description: "Ends due giveaways and polls",
	needsReadyClient: true,
	prerequisites: ["startPrisma"],
	reloadAble: true,
	shard0Only: true,
	timer: null,
	dispatch,
	hasCommunityModels,
	tick,

	async execute(client) {
		const log = getLogger("CommunityTimers");
		const state = { warnedMissingModels: false };
		const run = () => tick(client, log, state);
		this.timer = setInterval(() => {
			run().catch((err) => log.error("Tick failed", err));
		}, TICK_MS);
		this.timer.unref?.();
		log.info("Community timers started");
	},

	cleanUp() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	},
};
