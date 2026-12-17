const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildStickerCreate, async execute(client, sticker) { return runtime.onSticker(client, "created", sticker); } };
