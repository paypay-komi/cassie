const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildEmojiUpdate, async execute(client, emoji) { return runtime.onEmoji(client, "updated", emoji); } };
