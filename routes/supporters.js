const path = require("path");

module.exports = {
	path: "/supporters",
	method: "get",

	handler: (req, res) => {
		res.sendFile(path.join(process.cwd(), "views", "supporters.html"));
	},
};
