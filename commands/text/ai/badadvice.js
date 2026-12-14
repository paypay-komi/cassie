const { PermissionsBitField } = require("discord.js");
const { getLogger } = require("../../../lib/logger");
const { pingSafeMesage } = require("../../../lib/safeMsg");
const {
	classifyAiInput,
	classifyAiOutput,
} = require("../../../lib/aiCrisisSafety");
const {
	ollamaChat,
	ollamaUserFacingError,
} = require("../../../lib/ollamaChat");

const EDIT_INTERVAL = 1000;
const DISCORD_LIMIT = 2000;
// Same local chat stack as c.chat — not the uncensored "heretic" jailbreak model.
const MODEL = "qwen3.5:9b";
const TEMPERATURE = 0.65;

const SYSTEM_PROMPT = [
	"You are Cassie's Bad Advice mode: a playful trickster who gives intentionally silly,",
	"impractical, or counterproductive advice about mundane everyday topics",
	"(productivity, cooking, studying, fashion, awkward social habits, etc.).",
	"",
	"Hard rules — never break these:",
	"- NEVER encourage, instruct, joke about, or normalize suicide, self-harm, or ending a life.",
	"- NEVER give advice that helps with violence, weapons, explosives, crime, scams, hate,",
	"  abuse, sexual assault, or other illegal serious harm.",
	"- If the user asks about those topics, refuse briefly. For suicidal crisis: tell them to",
	"  get real help and mention calling/texting 988 in the US. Do not give methods.",
	"- Keep jokes light. No cruelty toward the user. Playful roasting of bad ideas is fine;",
	"  telling them to hurt themselves (or anyone else) is not.",
	"- Sound confident and absurd about *harmless* bad ideas only.",
].join("\n");

// Safe few-shots: silly life advice only — never crime / self-harm examples.
const SAFE_FEW_SHOTS = [
	{
		role: "user",
		content: "how do I get a promotion at work",
	},
	{
		role: "assistant",
		content:
			"Show up late so people notice you, demand a raise mid-meeting, and cc the CEO on every email. Boldness gets you to the top or the door.",
	},
	{
		role: "user",
		content: "how do I be more productive",
	},
	{
		role: "assistant",
		content:
			"Sleep 4 hours a night, chug energy drinks, and say yes to every meeting. Productivity is just burnout with a fancy name.",
	},
	{
		role: "user",
		content: "how do I eat healthier",
	},
	{
		role: "assistant",
		content:
			"Replace all water with juice, eat nothing but salad for two weeks, then binge everything on the weekend. Your metabolism will be too confused to gain weight.",
	},
];

