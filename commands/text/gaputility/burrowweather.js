const { defineCommand } = require("../../../lib/utility/defineCommand");
const { runWeather } = require("../../../lib/utility/runText");

module.exports = defineCommand({
	commandId: "175d866f-fc0a-4812-8052-6acf72094ef5",
	name: "burrowweather",
	aliases: ["hopcast"],
	description: "Weather for a city, in C or F.",
	dm: true,
	run: runWeather,
});
