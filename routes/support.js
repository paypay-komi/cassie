const path = require("path");

module.exports = {
	path: "/support",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "support.html"));
	},
};