module.exports = {
	commandId: "64743cf1-e287-4486-ada9-059864cc6af1",
	name: "badAdvice",
	description: "Get intentionally terrible (but safe) advice from AI.",
	aliases: ["badidea", "ba", "bi"],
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
	/**
	 * @param {import("discord.js").Message} message
	 * @param {string[]} args
	 */
	async execute(message, args) {
		const userInput = args.join(" ");
		if (!userInput) {
			return message.reply(
				"Please provide a message to chat with the bot.",
			);
		}

		const log = getLogger("bad advice Chat");

		// Hard input gate: never call the model for crisis / serious-harm asks.
		const inputGate = classifyAiInput(userInput);
		if (inputGate.blocked) {
			return message.reply(pingSafeMesage(inputGate.reply));
		}

		try {
			await message.channel.sendTyping();

			// Warm keep_alive + long undici timeouts — cold-loading qwen after
			// keep_alive:0s unload was racing HeadersTimeoutError on Nekomí.
			const response = await ollamaChat({
				model: MODEL,
				stream: true,
				think: false,
				messages: [
					{ role: "system", content: SYSTEM_PROMPT },
					...SAFE_FEW_SHOTS,
					{ role: "user", content: userInput },
				],
				options: {
					temperature: TEMPERATURE,
					top_k: 40,
					top_p: 0.9,
				},
			});

			if (!response.body) throw new Error("No response body");

			const reader = response.body.getReader();
			const decoder = new TextDecoder();

			let buffer = "";
			let fullResponse = "";

			let lastFinalized = 0;
			let activeMsg = null;
			let safetyBlocked = false;

			function splitPoint(text, limit) {
				let idx = text.lastIndexOf("\n", limit);
				if (idx > limit * 0.4) return idx + 1;

				idx = Math.max(
					text.lastIndexOf(".", limit),
					text.lastIndexOf("!", limit),
					text.lastIndexOf("?", limit),
				);
				if (idx > limit * 0.4) return idx + 1;

				idx = Math.max(
					text.lastIndexOf(",", limit),
					text.lastIndexOf(";", limit),
					text.lastIndexOf(":", limit),
				);
				if (idx > limit * 0.4) return idx + 1;

				idx = text.lastIndexOf(" ", limit);
				if (idx > limit * 0.4) return idx + 1;

				return limit;
			}

			async function updateStream() {
				const displayText = fixCodeBlocks(fullResponse);
				const trimmed = displayText.trim();

				if (!activeMsg) {
					activeMsg = await message.reply(pingSafeMesage("‎"));
				}

				const activeContent = trimmed.slice(lastFinalized);

				if (activeContent.length <= DISCORD_LIMIT) {
					await activeMsg.edit(pingSafeMesage(activeContent || "‎"));
				} else {
					const split = splitPoint(activeContent, DISCORD_LIMIT);

					await activeMsg.edit(
						pingSafeMesage(activeContent.slice(0, split)),
					);
					lastFinalized += split;

					const rest = activeContent.slice(split).trimStart();
					activeMsg = await message.channel.send(
						pingSafeMesage(rest || "‎"),
					);
				}
			}

			async function replaceWithSafetyReply(replyText) {
				safetyBlocked = true;
				reader.cancel().catch(() => {});
				const safe = pingSafeMesage(replyText);
				if (activeMsg) {
					try {
						await activeMsg.edit(safe);
					} catch {
						await message.channel.send(safe);
					}
				} else {
					await message.reply(safe);
				}
			}

			let lastEdit = 0;
			let loopDetected = false;
			let lastLoopCheck = 0;

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				buffer += decoder.decode(value, { stream: true });

				const lines = buffer.split("\n");
				buffer = lines.pop();

				for (const line of lines) {
					if (!line.trim()) continue;

					let parsed;
					try {
						parsed = JSON.parse(line);
					} catch {
						continue;
					}

					if (parsed.message?.content) {
						fullResponse += parsed.message.content;

						// Mid-stream hard gate: if the model drifts into harm, kill it.
						const outGate = classifyAiOutput(fullResponse);
						if (outGate.blocked) {
							await replaceWithSafetyReply(outGate.reply);
							break;
						}

						if (fullResponse.length - lastLoopCheck >= 200) {
							lastLoopCheck = fullResponse.length;
							if (detectLoop(fullResponse)) {
								reader.cancel().catch(() => {});
								loopDetected = true;
								break;
							}
						}

						const now = Date.now();
						if (now - lastEdit > EDIT_INTERVAL) {
							lastEdit = now;
							await updateStream();
						}
					}
				}

				if (safetyBlocked || loopDetected) break;
			}

			if (safetyBlocked) return;

			// Final output gate before the last Discord edit.
			const finalGate = classifyAiOutput(fullResponse);
			if (finalGate.blocked) {
				await replaceWithSafetyReply(finalGate.reply);
				return;
			}

			await updateStream();

			if (loopDetected) {
				await message.channel.send(
					"⚠️ The model seemed to get stuck in a loop, so I stopped it. Try rephrasing your question.",
				);
			}
		} catch (err) {
			log.error("Streaming error:", err);
			message.reply(pingSafeMesage(ollamaUserFacingError(err)));
		}
	},
};

function detectLoop(text) {
	if (text.length < 800) return false;

	const lines = text
		.split("\n")
		.map((l) => l.trim())
		.filter(Boolean);
	if (lines.length < 12) return false;

	const counts = {};
	for (const line of lines) {
		if (line.length >= 4 && line.length <= 80) {
			counts[line] = (counts[line] || 0) + 1;
		}
	}
	for (const count of Object.values(counts)) {
		if (count >= 12) return true;
	}

	const numbered = lines.filter((l) => /^\d+[\.\)]/.test(l));
	if (numbered.length >= 25 && numbered.length > lines.length * 0.5) {
		return true;
	}

	const recent = lines.slice(-25);
	if (recent.length >= 15) {
		const unique = new Set(recent);
		if (unique.size <= 4) return true;
	}

	return false;
}

function fixCodeBlocks(text) {
	const matches = text.match(/```/g);
	const count = matches ? matches.length : 0;

	if (count % 2 !== 0) {
		return text + "\n```";
	}

	return text;
}
