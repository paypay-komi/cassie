const { userMention, channelMention, roleMention } = require("discord.js");
const { getLogger } = require("../../lib/logger");
const db = require("../../db");
const MAX_TIMEOUT_MS = 2_147_483_647;
module.exports = {
	name: "startUpReminderTask",
	description: "Start the reminder task on startup",
	reloadAble: true,
	shard0Only: true,
	timer: null,
	async execute(client) {
		const log = getLogger("ReminderTask");
		const runTask = async () => {
			const now = new Date();
			const reminders = await db.prisma.reminder.findMany({
				where: { remindAt: { lte: now } },
			});

			await Promise.all(
				reminders.map(async (reminder) => {
					let delivered = false;
					try {
						if (reminder.remindInChannel && reminder.channelId) {
							const channel = await client.channels.fetch(
								reminder.channelId,
							);
							if (channel) {
								await channel.send(
									`�?� Reminder for ${userMention(reminder.userId)}: ${reminder.content}`,
								);
								delivered = true;
							} else {
								log.warn(
									`Could not find channel ${reminder.channelId} to send reminder for user ${reminder.userId}.`,
								);
							}
						} else {
							const user = await client.users.fetch(
								reminder.userId,
							);
							await user.send(`�?� Reminder: ${reminder.content}`);
							delivered = true;
						}
					} catch (err) {
						log.error(
							`Failed to send reminder to ${reminder.userId}:`,
							err,
						);
					}

					if (delivered) {
						await db.stats
							.incrementReminderDelivered()
							.catch((err) =>
								log.warn(
									`Could not record reminder delivery: ${err.message}`,
								),
							);
					}

					if (!reminder.repeatingSecs) {
						// delete no matter what to prevent stuck reminders, even if sending fails
						return db.prisma.reminder.delete({
							where: {
								id: reminder.id,
							},
						});
					}
					return db.prisma.reminder.update({
						where: { id: reminder.id },
						data: {
							remindAt: Date.now() + reminder.repeatingSecs,
						},
					});
				}),
			);

			const nextReminder = await client.db.prisma.reminder.findFirst({
				orderBy: { remindAt: "asc" },
			});

			if (nextReminder) {
				const delay = new Date(nextReminder.remindAt).getTime() - Date.now();
				const wait = Number.isFinite(delay)
					? Math.max(1000, Math.min(delay, MAX_TIMEOUT_MS))
					: 60 * 1000;
				this.timer = setTimeout(runTask, wait);
			} else {
				this.timer = setTimeout(runTask, 60 * 1000); // Check again in 1 min if no reminders
			}
		};

		runTask();
		log.info("✅ Reminder task started on startup");
	},
	cleanUp() {
		if (this.timer) clearTimeout(this.timer);
	},
	recheck(CLIENT) {
		this.cleanUp();
		this.execute(CLIENT);
	},
};
