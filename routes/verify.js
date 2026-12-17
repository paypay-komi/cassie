const path = require("path");

module.exports = {
	path: "/verify",
	method: "get",

	handler: (req, res) => {
		// Ask supporting browsers for Client Hints used in hashed fingerprints.
		res.setHeader(
			"Accept-CH",
			"Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Model, Sec-CH-UA-Full-Version-List",
		);
		res.setHeader("Critical-CH", "Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform");
		res.sendFile(path.join(process.cwd(), "views", "verify.html"));
	},
};
