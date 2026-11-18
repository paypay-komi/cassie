const fs = require("fs");
const path = require("path");

const DATA_PATH = path.join(__dirname, "..", "..", "..", "data", "emoji-data.json");
let cached = null;

module.exports = {
	path: "/api/data/emoji-data",
	method: "get",

	handler: async (req, res) => {
		try {
			if (!cached) {
				cached = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
			}
			res.set("Cache-Control", "public, max-age=86400");
			return res.json({ ok: true, ...cached });
		} catch (err) {
			console.error(err);
			return res.status(500).json({ ok: false, error: "internal_error" });
		}
	},
};
