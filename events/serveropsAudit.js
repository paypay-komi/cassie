const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildAuditLogEntryCreate, async execute(client, entry) { return runtime.onAudit(client, entry); } };
