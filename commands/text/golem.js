const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const golems = require("../../lib/fun/golems");
const persist = require("../../lib/fun/persist");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];

function needGuild(message) {
	if (!message.guildId) return "This command only works in a server, not in DMs.";
	return null;
}

async function loadGolem(prisma, guildId, userId, kind) {
	return prisma.funGolem.findUnique({
		where: { guildId_userId_kind: { guildId, userId, kind } },
	});
}

module.exports = {
	commandId: "5466f24e-435a-4dcf-812a-e9917739772a",
	name: "golem",
	aliases: ["fungolem"],
	slash: false,
	description: "Mining and fisherman golems. Extra cores cost server currency.",
	category: CATEGORY,
	dmUse: false,
	usage: "{prefix}golem mine",
	examples: ["{prefix}golem fish", "{prefix}golem core mine", "{prefix}golem collect"],
	requiredBotPermissions: PERMS,
	async execute(message, args) {
		const guildError = needGuild(message);
		if (guildError) return message.reply(buildMessage(guildError, ACCENT));
		const prisma = message.client?.db?.prisma;
		if (!prisma) return message.reply(buildMessage("Database is unavailable.", ACCENT));
		const sub = String(args[0] || "status").toLowerCase();
		const guildId = message.guildId;
		const userId = message.author.id;
		const money = await persist.currencyReplies(message, buildMessage);
		if (!money.config.enabled) return message.reply(money.reply(await money.disabled(), ACCENT));
		const profile = await persist.ensureProfile(prisma, guildId, userId, "golem");
		const rows = await prisma.funGolem.findMany({ where: { guildId, userId } });

		if (sub === "status" || sub === "help") {
			return message.reply(money.reply(golems.statusText(rows, profile), ACCENT));
		}

		if (sub === "core") {
			const kind = golems.normalizeKind(args[1]) || (rows.length === 1 ? rows[0].kind : null);
			const golem = rows.find((row) => row.kind === kind);
			const result = golems.addCore(golem, profile);
			if (result.error) return message.reply(money.reply(result.message, ACCENT));
			await persist.saveProfile(prisma, profile, { carrots: result.profile.carrots });
			await prisma.funGolem.update({
				where: { id: golem.id },
				data: { cores: result.golem.cores, level: result.golem.level },
			});
			return message.reply(money.reply(result.message, ACCENT));
		}

		if (sub === "collect") {
			const kind = golems.normalizeKind(args[1]);
			const targets = kind ? rows.filter((row) => row.kind === kind) : rows;
			if (!targets.length) return message.reply(money.reply("No golem pouch to collect. `c.golem mine` or `c.golem fish`.", ACCENT));
			let next = { ...profile };
			const notes = [];
			for (const golem of targets) {
				const result = golems.collect(golem, next);
				if (result.error) {
					notes.push(result.message);
					continue;
				}
				next = result.profile;
				await prisma.funGolem.update({ where: { id: golem.id }, data: { stored: 0 } });
				notes.push(result.message);
			}
			await persist.saveProfile(prisma, profile, { carrots: next.carrots, fish: next.fish });
			return message.reply(money.reply(notes.join("\n"), ACCENT));
		}

		const kind = golems.normalizeKind(sub);
		if (!kind) return message.reply(money.reply("Try `c.golem mine`, `c.golem fish`, `c.golem core`, or `c.golem collect`.", ACCENT));
		let golem = await loadGolem(prisma, guildId, userId, kind);
		if (!golem) {
			const created = golems.createGolem(kind);
			golem = await prisma.funGolem.create({
				data: { guildId, userId, ...created.golem },
			});
		}
		const result = golems.harvest(golem, Date.now());
		if (result.error) return message.reply(money.reply(result.message, ACCENT));
		await prisma.funGolem.update({
			where: { id: golem.id },
			data: { stored: result.golem.stored, lastHarvestAt: result.golem.lastHarvestAt },
		});
		return message.reply(money.reply(`${golem.cores === result.golem.cores && !rows.find((row) => row.kind === kind) ? "A new golem woke up. " : ""}${result.message} \`c.golem collect\` empties the pouch.`, ACCENT));
	},
};
