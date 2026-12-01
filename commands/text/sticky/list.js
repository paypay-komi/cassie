const db = require("../../../db");
const { buildMessage, buildMessageBlocks } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "d20397aa-0a86-41b8-9dc0-27976b910282",
	name: "list",
	description: "List the sticky messages in this server",
	aliases: ["show"],
	parent: "sticky",

	async execute(message) {
		const guild = message.guild;
		const rows = await db.prisma.stickyMessage.findMany({
			where: { guildId: guild.id },
		});
		const blocks = ["**Sticky messages**"];
		if (!rows.length) {
			blocks.push("No sticky messages configured. Use `sticky set #channel <text>`.");
		} else {
			for (const row of rows) {
				const channel = guild.channels.cache.get(row.channelId);
				const status = row.enabled ? "enabled" : "disabled";
				const preview = (row.content || "(no text)").slice(0, 60);
				blocks.push(
					`**#${channel ? channel.name : row.channelId}** — ${status}, reposts ${row.debounceSeconds}s after chat stops\n${preview}`,
				);
			}
		}
		return message.reply(buildMessageBlocks(blocks, 0x5865f2));
	},
};
