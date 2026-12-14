const runtime = require("../../../lib/serverops/runtime");
const automation = require("../../../lib/serverops/automation");
const { buildMessage } = require("../../../lib/v2Reply");
const { deny } = require("../../../lib/serverops/kit");

module.exports = {
	commandId: "b0000003-4d55-4a1e-9c31-0a6f8e2b11c9",
	name: "add",
	parent: "schedule",
	description: "Add a schedule.",
	slash: false,
	dmUse: false,

	async execute(message, args) {
		const blocked = deny(message, runtime.permFlags(message.member));
		if (blocked) return blocked;
		const prisma = message.client.db.prisma;
		let intervalMin = null;
		let weekdays = [];
		let hour = null;
		let minute = null;
		let cursor = 0;
		if (args[0] === "week") {
			weekdays = String(args[1] || "").split(",").map((day) => Number(day)).filter((day) => day >= 0 && day <= 6);
			const clock = /^(\d{1,2}):(\d{2})$/.exec(args[2] || "");
			if (!weekdays.length || !clock) return message.reply(buildMessage("Usage: `schedule add week 1,5 9:00 #channel text`. Days are UTC 0-6."));
			hour = Number(clock[1]);
			minute = Number(clock[2]);
			cursor = 3;
		} else {
			intervalMin = Math.max(5, Math.min(7 * 24 * 60, Number(args[0]) || 0));
			if (!intervalMin) return message.reply(buildMessage("`schedule add 60 #a #b Hello` or `schedule add week 1,3,5 9:00 #a Message`."));
			cursor = 1;
		}
		const channelTokens = [];
		while (args[cursor] && /<#\d+>|\d{17,20}/.test(args[cursor])) {
			channelTokens.push(args[cursor]);
			cursor++;
		}
		const parsed = automation.parseChannelList(channelTokens);
		if (!parsed.ok) return message.reply(buildMessage("Name 1 to 10 channels, then the message."));
		const content = args.slice(cursor).join(" ").trim().slice(0, 1800);
		if (!content) return message.reply(buildMessage("The scheduled message needs words."));
		const next = automation.nextRun({ intervalMin, weekdays, hour, minute, from: new Date() });
		if (!next) return message.reply(buildMessage("I couldn't find the next run time. Check the weekdays and clock."));
		const row = await prisma.serveropsSchedule.create({
			data: { guildId: message.guildId, channelIds: parsed.ids, content, intervalMin, weekdays, hour, minute, nextRun: next },
		});
		return message.reply(buildMessage(`Schedule \`${row.id.slice(-6)}\` next runs <t:${Math.floor(next.getTime() / 1000)}:R>.`));
	},
};
