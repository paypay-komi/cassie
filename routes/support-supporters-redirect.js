module.exports = {
	path: "/support/supporters",
	method: "get",

	handler: (req, res) => {
		// Common wrong guess: Support → Supporters nested under /support
		res.redirect(301, "/supporters");
	},
};
