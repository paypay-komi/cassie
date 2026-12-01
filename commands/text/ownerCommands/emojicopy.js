const {
	PermissionsBitField,
	ContainerBuilder,
	TextDisplayBuilder,
	AttachmentBuilder,
	MessageFlags,
} = require("discord.js");
const JSZip = require("jszip");
const { getLogger } = require("../../../lib/logger");

const DELAY_MS = 350; // delay between emoji creations to avoid rate limits
const BATCH_SIZE = 10; // attachments per message in the fallback

function sleep(ms) {
	return new Promise((r) => setTimeout(r, ms));
}

function emojiExtension(emoji) {
	return emoji.animated ? "gif" : "png";
}

async function downloadEmoji(emoji) {
	const res = await fetch(
		emoji.imageURL({ size: 128, extension: emojiExtension(emoji) }),
	);
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return Buffer.from(await res.arrayBuffer());
}

// Used when not everything fits — send every source emoji image so they can be
// added by hand. Tries a single zip first, then falls back to 10-per-message.
async function sendImages(message, emojis, status) {
	await status(`Not everything fit — downloading all ${emojis.length} emoji images...`);

	const images = [];
	for (const emoji of emojis) {
		try {
			images.push({
				name: `${emoji.name}.${emojiExtension(emoji)}`,
				buffer: await downloadEmoji(emoji),
			});
		} catch {
			/* skip images that fail to download */
		}
	}
	if (!images.length) {
		return message.reply({
			content: "Couldn't download any emoji images.",
			allowedMentions: { parse: [] },
		});
	}

	// Try a single zip first.
	try {
		const zip = new JSZip();
		for (const image of images) zip.file(image.name, image.buffer);
		const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
		await message.channel.send({
			content: `📦 ${images.length} emoji image(s) that couldn't be copied — unzip and add them manually.`,
			files: [new AttachmentBuilder(buffer, { name: "emoji-copy.zip" })],
			allowedMentions: { parse: [] },
		});
		return;
	} catch {
		/* zip too large or failed; fall back to batches */
	}

	const files = images.map((image) => new AttachmentBuilder(image.buffer, { name: image.name }));
	for (let i = 0; i < files.length; i += BATCH_SIZE) {
		const batch = files.slice(i, i + BATCH_SIZE);
		await message.channel
			.send({
				content: `📦 Emoji images ${i + 1}-${i + batch.length} of ${files.length}`,
				files: batch,
				allowedMentions: { parse: [] },
			})
			.catch(() => {});
		await sleep(DELAY_MS);
	}
}

