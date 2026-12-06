// AI-assisted: posts/updates the persistent verification panel (captcha-style
// button) in the configured channel and remembers the message id.
const db = require("../db");
const { getLogger } = require("./logger");

const log = getLogger("VerifyPanel");

const DEFAULT_PANEL = [
	"## 🔒 Verification",
	"Click the button below to verify and get access.",
	"",
	"Verification checks your connection for known VPNs, proxies, and Tor, and helps detect alternate accounts. Your IP is **never stored raw** — only a keyed, server-scoped hash.",
].join("\n");

async function saveMessageId(guildId, messageId) {
	try {
		await db.prisma.altGuardConfig.update({
			where: { guildId },
			data: { verifyPanelMessageId: messageId },
		});
	} catch (err) {
		log.warn?.(`failed to store panel id for ${guildId}: ${err.message}`);
	}
}

async function syncPanel(client, guildId, cfg) {
	if (!cfg?.verifyChannelId) {
		return { ok: false, error: "no panel channel configured" };
	}

	const channel = await client.channels
		.fetch(cfg.verifyChannelId)
		.catch(() => null);
	if (!channel || !channel.isTextBased?.()) {
		return { ok: false, error: "panel channel is unavailable" };
	}

	const Discord = require("discord.js");
	const content = String(cfg.verifyPanelMessage || "").trim() || DEFAULT_PANEL;
	const buttonLabel = String(cfg.verifyButtonLabel || "").trim() || "Verify";
	const row = new Discord.ActionRowBuilder().addComponents(
		new Discord.ButtonBuilder()
			.setCustomId("altguard_verify")
			.setLabel(buttonLabel)
			.setStyle(Discord.ButtonStyle.Primary),
	);

	if (cfg.verifyPanelMessageId) {
		const edited = await channel.messages
			.fetch(cfg.verifyPanelMessageId)
			.then((msg) => msg.edit({ content, components: [row] }))
			.then(() => true)
			.catch(() => false);
		if (edited) return { ok: true, messageId: cfg.verifyPanelMessageId };
	}

	const sent = await channel
		.send({ content, components: [row] })
		.catch((err) => {
			log.warn?.(`failed to post panel for ${guildId}: ${err.message}`);
			return null;
		});
	if (!sent) return { ok: false, error: "could not post the panel" };

	await saveMessageId(guildId, sent.id);
	return { ok: true, messageId: sent.id };
}

module.exports = { syncPanel, DEFAULT_PANEL };
