const path = require("path");

module.exports = {
	path: "/docs/verification",
	method: "get",

	handler: (req, res) => {
		res.sendFile(
			path.join(process.cwd(), "views", "docs-verification.html"),
		);
	},
};
