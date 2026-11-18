const {
	PermissionsBitField,
	TextDisplayBuilder,
	MessageFlags,
	ContainerBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
} = require("discord.js");
const db = require("../../../db");
const { DateTime } = require("luxon");
module.exports = {
	commandId: "7310a1d5-97fe-4e1b-8b4a-b2cc077fa31c",
	name: "get",
	parent: "time",
	description: "Get a mentioned user's current time",
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory],

	async execute(message) {
		if (!message.mentions.users.first()) {
			return message.reply(
				"Mention someone to get their current time.\n\nExample: `c.time get @user`",
			);
		}
		const other_persons_time_zone_data =
			await db.prisma.userTimezone.findUnique({
				where: { userId: message.mentions.users.first().id },
			});
		if (!other_persons_time_zone_data)
			return message.reply(
				`${message.mentions.users.first().displayName} hasn't set their timezone yet.\n\nAsk them to run \`c.time set 9:30 PM\` with their current local time.`,
			);
		let timezone;
		if (other_persons_time_zone_data.timeZoneString !== "NONE") {
			timezone = other_persons_time_zone_data.timeZoneString;
		} else {
			const offsetMinutes = other_persons_time_zone_data.minsOffset;

			const sign = offsetMinutes >= 0 ? "+" : "-";
			const absMinutes = Math.abs(offsetMinutes);

			const hours = String(Math.floor(absMinutes / 60)).padStart(2, "0");
			const minutes = String(absMinutes % 60).padStart(2, "0");

			timezone = `UTC${sign}${hours}:${minutes}`;
		}
		const dt = DateTime.now().setZone(timezone);
		const user = message.mentions.users.first();

		const title = new TextDisplayBuilder().setContent(
			`# 🕒 ${user.displayName}'s Time`,
		);

		const body = new TextDisplayBuilder().setContent(
			[
				`## ${dt.toFormat("h:mm a")}`,
				`### ${dt.toFormat("cccc, LLLL d")}`,
				"",
				`- 🌍 ${timezone}`,
				`- ☀️ DST: ${dt.isInDST ? "Yes" : "No"}`,
			].join("\n"),
		);

		const separator = new SeparatorBuilder().setSpacing(
			SeparatorSpacingSize.Small,
		);

		const container = new ContainerBuilder()
			.addTextDisplayComponents(title)
			.addSeparatorComponents(separator)
			.addTextDisplayComponents(body);

		message.reply({
			components: [container],
			flags: MessageFlags.IsComponentsV2,
		});
	},
};
