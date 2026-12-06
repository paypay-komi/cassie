const { PermissionsBitField } = require("discord.js");
const {
	recordSupporter,
	listSupporters,
	setSupporterHidden,
	removeSupporter,
} = require("../../../lib/supporters");

function parseAmount(input) {
	const n = Number(String(input ?? "").replace(/[$,\s]/g, ""));
	if (!Number.isFinite(n) || n < 0) return null;
	return Math.round(n * 100);
}

async function resolveUser(message, input) {
	const id = String(input || "").replace(/[<@!>]/g, "");
	if (!/^\d{15,20}$/.test(id)) return null;
	return (
		message.client.users.cache.get(id) ||
		(await message.client.users.fetch(id).catch(() => null))
	);
}

function money(cents, currency = "usd") {
	try {
		return new Intl.NumberFormat("en-US", {
			style: "currency",
			currency: String(currency || "usd").toUpperCase(),
		}).format((Number(cents) || 0) / 100);
	} catch {
		return `$${((Number(cents) || 0) / 100).toFixed(2)}`;
	}
}

module.exports = {
	commandId: "eb27a8a7-7495-4bc8-a586-0080ab1a38f5",
	name: "supporter",
	aliases: ["supporters", "donor"],
	description: "Manage the public supporters page.",
	permissions: ["botOwner"],
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	category: {
		name: "Bot",
		emoji: "🤖",
		description: "Bot information and configuration.",
		order: 10,
	},

	async execute(message, args) {
		const sub = String(args.shift() || "").toLowerCase();
		const reply = (content) =>
			message
				.reply({ content, allowedMentions: { parse: [] } })
				.catch(() => {});

		const usage =
			"Usage: `c.supporter add @user [amount] [--big]` | `remove @user` | `hide @user` | `show @user` | `list`";

		if (sub === "list") {
			const rows = await listSupporters({ limit: 10, includeHidden: true });
			if (!rows.length) return reply("No supporters yet.");
			const lines = rows.map((s, i) => {
				const hidden = s.hidden ? " (hidden)" : "";
				return `${i + 1}. <@${s.userId}> - ${money(s.totalCents, s.currency)} (${s.purchases} purchase${s.purchases === 1 ? "" : "s"}, ${s.tier}${hidden})`;
			});
			return reply(lines.join("\n"));
		}

		if (!["add", "remove", "hide", "show"].includes(sub)) {
			return reply(usage);
		}

		let target = message.mentions.users.first();
		let rest = args;
		if (target) {
			const index = args.findIndex((a) =>
				String(a).includes(target.id),
			);
			rest = args.filter((_, i) => i !== index);
		} else {
			target = await resolveUser(message, args[0]);
			rest = args.slice(1);
		}
		if (!target) return reply("Mention a user or provide a valid user ID.");

		if (sub === "remove") {
			const removed = await removeSupporter(target.id);
			return reply(
				removed
					? `Removed <@${target.id}> from supporters.`
					: `<@${target.id}> is not on the supporters list.`,
			);
		}

		if (sub === "hide" || sub === "show") {
			const updated = await setSupporterHidden(target.id, sub === "hide");
			return reply(
				updated
					? `<@${target.id}> is now ${sub === "hide" ? "hidden from" : "visible on"} the supporters page.`
					: `<@${target.id}> is not on the supporters list.`,
			);
		}

		const big = rest.includes("--big");
		const amountArg = rest.find((a) => a !== "--big");
		const amountCents = parseAmount(amountArg || "0");
		if (amountCents === null) {
			return reply(`Invalid amount \`${amountArg}\`. ${usage}`);
		}

		await recordSupporter({
			userId: target.id,
			displayName: target.globalName || target.username || null,
			avatarUrl:
				target.displayAvatarURL?.({ size: 128, extension: "png" }) ||
				null,
			amountCents,
			currency: "usd",
			tier: big ? "big_money" : "supporter",
			source: "manual",
		});

		return reply(
			`Added <@${target.id}> to supporters: ${money(amountCents)}${big ? " (big money)" : ""}.`,
		);
	},
};
