const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");

const BATCH_SIZE = 100;
const BAR_LENGTH = 12;
const UPDATE_INTERVAL_MS = 1500;
const SUCCESS_COLOR = 0x5865f2;
const ERROR_COLOR = 0xe05252;
const MESSAGE_ID_RE = /^\d{16,20}$/;
const MESSAGE_LINK_RE =
	/^(?:https?:\/\/)?(?:www\.)?(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)\/?$/i;

function progressBar(ratio) {
	const clamped = Math.max(0, Math.min(1, ratio));
	const filled = Math.round(clamped * BAR_LENGTH);
	return "\u2588".repeat(filled) + "\u2591".repeat(BAR_LENGTH - filled);
}

function parseMessageLink(value) {
	const match = value.replace(/^<|>$/g, "").match(MESSAGE_LINK_RE);
	if (!match) return null;
	return {
		guildId: match[1],
		channelId: match[2],
		messageId: match[3],
	};
}

function newestId(messages) {
	let newest;
	for (const msg of messages.values()) {
		if (!newest || BigInt(msg.id) > BigInt(newest.id)) newest = msg;
	}
	return newest?.id;
}

function oldestId(messages) {
	let oldest;
	for (const msg of messages.values()) {
		if (!oldest || BigInt(msg.id) < BigInt(oldest.id)) oldest = msg;
	}
	return oldest?.id;
}

function scanRatio(latestId, cursorId, anchorId) {
	const span = BigInt(latestId) - BigInt(anchorId);
	if (span <= 0n) return 1;
	const done = BigInt(latestId) - BigInt(cursorId);
	if (done <= 0n) return 0;
	if (done >= span) return 1;
	return Number((done * 10000n) / span) / 10000;
}

function buildProgress({
	deleted,
	total,
	target,
	scanned,
	skippedOld,
	ratio,
	anchorId,
}) {
	const pct = Math.min(100, Math.floor(ratio * 100));
	const targetText = target ? ` from ${userMention(target.id)}` : "";
	const lines = [
		"## Purging messages",
		`${progressBar(ratio)} **${pct}%**${total === null ? " scanned" : ""}`,
	];

	if (total === null) {
		lines.push(`Deleted **${deleted}** messages after \`${anchorId}\`${targetText}`);
	} else {
		lines.push(`Deleted **${deleted}** / **${total}**${targetText}`);
	}
	if (total === null || target) {
		lines.push(`-# Scanned **${scanned}** messages`);
	}
	if (skippedOld) {
		lines.push(`-# Skipped **${skippedOld}** messages older than 14 days`);
	}

	return buildMessage(lines.join("\n"), SUCCESS_COLOR);
}

function buildFinal({
	deleted,
	total,
	target,
	scanned,
	skippedOld,
	ratio,
	anchorId,
	failure,
}) {
	const pct = Math.min(100, Math.floor(ratio * 100));
	const targetText = target ? ` from ${userMention(target.id)}` : "";
	const lines = [
		`## ${failure ? "Purge stopped" : "Purge complete"}`,
		`${progressBar(ratio)} **${pct}%**`,
		anchorId
			? `Purged **${deleted}** messages after \`${anchorId}\`${targetText}.`
			: `Purged **${deleted}** messages${targetText}.`,
	];

	if (!failure && total !== null && deleted < total) {
		lines.push("-# No more eligible messages were found.");
	}
	if (anchorId || target) lines.push(`-# Scanned **${scanned}** messages`);
	if (skippedOld) {
		lines.push(`-# Skipped **${skippedOld}** messages older than 14 days`);
	}
	if (failure) lines.push(`-# ${failure.slice(0, 1000)}`);

	return buildMessage(lines.join("\n"), failure ? ERROR_COLOR : SUCCESS_COLOR);
}

