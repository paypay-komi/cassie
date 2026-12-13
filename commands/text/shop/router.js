module.exports = {
	commandId: "c6b14b72-b109-4fac-8ab0-afb9b8a55934",
	name: "shop",
	description: "Browse and manage this server's item shop.",
	aliases: ["store"],
	// Prefix only. The global slash list is already at Discord's cap.
	slash: false,
	defaultSubcommand: "list",
	category: {
		name: "Economy",
		emoji: "💰",
		description: "Currency, rewards, and voting.",
		order: 50,
	},
};
