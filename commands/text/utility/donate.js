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

function skuTitle(sku) {
	if (sku.kind === "subscription") {
		return `Monthly donation - ${priceLabel(sku)}`;
	}
	return `${priceLabel(sku)} shout out`;
}

function buttonLabel(sku) {
	return priceLabel(sku);
}

module.exports = {
	commandId: "a1c4e7f2-9b3d-4e6a-8c2f-5d7b1e9a3c6f",
	name: "donate",
	aliases: ["donations", "dono", "supportcassie"],
	description: "Show the ways to support Cassie.",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.EmbedLinks,
	],
	category: {
		name: "Bot",
		emoji: "dY-",
		description: "Bot information and configuration.",
		order: 10,
	},

	async execute(message) {
		try {
			const data = await getDonateData();
			const skus = [...data.skus].sort((a, b) => {
				const aSub = a.kind === "subscription" ? 1 : 0;
				const bSub = b.kind === "subscription" ? 1 : 0;
				if (aSub !== bSub) return aSub - bSub;
				return Number(a.price?.amount || 0) - Number(b.price?.amount || 0);
			});

			if (!skus.length && !data.external?.length) {
				return message.reply({
					content: `Donation links are not available right now. Try ${DONATE_URL}`,
					allowedMentions: { parse: [] },
				});
			}

			const embed = new EmbedBuilder()
				.setTitle("Support Cassie")
				.setURL(DONATE_URL)
				.setColor(0x5865f2)
				.setDescription(
					"Optional support for hosting and AI costs. Thank you to everyone who helps keep Cassie running.",
				);

			for (const sku of skus) {
				embed.addFields({
					name: skuTitle(sku),
					value: `[${sku.kind === "subscription" ? "Subscribe in Discord" : "Buy in Discord"}](${sku.link})`,
					inline: true,
				});
			}

			if (data.external?.length) {
				embed.addFields({
					name: "Other ways to support",
					value: data.external
						.map((item) => `[${item.label}](${item.url})`)
						.join(" \u00b7 "),
					inline: false,
				});
			}

			embed.addFields({
				name: "Donate page",
				value: `[${DONATE_URL}](${DONATE_URL})`,
				inline: false,
			});

			const row = new ActionRowBuilder();
			for (const sku of skus.slice(0, 4)) {
				row.addComponents(
					new ButtonBuilder()
						.setStyle(ButtonStyle.Link)
						.setURL(sku.link)
						.setLabel(buttonLabel(sku)),
				);
			}
			row.addComponents(
				new ButtonBuilder()
					.setStyle(ButtonStyle.Link)
					.setURL(DONATE_URL)
					.setLabel("Donate Page"),
			);

			return message.reply({
				embeds: [embed],
				components: [row],
				allowedMentions: { parse: [] },
			});
		} catch {
			return message.reply({
				content: `Could not load donation links right now. Try ${DONATE_URL}`,
				allowedMentions: { parse: [] },
			});
		}
	},
};