module.exports = {
	commandId: "1046504d-31f9-4b68-ab36-c8cb6e41dfb4",
	name: "emojicopy",
	aliases: ["copyemoji", "emoji", "emojis"],
	description: "Copy all emojis from one server to another; if they don't fit, send the images (owner only)",
	permissions: ["botOwner"],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},
	requiredBotPermissions: [
		PermissionsBitField.Flags.ManageEmojisAndStickers,
		PermissionsBitField.Flags.SendMessages,
	],

	async execute(message, args) {
		const log = getLogger("emojicopy");
		const client = message.client;

		// `emojicopy <sourceId> <targetId>` or `emojicopy <targetId>` (source = this server)
		let sourceId;
		let targetId;
		if (args.length >= 2) {
			[sourceId, targetId] = args;
		} else if (args.length === 1) {
			sourceId = message.guildId;
			targetId = args[0];
		} else {
			return message.reply({
				components: [
					new ContainerBuilder()
						.addTextDisplayComponents(
							new TextDisplayBuilder().setContent(
								"## Usage\n`c.emojicopy <sourceGuildId> <targetGuildId>`\n`c.emojicopy <targetGuildId>` (source = this server)\n\nCopies every emoji to the target. If they don't all fit, the images are sent here so you can add them manually.",
							),
						)
						.setAccentColor(0xfee75c),
				],
				flags: MessageFlags.IsComponentsV2,
				allowedMentions: { parse: [] },
			});
		}

		if (!/^\d{17,20}$/.test(sourceId) || !/^\d{17,20}$/.test(targetId)) {
			return message.reply({ content: "Both arguments must be valid guild IDs.", allowedMentions: { parse: [] } });
		}
		if (sourceId === targetId) {
			return message.reply({ content: "Source and target can't be the same server.", allowedMentions: { parse: [] } });
		}

		const sourceGuild = await client.guilds.fetch(sourceId).catch(() => null);
		const targetGuild = await client.guilds.fetch(targetId).catch(() => null);
		if (!sourceGuild) {
			return message.reply({ content: `Can't access source guild \`${sourceId}\` — is the bot in it?`, allowedMentions: { parse: [] } });
		}
		if (!targetGuild) {
			return message.reply({ content: `Can't access target guild \`${targetId}\` — is the bot in it?`, allowedMentions: { parse: [] } });
		}

		const botMember = await targetGuild.members.fetch(client.user.id).catch(() => null);
		if (!botMember?.permissions.has(PermissionsBitField.Flags.ManageEmojisAndStickers)) {
			return message.reply({ content: "I need **Manage Expressions** in the target server.", allowedMentions: { parse: [] } });
		}

		let statusMsg;
		const status = async (text) => {
			log.info(text);
			const payload = {
				components: [
					new ContainerBuilder()
						.addTextDisplayComponents(
							new TextDisplayBuilder().setContent(`## 😀 Emoji Copy\n${text}`),
						)
						.setAccentColor(0xfee75c),
				],
				flags: MessageFlags.IsComponentsV2,
			};
			if (statusMsg) await statusMsg.edit(payload).catch(() => {});
			else statusMsg = await message.reply({ ...payload, allowedMentions: { parse: [] } });
		};

		try {
			await status(`Fetching emojis from **${sourceGuild.name}**...`);
			const sourceEmojis = [...(await sourceGuild.emojis.fetch()).values()];
			if (!sourceEmojis.length) {
				await status(`**${sourceGuild.name}** has no emojis.`);
				return;
			}

			const existingNames = new Set(targetGuild.emojis.cache.map((e) => e.name));
			let created = 0;
			let skipped = 0;
			const failed = [];

			await status(`Copying ${sourceEmojis.length} emojis to **${targetGuild.name}**...`);
			for (const emoji of sourceEmojis) {
				if (existingNames.has(emoji.name)) {
					skipped++;
					continue;
				}
				try {
					const buffer = await downloadEmoji(emoji);
					await targetGuild.emojis.create({
						attachment: buffer,
						name: emoji.name,
						reason: `Emoji copy from ${sourceGuild.name}`,
					});
					existingNames.add(emoji.name);
					created++;
					await sleep(DELAY_MS);
				} catch (err) {
					failed.push({ name: emoji.name, error: err.message });
					log.warn(`Failed to copy emoji "${emoji.name}": ${err.message}`);
				}
			}

			const summary = [
				`## ${failed.length ? "⚠️" : "✅"} Emoji Copy Complete`,
				`**Source:** ${sourceGuild.name} (${sourceId})`,
				`**Target:** ${targetGuild.name} (${targetId})`,
				``,
				`**Created:** ${created}`,
				`**Already existed:** ${skipped}`,
				`**Failed:** ${failed.length}`,
			];
			if (failed.length) summary.push(``, failed.slice(0, 10).map((f) => `• \`${f.name}\` — ${f.error}`).join("\n"));
			await status(summary.join("\n"));

			if (failed.length) {
				await sendImages(message, sourceEmojis, status);
			}
		} catch (err) {
			log.error("Emoji copy failed:", err);
			await status(`## ❌ Emoji copy failed\n${err.message}`).catch(() => {});
		}
	},
};
