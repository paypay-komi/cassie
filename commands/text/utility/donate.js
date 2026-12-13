const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	PermissionsBitField,
} = require("discord.js");
const { getDonateData } = require("../../../lib/donate");

const DONATE_URL = "https://cassiethebot.com/donate";

function money(price) {
	if (!price) return "Monthly";
	const exponent = Number(price.currency_exponent ?? 2);
	const amount =
		Number(price.amount || 0) / Math.pow(10, Number.isFinite(exponent) ? exponent : 2);
	try {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: String(price.currency || "usd").toUpperCase(),
		}).format(amount);
	} catch {
		return `$${amount.toFixed(2)}`;
	}
}

function priceLabel(sku) {
	const price = money(sku.price);
	return sku.kind === "subscription" ? `${price}/mo` : price;
}

function escapeMarkdownLinkLabel(label) {
	return String(label || "")
		.replace(/\\/g, "\\\\")
		.replace(/\[/g, "\\[")
		.replace(/\]/g, "\\]");
}

function skuLine(sku) {
	const title = escapeMarkdownLinkLabel(sku.title || sku.name || "Support");
	const price = priceLabel(sku);
	const tag = sku.badge ? ` · ${sku.badge}` : "";
	const link = String(sku.link || "").trim();
	if (!link) return `**${title}** — ${price}${tag}`;
	// Link the tier name once (not the price too) so multi-tier fields stay
	// under Discord's 1024-char embed field limit.
	return `**[${title}](${link})** — ${price}${tag}`;
}

/** Split markdown lines into embed fields that stay within Discord's 1024 limit. */
function chunkFieldLines(name, lines, { inline = false, max = 1020 } = {}) {
	const fields = [];
	let buf = [];
	let len = 0;
	for (const line of lines) {
		const piece = String(line || "");
		const add = (buf.length ? 1 : 0) + piece.length;
		if (buf.length && len + add > max) {
			fields.push({
				name: fields.length ? `${name} (more)` : name,
				value: buf.join("\n"),
				inline,
			});
			buf = [piece];
			len = piece.length;
		} else {
			buf.push(piece);
			len += add;
		}
	}
	if (buf.length) {
		fields.push({
			name: fields.length ? `${name} (more)` : name,
			value: buf.join("\n"),
			inline,
		});
	}
	return fields;
}

module.exports = {
	escapeMarkdownLinkLabel,
	skuLine,
	priceLabel,
	chunkFieldLines,
	commandId: "a1c4e7f2-9b3d-4e6a-8c2f-5d7b1e9a3c6f",
	name: "donate",
	aliases: ["donations", "dono", "supportcassie"],
	description: "Support Cassie with Discord store shout-outs or a monthly Sustainer (c.donate).",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.EmbedLinks,
	],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot info, help, and optional support (try c.donate).",
		order: 10,
	},

	async execute(message) {
		try {
			const data = await getDonateData();
			const skus = data.skus || [];

			if (!skus.length && !data.external?.length) {
				return message.reply({
					content: `Donation links are not available right now. Try ${DONATE_URL}`,
					allowedMentions: { parse: [] },
				});
			}

			const monthly = skus.filter((s) => s.kind === "subscription");
			const oneTime = skus.filter((s) => s.kind !== "subscription");
			const featured = (data.featured || []).filter(
				(s) => s.kind !== "subscription",
			);

			const embed = new EmbedBuilder()
				.setTitle("Support Cassie")
				.setURL(DONATE_URL)
				.setColor(0x7c6cff)
				.setDescription(
					"Optional support for hosting and AI. **Core Cassie stays free to use** — donations aren’t required for the main bot.\n\nTap a tier name or price to open that Discord store item. After checkout, Cassie can shout you out in the support server. Discord’s own listing may show a shorter store name — the price should still match.",
				);

			if (monthly.length) {
				embed.addFields(
					...chunkFieldLines(
						"Monthly (recurring)",
						monthly.map(skuLine),
					),
				);
			}

			const starter =
				oneTime.find((s) => s.group === "starter" && Number(s.amountCents) === 99) ||
				oneTime.find((s) => s.group === "starter");
			const recommended =
				oneTime.find((s) => s.badge === "Popular") ||
				oneTime.find((s) => s.featured && s.group !== "starter") ||
				featured[0];
			const highlight = [starter, recommended].filter(
				(sku, index, list) =>
					sku && list.findIndex((other) => other.id === sku.id) === index,
			);
			if (highlight.length) {
				embed.addFields(
					...chunkFieldLines(
						"Easy picks (one-time)",
						highlight.map(skuLine),
					),
				);
			}

			if (oneTime.length) {
				const highlightedIds = new Set(highlight.map((s) => s.id));
				const starters = oneTime.filter(
					(s) => s.group === "starter" && !highlightedIds.has(s.id),
				);
				const rest = oneTime.filter(
					(s) => s.group !== "starter" && !highlightedIds.has(s.id),
				);
				if (starters.length) {
					embed.addFields(
						...chunkFieldLines(
							"More quick thank-yous",
							starters.map(skuLine),
							{ inline: true },
						),
					);
				}
				if (rest.length) {
					embed.addFields(
						...chunkFieldLines(
							"Bigger shout outs",
							rest.map(skuLine),
							{ inline: false },
						),
					);
				}
			}

			if (data.external?.length) {
				embed.addFields({
					name: "Other ways to support",
					value: data.external
						.map((item) => `[${item.label}](${item.url})`)
						.join(" · "),
					inline: false,
				});
			}

			embed.addFields({
				name: "Full store",
				value: `[Open the donate page](${DONATE_URL})${
					data.storeUrl ? ` · [Discord store](${data.storeUrl})` : ""
				}`,
				inline: false,
			});

			const row = new ActionRowBuilder();
			const buttons = [];
			const monthlySku = monthly[0];
			if (monthlySku?.link) {
				buttons.push(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(monthlySku.link)
						.setLabel(monthlySku.cta || "Start monthly"),
				);
			}
			if (starter?.link) {
				buttons.push(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(starter.link)
						.setLabel(
							`${priceLabel(starter)} ${starter.title || "Soft Boop"}`.slice(
								0,
								80,
							),
						),
				);
			}
			if (recommended?.link && recommended.id !== starter?.id) {
				buttons.push(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(recommended.link)
						.setLabel(
							`${priceLabel(recommended)} ${recommended.title || "Spotlight"}`.slice(
								0,
								80,
							),
						),
				);
			}
			for (const button of buttons.slice(0, 5)) row.addComponents(button);

			return message.reply({
				embeds: [embed],
				components: [row],
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			console.error("c.donate failed:", err);
			// Last resort: still point people somewhere useful instead of dying silent.
			try {
				const data = await getDonateData();
				const first = (data.skus || []).find((s) => s.link) || null;
				const row = new ActionRowBuilder().addComponents(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(DONATE_URL)
						.setLabel("Donate page"),
				);
				if (first?.link) {
					row.addComponents(
						new ButtonBuilder()
							.setStyle(ButtonStyle.Link)
							.setURL(first.link)
							.setLabel("Discord store item"),
					);
				}
				return message.reply({
					content:
						"Couldn’t build the full donate list in Discord (message limits). Use the buttons below:",
					components: [row],
					allowedMentions: { parse: [] },
				});
			} catch {
				return message.reply({
					content: `Could not load donation links right now. Try ${DONATE_URL}`,
					allowedMentions: { parse: [] },
				});
			}
		}
	},
};
