// Gore detector is started by the shard manager (lib/goreDetectorService.js)
// so it lives with sharder.js, not inside a shard process. This task only
// covers standalone `node bot.js` / start-bot.ps1 launches.
const goreDetector = require("../../lib/goreDetectorService");

module.exports = {
	name: "startGoreDetector",
	description: "Starts the local gore-detector when not using the shard manager",
	shard0Only: true,
	reloadAble: true,

	async execute() {
		if (process.env.MANAGER_START_TIME) return;
		goreDetector.start();
	},
};
