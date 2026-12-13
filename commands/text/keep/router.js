module.exports = {
	commandId: "a1c0e4d2-6b7f-4c31-9e10-2f8a6d5c4b31",
	name: "keep",
	aliases: ["keepsake", "saved"],
	description: "Save a message for yourself, then look it up later.",
	usage: "keep (reply) [note] | keep list | keep forget <number>",
	slash: false,
	defaultSubcommand: "save",
	category: {
		name: "Utility",
		emoji: "🔧",
		description: "Practical tools and utilities.",
		order: 30,
	},
};
