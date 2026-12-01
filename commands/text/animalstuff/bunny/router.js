module.exports = {
	commandId: "82f5e235-d8fc-4804-8b9c-b3309ffd7356",
	name: "bunny",
	aliases: [
		"bunnies",
		"rabbit",
		"rabbits",
		"bun",
		"buns",
		"hare",
		"hares",
		"bunnys",
	],
	description: "View adorable bunny images and GIFs.",

	parent: "animal",
	defaultSubcommand: "image",

	usage: "{prefix}animal bunny",

	examples: ["{prefix}animal bunny", "{prefix}animal rabbit"],
};
