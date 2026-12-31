/**
 * Burrow-economy commands that move or show server currency.
 * They need a server and follow its economy settings (enabled, channel lock).
 * Kept dependency-free so the command handler can import it cheaply.
 */
const MONEY_COMMANDS = new Set([
	"adventure",
	"animalrace",
	"auction",
	"bank",
	"chop",
	"claimcode",
	"crime",
	"death",
	"econranks",
	"econseason",
	"explore",
	"fish",
	"gift",
	"globaleco",
	"globalshop",
	"jobs",
	"lottery",
	"mine",
	"pouch",
	"privateroom",
	"quests",
	"repair",
	"scratchcard",
	"stall",
	"weekly",
]);

module.exports = { MONEY_COMMANDS };