module.exports = {

commandId: "79a260ea-3cef-47ce-be5a-450c9ad868ab",
	name: "purge",
	parent: "mod",
	description: "Bulk delete messages, or everything after a message, link, or reply",
	usage: "mod purge [@user] [amount|messageId|messageLink] (or reply with mod purge)",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageMessages],
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
		PermissionsBitField.Flags.ManageMessages,
	],

	async execute(message, args) {
		const channel = message.channel;
		const target = message.mentions.users.first();
		const link = args.map(parseMessageLink).find(Boolean);
		const explicitId = args.find((a) => MESSAGE_ID_RE.test(a));
		const amountArgs = args.filter(
			(a) => /^\d+$/.test(a) && !MESSAGE_ID_RE.test(a),
		);
		const replyId = message.reference?.messageId;
		const looksLikeLink = args.some((a) =>
			/discord(?:app)?\.com\/channels\//i.test(a),
		);

		const fail = async (text) => {
			const sent = await channel
				.send(buildMessage(`## Purge failed\n${text}`, ERROR_COLOR))
				.catch(() => null);
			await message.delete().catch(() => {});
			if (sent) setTimeout(() => sent.delete().catch(() => {}), 5000);
		};

		if (looksLikeLink && !link) {
			return fail("I couldn't read that message link.");
		}

		let anchorId = null;
		if (link) {
			if (
				link.guildId !== message.guildId ||
				link.channelId !== message.channelId
			) {
				return fail("That message link is not from this channel.");
			}
			anchorId = link.messageId;
		} else if (explicitId) {
			anchorId = explicitId;
		} else if (!amountArgs.length && replyId) {
			anchorId = replyId;
		}

		const total = anchorId
			? null
			: amountArgs.length
				? Math.max(parseInt(amountArgs[0], 10), 1)
				: 50;

		if (anchorId) {
			const anchor = await channel.messages.fetch(anchorId).catch(() => null);
			if (!anchor) return fail("I couldn't find that message in this channel.");
			anchorId = anchor.id;
		}

		await message.delete().catch(() => {});
		const progressMessage = await channel
			.send(
				buildProgress({
					deleted: 0,
					total,
					target,
					scanned: 0,
					skippedOld: 0,
					ratio: 0,
					anchorId,
				}),
			)
			.catch(() => null);

		let deleted = 0;
		let scanned = 0;
		let skippedOld = 0;
		let before;
		let latestId;
		let ratio = 0;
		let failure = null;
		let lastEdit = Date.now();

		const updateProgress = async (force = false) => {
			if (!progressMessage) return;
			const now = Date.now();
			if (!force && now - lastEdit < UPDATE_INTERVAL_MS) return;
			lastEdit = now;
			await progressMessage
				.edit(
					buildProgress({
						deleted,
						total,
						target,
						scanned,
						skippedOld,
						ratio,
						anchorId,
					}),
				)
				.catch(() => {});
		};

		try {
			while (true) {
				if (total !== null && deleted >= total) break;
				if (total === null && ratio >= 1) break;

				const batch = await channel.messages.fetch({
					limit: BATCH_SIZE,
					...(before ? { before } : {}),
				});
				if (!batch.size) break;

				scanned += batch.size;
				if (!latestId) latestId = newestId(batch);
				const oldest = oldestId(batch);
				if (!oldest) break;

				const candidates = [];
				for (const msg of batch.values()) {
					if (progressMessage && msg.id === progressMessage.id) continue;
					if (anchorId && BigInt(msg.id) <= BigInt(anchorId)) continue;
					if (target && msg.author.id !== target.id) continue;
					candidates.push(msg);
					if (total !== null && candidates.length >= total - deleted) break;
				}

				if (candidates.length) {
					const result = await channel.bulkDelete(candidates, true);
					deleted += result.size;
					skippedOld += candidates.length - result.size;
				}

				before = oldest;
				if (total === null) {
					ratio = scanRatio(latestId, oldest, anchorId);
				} else {
					ratio = Math.min(1, deleted / total);
				}
				await updateProgress();

				if (batch.size < BATCH_SIZE) break;
				if (total === null && BigInt(oldest) <= BigInt(anchorId)) break;
			}
		} catch (err) {
			failure = err?.message || "Unknown error";
		}

		if (total === null && !failure) ratio = 1;

		const finalPayload = buildFinal({
			deleted,
			total,
			target,
			scanned,
			skippedOld,
			ratio,
			anchorId,
			failure,
		});

		if (progressMessage) {
			await progressMessage.edit(finalPayload).catch(() => {});
			setTimeout(() => progressMessage.delete().catch(() => {}), 4000);
			return;
		}

		const finalMessage = await channel.send(finalPayload).catch(() => null);
		if (finalMessage) {
			setTimeout(() => finalMessage.delete().catch(() => {}), 4000);
		}
	},
};
