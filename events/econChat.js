const { Events } = require("discord.js");
const { buildMessage } = require("../lib/v2Reply");
const { ACCENT } = require("../lib/econ/text");
const store = require("../lib/econ/store");
const { guildOf, userOf, parseShopPrefix, prepareAiReply } = require("../lib/econ/logic");
const ai = require("../lib/econ/ai");
const { refundCredit } = require("../lib/econ/ai");

const lastPersona = new Map();
let ledgerAt = 0;
let ledgerGuilds = null;
let ledgerBackoff = 0;

async function guildSnapshot() {
	if (Date.now() < ledgerBackoff) return null;
	if (ledgerGuilds && Date.now() - ledgerAt < 15000) return ledgerGuilds;
	try {
		const world = await store.load();
		ledgerGuilds = world.guilds;
		ledgerAt = Date.now();
		return ledgerGuilds;
	} catch {
		ledgerBackoff = Date.now() + 60000;
		return null;
	}
}

module.exports = {
	name: Events.MessageCreate,
	description: "Shop prefix, mention bunny, and channel personas",
	invalidate() {
		ledgerGuilds = null;
	},
	async execute(client, message) {
		if (!message.guild || message.author?.bot || !message.content) return;
		const prefix = await client.db.guild.getPrefix(message.guildId).catch(() => "c.");
		if (message.content.startsWith(prefix)) return;

		const handledShop = await shopPrefix(client, message).catch(() => false);
		if (handledShop) return;

		const mentioned = message.mentions?.users?.has?.(client.user?.id);
		if (mentioned) {
			await mentionBunny(client, message).catch(() => {});
			return;
		}
		await personaChat(client, message).catch(() => {});
	},
};

async function shopPrefix(client, message) {
	const guilds = await guildSnapshot();
	const guild = guilds?.[message.guildId];
	if (!guild?.shopPrefix) return false;
	const parsed = parseShopPrefix(message.content, guild.shopPrefix);
	if (!parsed) return false;
	const shop = client.textCommands?.get?.("shop");
	const sub = shop?.subcommands?.[parsed.sub];
	if (!sub?.execute) return false;
	// Run it as a normal c.shop command so permissions and overrides apply.
	const proxy = Object.create(message);
	proxy.content = ["c.shop", parsed.sub, ...parsed.args].join(" ");
	await require("./textCommandHandeler").execute(client, proxy);
	return true;
}

async function mentionBunny(client, message) {
	const text = message.content.replace(/<@!?\d+>/g, "").trim().slice(0, 500);
	if (!text) return;
	const result = await store.mutate((world) => {
		const guild = guildOf(world, message.guildId);
		if (!guild?.chatbotOn) return { ok: false, error: "off" };
		const prep = prepareAiReply(world, message.author.id, text);
		if (!prep.ok) return prep;
		const user = userOf(world, message.author.id);
		return {
			ok: true,
			aiCall: {
				system: ai.buildSystem(user, `Server persona: ${guild.chatbotPersona || "a helpful burrow bunny"}`),
				user: text,
			},
		};
	});
	if (!result.ok && result.error === "off") return;
	if (!result.ok && result.error === "no_credit") {
		await message.reply(buildMessage("🐰 Your local story credits are spent. `c.aicredits` shows when they refill.", ACCENT)).catch(() => {});
		return;
	}
	if (!result.ok) return;
	try {
		const answer = await ai.complete(result.aiCall);
		await message.reply(buildMessage(answer.slice(0, 1800), ACCENT)).catch(() => {});
	} catch {
		await store.mutate((world) => refundCredit(userOf(world, message.author.id))).catch(() => {});
		await message.reply(buildMessage("🐰 The mention bunny is napping (local model unreachable). Your credit was returned.", ACCENT)).catch(() => {});
	}
}

async function personaChat(client, message) {
	const key = `${message.channelId}:${message.author.id}`;
	if ((lastPersona.get(key) || 0) > Date.now() - 15000) return;
	const guilds = await guildSnapshot();
	const guild = guilds?.[message.guildId];
	const persona = ai.addressedPersona(guild?.personas, message.content);
	if (!persona || persona.channelId !== message.channelId) return;
	lastPersona.set(key, Date.now());
	const result = await store.mutate((fresh) => {
		const prep = prepareAiReply(fresh, message.author.id, message.content);
		if (!prep.ok) return prep;
		const user = userOf(fresh, message.author.id);
		return {
			ok: true,
			aiCall: {
				system: ai.buildSystem(
					user,
					`You are ${persona.name}, a channel bunny. Personality: ${persona.personality}. Stay in character, SFW, and short.`,
				),
				user: message.content.slice(0, 500),
			},
		};
	});
	if (!result.ok) return;
	try {
		const answer = await ai.complete(result.aiCall);
		await message.reply({
			content: `**${persona.name}:** ${answer}`.slice(0, 1900),
			allowedMentions: { parse: [] },
		}).catch(() => {});
	} catch {
		await store.mutate((fresh) => refundCredit(userOf(fresh, message.author.id))).catch(() => {});
	}
}
