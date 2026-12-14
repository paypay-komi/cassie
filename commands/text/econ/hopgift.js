const { buildCommand } = require("../../../lib/econ/runner");

module.exports = buildCommand({
	commandId: "5a8368d8-fb2a-4801-8436-de8e716fa99e",
	name: "hopgift",
	aliases: ["carrotgift"],
	description: "Gift global carrots or a pouch item to another bun.",
	usage: "hopgift <amount|item> [amount] @user",
});
