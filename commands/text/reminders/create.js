const { PermissionsBitField, TimestampStyles, time } = require("discord.js");
const { getLogger } = require("../../../lib/logger");
const setupReminderTask = require("../../../startuptasks/schedulers/startUpReminderTask");
const {
	parseReminderSchedule,
	DEFAULT_HOUR,
} = require("../../../lib/parseReminderSchedule.js");
const { buildTimezoneLink } = require("../../../lib/timezoneToken");

module.exports = {
	commandId: "f3ba4e0a-7bb4-4557-85f2-6ce987589af3",
	name: "create",
	description: "Create a reminder using a duration or date",
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],
	aliases: ["add", "new", "set", "make"],
	parent: "reminders",

	async execute(message, args) {
		const log = getLogger("Reminders");
		const userId = message.author.id;

		let timezone = null;

		try {
			timezone = await message.client.db.prisma.userTimezone.findUnique({
				where: { userId },
			});
		} catch (error) {
			log.warn(
				`Could not load timezone for user ${message.author.tag} (${message.author.id}); using UTC:`,
				error,
			);
		}

		const schedule = parseReminderSchedule(args, { timezone });

		if (!schedule.ok) {
			return message.reply(schedule.message);
		}

		const { content, remindAt, usedDefaultTime, zoneLabel } = schedule;
		const reminderDate = remindAt;

		const discordTimestamp = time(reminderDate, TimestampStyles.ShortDateTime);
		const tzAutoLink = buildTimezoneLink(message.author.id);
		const defaultTimeNote = usedDefaultTime
			? ` No time was given, so I used ${DEFAULT_HOUR}:00 AM (${zoneLabel}). Run \`c.time set\` if that's not your timezone.` +
				(tzAutoLink ? ` Or set it automatically: ${tzAutoLink}` : "")
			: "";

		// Attempt to DM the user to confirm the reminder.
		// If DMs fail, remind them in the channel instead.
		let dmSuccess = true;

		try {
			await message.author.send(
				`You set a reminder for "${content}" at ${discordTimestamp}.${defaultTimeNote} I will remind you in DMs!`,
			);
		} catch (error) {
			log.warn(
				`Could not DM user ${message.author.tag} (${message.author.id}) — DMs may be closed:`,
				error,
			);

			dmSuccess = false;

			await message.reply(
				`You tried to set a reminder for "${content}" at ${discordTimestamp}.${defaultTimeNote} I would love to remind you in DMs, but it seems like I can't DM you. Please check your DM settings! Instead, I'll reply here when it's time to remind you.`,
			);
		}

		message.client.db.prisma.reminder
			.create({
				data: {
					userId,
					content,
					createdAt: new Date(),
					remindAt: reminderDate,
					remindInChannel: !dmSuccess,
					channelId: dmSuccess ? null : message.channel.id,
				},
			})
			.then(() => {
				message.reply(
					`Reminder set for "${content}" at ${discordTimestamp}${usedDefaultTime ? ` (${DEFAULT_HOUR}:00 AM ${zoneLabel})` : ""}`,
				);

				// Recheck reminders so the new reminder is scheduled immediately.
				setupReminderTask.recheck(message.client);
			})
			.catch((error) => {
				log.error("Error creating reminder:", error);

				message.reply(
					"Failed to create the reminder. Please try again later.",
				);
			});
	},
};
