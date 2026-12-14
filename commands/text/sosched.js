const runtime = require("../../lib/serverops/runtime");
const automation = require("../../lib/serverops/automation");
const { category, hop, deny } = require("../../lib/serverops/kit");

module.exports = {
	commandId: "7c1a0b2e-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "sosched",
	aliases: ["pawsched"],
	description: "Post a burrow message on a timer, in up to 10 channels.",
	slash: false,
	category,
	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const action = (args[0] || "list").toLowerCase();
		const prisma = message.client.db.prisma;
		if (action === "list") {
			const rows = await prisma.serveropsSchedule.findMany({ where: { guildId: message.guildId }, take: 15 });
			if (!rows.length) return message.reply(hop("🥕 No scheduled hops yet."));
			return message.reply(hop(rows.map((row) => `\`${row.id.slice(-6)}\` ${row.intervalMin ? `every ${row.intervalMin}m` : `week ${row.weekdays.join(",")}`} · ${(row.channelIds || []).length} channels`).join("\n"), { egg: true }));
		}
		if (action === "remove") {
			const rows = await prisma.serveropsSchedule.findMany({ where: { guildId: message.guildId } });
			const row = rows.find((item) => item.id.endsWith(args[1] || "") || item.id === args[1]);
			if (!row) return message.reply(hop("🥕 Name a short id from `sosched list`."));
			await prisma.serveropsSchedule.delete({ where: { id: row.id } });
			return message.reply(hop("🐰 Schedule cleared.", { egg: true }));
		}
		if (action !== "add") return message.reply(hop("🥕 `sosched add 60 #a #b Hello` or `sosched add week 1,3,5 9:00 #a Carrot time`."));
		let intervalMin = null;
		let weekdays = [];
		let hour = null;
		let minute = null;
		let cursor = 1;
		if (args[1] === "week") {
			weekdays = String(args[2] || "").split(",").map((day) => Number(day)).filter((day) => day >= 0 && day <= 6);
			const clock = /^(\d{1,2}):(\d{2})$/.exec(args[3] || "");
			if (!weekdays.length || !clock) return message.reply(hop("🥕 Usage: `sosched add week 1,5 9:00 #channel text`. Days are UTC 0-6."));
			hour = Number(clock[1]);
			minute = Number(clock[2]);
			cursor = 4;
		} else {
			intervalMin = Math.max(5, Math.min(7 * 24 * 60, Number(args[1]) || 0));
			if (!intervalMin) return message.reply(hop("🥕 Give a minute interval of at least 5."));
			cursor = 2;
		}
		const channelTokens = [];
		while (args[cursor] && /<#\d+>|\d{17,20}/.test(args[cursor])) {
			channelTokens.push(args[cursor]);
			cursor++;
		}
		const parsed = automation.parseChannelList(channelTokens);
		if (!parsed.ok) return message.reply(hop("🥕 Name 1 to 10 channels, then the message."));
		const content = args.slice(cursor).join(" ").trim().slice(0, 1800);
		if (!content) return message.reply(hop("🥕 The scheduled message needs words."));
		const next = automation.nextRun({ intervalMin, weekdays, hour, minute, from: new Date() });
		if (!next) return message.reply(hop("🥕 I couldn't find the next hop. Check the weekdays and clock."));
		const row = await prisma.serveropsSchedule.create({
			data: { guildId: message.guildId, channelIds: parsed.ids, content, intervalMin, weekdays, hour, minute, nextRun: next },
		});
		return message.reply(hop(`🐰 Schedule \`${row.id.slice(-6)}\` hops <t:${Math.floor(next.getTime() / 1000)}:R>.`, { egg: true }));
	},
};
