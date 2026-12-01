const path = require("path");

module.exports = {
	path: "/verify",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "verify.html"));
	},
};
