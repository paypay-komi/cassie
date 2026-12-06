const path = require("path");

module.exports = {
	path: "/donate",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "donate.html"));
	},
};
