module.exports = {
	commandId: "75aa1080-09fc-43de-8623-491225185f03",
	name: "lvlembed",
	parent: "levelmod",
	description: "Send level-up announcements as an embed.",
	usage: "levelmod lvlembed <on|off> [hex]",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("lvlembed", message, args);
	},
};
