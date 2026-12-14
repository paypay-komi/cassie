const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
// discord.js names this GuildRoleCreate. Events.RoleCreate is undefined, so the loader skipped the file.
module.exports = { name: Events.GuildRoleCreate, async execute(client, target) { return runtime.onRole(client, "role_create", target); } };
