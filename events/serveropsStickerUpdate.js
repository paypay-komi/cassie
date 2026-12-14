const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildStickerUpdate, async execute(client, sticker) { return runtime.onSticker(client, "updated", sticker); } };
