const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.InteractionCreate, description: "Burrow buttons and Cassie slash-command logs", async execute(client, interaction) { return runtime.onInteraction(client, interaction); } };
