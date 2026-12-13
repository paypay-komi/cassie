module.exports = {
	commandId: "c6b14b72-b109-4fac-8ab0-afb9b8a55934",
	name: "shop",
	description: "Buy, sell, and manage this server's item shop.",
	usage: "shop [list|buy|sell|inventory|use|add|remove]",
	aliases: ["store"],
	slash: false,
	defaultSubcommand: "list",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},
};
