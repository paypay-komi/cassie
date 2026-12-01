const path = require("path");

module.exports = {
	path: "/timezone",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "timezone.html"));
	},
};
