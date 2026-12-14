const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.ThreadCreate, async execute(client, target) { return runtime.onThread(client, "thread_create", target); } };
