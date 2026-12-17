const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildEmojiCreate, async execute(client, emoji) { return runtime.onEmoji(client, "created", emoji); } };
