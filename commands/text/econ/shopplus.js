const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "751ef53a-a625-42ad-9a2f-e665f5aa5dbb",
	name: "shopplus",
	aliases: ["shopadmin"],
	description: "Server shop prefix, coin tools, member view, bans, and logs.",
	usage: "shopplus [prefix|give|take|ban|unban|member|log]",
});
