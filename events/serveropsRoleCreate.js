const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.RoleCreate, async execute(client, target) { return runtime.onRole(client, "role_create", target); } };
