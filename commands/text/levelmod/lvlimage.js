module.exports = {
	commandId: "d9638c42-0eaa-46a3-9a2b-7fb640f94b69",
	name: "lvlimage",
	parent: "levelmod",
	description: "Attach a hop card when someone levels up.",
	usage: "levelmod lvlimage <on|off>",
	dmUse: false,
	async execute(message, args) {
		return require("../../../lib/levelmod/dispatch").run("lvlimage", message, args);
	},
};
