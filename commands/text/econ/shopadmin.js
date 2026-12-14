const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "751ef53a-a625-42ad-9a2f-e665f5aa5dbb",
	name: "shopadmin",
	aliases: ["shoptools"],
	description: "Server shop prefix, coin tools, member view, bans, and logs.",
	usage: "shopadmin [prefix|give|take|ban|unban|member|log]",
});
