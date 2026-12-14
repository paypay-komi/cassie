const path = require("path");

module.exports = {
	path: "/features",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "features.html"));
	},
};
