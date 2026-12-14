const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildStickerDelete, async execute(client, sticker) { return runtime.onSticker(client, "deleted", sticker); } };
