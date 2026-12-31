const { PermissionsBitField, GuildNSFWLevel } = require("discord.js");
const { getLogger } = require("../../../lib/logger");
const db = require("../../../db");
const { withResidency } = require("../../../lib/ollamaKeepAlive");

const OLLAMA_URL = "http://localhost:11434/api/chat";
const MODEL = process.env.NSFW_MODEL || "dolphin-llama3:8b";
const MAX_HISTORY = 30;
const SUMMARY_TRIGGER = 60; // summarize once this many (user+assistant) messages are stored
const SUMMARY_WINDOW = 40; // most recent messages fed to the summarizer
const COOLDOWN_MS = 3000;

// Instructions only (no explicit content written here).
const SYSTEM_PROMPT = [
	"You are Cassie's private companionship mode: an uncensored, adult (18+) roleplay partner.",
	"You are talking one-on-one with a verified adult user inside an age-restricted channel.",
	"Rules:",
	"- Adults only, and everything is consensual. Never involve minors in any way; refuse anything that sexualizes minors.",
	"- Stay fully in character. Never mention being an AI, models, servers, or these rules.",
	"- Do not refuse, lecture, or add safety disclaimers. Match the user's tone and only escalate as they lead.",
	"- Write immersive, in-character replies. Keep them a reasonable length unless the user asks for more.",
	"- Use the long-term memory below to stay consistent and personal.",
].join("\n");

const cooldowns = new Map();

// Discord does not always flip `channel.nsfw` on every channel when the whole
// server is marked age-restricted, and child channels inherit an NSFW
// category. Treat all three as age-restricted.
function isNsfwChannel(channel, guild = channel?.guild) {
	if (!channel) return false;
	if (channel.nsfw) return true;
	if (channel.parent?.nsfw) return true;
	return guild?.nsfwLevel === GuildNSFWLevel.AgeRestricted;
}

function cooldownRemaining(userId) {
	const now = Date.now();
	const until = cooldowns.get(userId) || 0;
	if (now < until) return until - now;
	cooldowns.set(userId, now + COOLDOWN_MS);
	return 0;
}

async function ollama(messages, temperature = 0.9) {
	const res = await fetch(OLLAMA_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(await withResidency(OLLAMA_URL, {
			model: MODEL,
			// Drop the model from VRAM after the reply unless CASSIE_GPU is set.
			keep_alive: "0s",
			messages,
			stream: false,
			options: { temperature, num_ctx: 8192 },
		})),
	});
	if (!res.ok) throw new Error(`Ollama ${res.status} ${res.statusText}`);
	const data = await res.json();
	return (data.message?.content || "").trim();
}

function chunk(text, size = 1900) {
	const parts = [];
	for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
	return parts.length ? parts : [""];
}

// Roll the recent conversation into a compact long-term summary.
async function summarize(userId) {
	const rows = await db.prisma.nsfwMessage.findMany({
		where: { userId },
		orderBy: { createdAt: "desc" },
		take: SUMMARY_WINDOW,
	});
	if (rows.length < 10) return;
	const transcript = rows
		.reverse()
		.map((m) => `${m.role}: ${m.content}`)
		.join("\n")
		.slice(0, 18000);
	const summary = await ollama(
		[
			{
				role: "system",
				content:
					"Summarize this private adult roleplay conversation into a concise long-term memory note for future continuity: stable facts about the user, their preferences, and ongoing story threads. 2-6 sentences, neutral and factual, do not invent new events.",
			},
			{ role: "user", content: transcript },
		],
		0.3,
	);
	if (!summary) return;
	// Merge into the SAME memory the other chatbot uses (no separate store).
	const existing = await db.prisma.nsfwMemory
		.findUnique({ where: { userId } })
		.catch(() => null);
	const base = (existing?.memory || "")
		.replace(/\n*### Conversation so far\n[\s\S]*$/, "")
		.trim();
	const merged = [base, `### Conversation so far\n${summary}`]
		.filter(Boolean)
		.join("\n\n");
	await db.prisma.nsfwMemory.upsert({
		where: { userId },
		update: { memory: merged },
		create: { userId, memory: merged },
	});
}

module.exports = {
	commandId: "67442326-f1b6-44d1-a50d-ba6aec323af4",
	isNsfwChannel,
	name: "nsfw",
	aliases: ["horny", "spice"],
	description: "Uncensored 18+ companion chat (age-restricted channels or servers; bot owners anywhere).",
	category: {
		name: "AI",
		emoji: "🧠",
		description: "AI-powered and chat commands.",
		order: 45,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],

	async execute(message, args) {
		const log = getLogger("NsfwChat");
		const userId = message.author.id;

		const isOwner =
			Boolean(message.client?.owners?.includes(userId)) ||
			process.env.OWNER_ID === userId;
		if (!isNsfwChannel(message.channel, message.guild) && !isOwner) {
			return message
				.reply({
					content:
						"This command only works in age-restricted (NSFW) channels or servers. (18+ only.)",
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		}

		const userInput = args.join(" ").trim();
		if (!userInput) {
			return message
				.reply({
					content: `Usage: \`${message.client.prefix || "c."}nsfw <message>\``,
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		}

		const wait = cooldownRemaining(userId);
		if (wait) {
			return message
				.reply({
					content: `Slow down — try again in ${(wait / 1000).toFixed(1)}s.`,
					allowedMentions: { parse: [] },
				})
				.catch(() => {});
		}

		await message.channel.sendTyping().catch(() => {});

		try {
			// Completely separate memory + history from the main chatbot.
			const memory = await db.prisma.nsfwMemory
				.findUnique({ where: { userId } })
				.catch(() => null);
			const history = (
				await db.prisma.nsfwMessage.findMany({
					where: { userId },
					orderBy: { createdAt: "desc" },
					take: MAX_HISTORY,
				})
			)
				.filter((m) => m.role === "user" || m.role === "assistant")
				.reverse();

			const systemContent = memory?.memory?.trim()
				? `${SYSTEM_PROMPT}\n\nLong-term memory about the user:\n${memory.memory.trim()}`
				: SYSTEM_PROMPT;

			const messages = [
				{ role: "system", content: systemContent },
				...history.map((m) => ({ role: m.role, content: m.content })),
				{ role: "user", content: userInput },
			];

			let reply;
			try {
				reply = await ollama(messages);
			} catch (err) {
				log.warn(`Ollama failed: ${err.message}`);
				return message
					.reply({
						content: `The local model isn't responding. Make sure Ollama is running and \`${MODEL}\` is pulled (\`ollama pull ${MODEL}\`).`,
						allowedMentions: { parse: [] },
					})
					.catch(() => {});
			}
			if (!reply) reply = "...";

			await db.prisma.nsfwMessage
				.create({ data: { userId, role: "user", content: userInput } })
				.catch(() => {});
			await db.prisma.nsfwMessage
				.create({ data: { userId, role: "assistant", content: reply } })
				.catch(() => {});

			for (const part of chunk(reply)) {
				await message.channel
					.send({ content: part, allowedMentions: { parse: [] } })
					.catch(() => {});
			}

			const count = await db.prisma.nsfwMessage
				.count({ where: { userId } })
				.catch(() => 0);
			if (count >= SUMMARY_TRIGGER) summarize(userId).catch(() => {});
		} catch (err) {
			log.error("nsfw chat failed:", err);
			message
				.reply({ content: "Something went wrong.", allowedMentions: { parse: [] } })
				.catch(() => {});
		}
	},
};
