/**
 * Static bunny catalogue for the burrow economy.
 * Prices and rewards are paid in each server's own currency.
 */

const ITEMS = {
	twig_pick: tool("twig_pick", "Twig Pickaxe", "pick", 1, 8, 20, "A stick with ambition."),
	iron_pick: tool("iron_pick", "Iron Pickaxe", "pick", 2, 16, 80, "Bites the deep burrow."),
	carrot_rod: tool("carrot_rod", "Carrot Rod", "rod", 1, 8, 20, "Carrots on a string. Fish believe it."),
	moon_rod: tool("moon_rod", "Moon Rod", "rod", 2, 16, 90, "For the moonlit pond."),
	wood_axe: tool("wood_axe", "Wood Axe", "axe", 1, 8, 20, "Polite to trees. Mostly."),
	steel_axe: tool("steel_axe", "Steel Axe", "axe", 2, 16, 90, "For the ancient grove."),
	pebble: mat("pebble", "Pebble", 3, "A tiny thump of a rock."),
	carrot_ore: mat("carrot_ore", "Carrot Ore", 12, "Orange veins. Smells faintly of soup."),
	sprout: mat("sprout", "Sprout", 4, "A hop of green."),
	ancient_wood: mat("ancient_wood", "Ancient Wood", 14, "Older than the serverstash."),
	clover: mat("clover", "Clover", 6, "Lucky if you don't eat it first."),
	moon_scale: mat("moon_scale", "Moon Scale", 18, "A fish left the moon on it."),
	egg_shard: mat("egg_shard", "Egg Shard", 8, "Something small wants out."),
	meadow_egg: item("meadow_egg", "Meadow Egg", "egg", 40, "Hatches a pet bun."),
	carrot_cake: buffItem("carrot_cake", "Carrot Cake", "sugar", 15, "A sugar rush for 30 minutes."),
	luck_clover: buffItem("luck_clover", "Luck Clover", "luck", 15, "Danger looks away for 30 minutes."),
	repair_kit: item("repair_kit", "Repair Kit", "kit", 10, "Mends a tool in one nuzzle."),
	floppy_ears: item("floppy_ears", "Floppy Ears", "cosmetic", 0, "A look. Not a helmet."),
	// Keepsake only. Not sold, not a tool, no payout. See pouch use.
	komi_carrot: item(
		"komi_carrot",
		"Komi's Carrot",
		"keepsake",
		0,
		"A small carrot with a leaf-note tucked under it.",
	),
};

function item(id, name, type, sell, blurb) {
	return { id, name, type, sell, blurb };
}

function mat(id, name, sell, blurb) {
	return item(id, name, "mat", sell, blurb);
}

function tool(id, name, toolType, tier, durability, sell, blurb) {
	return { id, name, type: "tool", toolType, tier, durability, sell, blurb };
}

function buffItem(id, name, buff, sell, blurb) {
	return { id, name, type: "buff", buff, sell, blurb };
}

const JOBS = [
	{ id: "miner", name: "Miner", activity: "mine", perk: "Deep nose for ore" },
	{ id: "angler", name: "Angler", activity: "fish", perk: "Second nibble" },
	{ id: "scout", name: "Scout", activity: "explore", perk: "Egg-finder" },
	{ id: "ranger", name: "Ranger", activity: "adventure", perk: "Babel sense" },
	{ id: "chopper", name: "Chopper", activity: "chop", perk: "Extra timber" },
	{ id: "rascal", name: "Rascal", activity: "crime", perk: "Lighter fine" },
];

const PERK_LEVEL = 3;

const ZONES = {
	mine: [
		zone("clover_pit", "Clover Pit", 1, 0.08, "pick", 1, 8, 12, [
			{ id: "pebble", qty: 1, weight: 70 },
			{ id: "carrot_ore", qty: 1, weight: 30 },
		]),
		zone("deep_burrow", "Deep Burrow", 5, 0.22, "pick", 2, 16, 28, [
			{ id: "carrot_ore", qty: 2, weight: 80 },
			{ id: "pebble", qty: 1, weight: 20 },
		]),
	],
	fish: [
		zone("lily_pond", "Lily Pond", 1, 0.05, "rod", 1, 8, 12, [
			{ id: "sprout", qty: 1, weight: 60 },
			{ id: "clover", qty: 1, weight: 40 },
		]),
		zone("moon_lake", "Moon Lake", 5, 0.2, "rod", 2, 16, 26, [
			{ id: "moon_scale", qty: 1, weight: 70 },
			{ id: "clover", qty: 1, weight: 30 },
		]),
	],
	explore: [
		zone("clover_field", "Clover Field", 1, 0.04, null, 0, 8, 10, [
			{ id: "clover", qty: 1, weight: 75 },
			{ id: "egg_shard", qty: 1, weight: 25 },
		]),
		zone("mist_woods", "Mist Woods", 4, 0.18, null, 0, 14, 22, [
			{ id: "egg_shard", qty: 1, weight: 50 },
			{ id: "ancient_wood", qty: 1, weight: 50 },
		]),
	],
	adventure: [
		zone("carrot_cavern", "Carrot Cavern", 1, 0.1, null, 0, 10, 14, [
			{ id: "carrot_ore", qty: 1, weight: 50 },
			{ id: "pebble", qty: 1, weight: 50 },
		]),
		zone("babel_stair", "Babel Stair", 6, 0.25, null, 0, 22, 34, [
			{ id: "moon_scale", qty: 1, weight: 40 },
			{ id: "carrot_ore", qty: 1, weight: 60 },
		]),
	],
	chop: [
		zone("thicket", "Thicket", 1, 0.06, "axe", 1, 8, 12, [
			{ id: "sprout", qty: 2, weight: 70 },
			{ id: "ancient_wood", qty: 1, weight: 30 },
		]),
		zone("ancient_grove", "Ancient Grove", 5, 0.2, "axe", 2, 16, 26, [
			{ id: "ancient_wood", qty: 2, weight: 100 },
		]),
	],
	season: [
		zone("snow_thicket", "Frost Thicket", 1, 0.1, null, 0, 12, 16, [
			{ id: "clover", qty: 1, weight: 50 },
			{ id: "pebble", qty: 1, weight: 50 },
		]),
		zone("seed_hollow", "Seed Hollow", 1, 0.1, null, 0, 12, 16, [
			{ id: "sprout", qty: 2, weight: 100 },
		]),
		zone("sunny_pond", "Sunny Pond", 1, 0.1, null, 0, 12, 16, [
			{ id: "moon_scale", qty: 1, weight: 40 },
			{ id: "clover", qty: 1, weight: 60 },
		]),
		zone("pumpkin_patch", "Pumpkin Patch", 1, 0.1, null, 0, 12, 16, [
			{ id: "carrot_ore", qty: 1, weight: 50 },
			{ id: "sprout", qty: 1, weight: 50 },
		]),
	],
};

function zone(id, name, minLevel, danger, toolType, minTier, xp, coins, loot) {
	return { id, name, minLevel, danger, toolType, minTier, xp, coins, loot };
}

const SEASONS = [
	{ id: "frost", name: "Frost Burrow", months: [11, 0, 1], zoneId: "snow_thicket", blurb: "Snow on the ears. Carrots hide." },
	{ id: "sprout", name: "Sprout Fair", months: [2, 3, 4], zoneId: "seed_hollow", blurb: "Everything is nibbling upward." },
	{ id: "sun", name: "Sun Meadow", months: [5, 6, 7], zoneId: "sunny_pond", blurb: "Long hops and warm paws." },
	{ id: "harvest", name: "Harvest Warren", months: [8, 9, 10], zoneId: "pumpkin_patch", blurb: "The patch is heavy. Share it." },
];

const RECIPES = [
	{ id: "iron_pick", output: "iron_pick", qty: 1, inputs: { carrot_ore: 3, sprout: 1 } },
	{ id: "steel_axe", output: "steel_axe", qty: 1, inputs: { ancient_wood: 2, carrot_ore: 2 } },
	{ id: "carrot_cake", output: "carrot_cake", qty: 1, inputs: { sprout: 2, clover: 1 } },
	{ id: "repair_kit", output: "repair_kit", qty: 1, inputs: { pebble: 2, sprout: 1 } },
	{ id: "carrot_rod", output: "carrot_rod", qty: 1, inputs: { sprout: 2, pebble: 1 } },
];

const GLOBAL_SHOP = [
	{ sku: "twig_pick", item: "twig_pick", price: 80 },
	{ sku: "carrot_rod", item: "carrot_rod", price: 80 },
	{ sku: "wood_axe", item: "wood_axe", price: 80 },
	{ sku: "meadow_egg", item: "meadow_egg", price: 220 },
	{ sku: "iron_pick", item: "iron_pick", price: 360 },
	{ sku: "bank_token", grant: "bank", price: 500, name: "Burrow Expansion" },
	{ sku: "stall_token", grant: "stall", price: 400, name: "Stall Expansion" },
];

const FLUFF_SHOP = [
	{ sku: "floppy_ears", item: "floppy_ears", price: 2 },
	{ sku: "moon_rod", item: "moon_rod", price: 3 },
	{ sku: "luck_clover", item: "luck_clover", price: 1 },
	{ sku: "steel_axe", item: "steel_axe", price: 3 },
	{ sku: "meadow_egg", item: "meadow_egg", price: 2 },
];

const BANNERS = [
	{
		id: "meadow",
		name: "Meadow Banner",
		cost: 1,
		pool: [
			{ item: "pebble", weight: 50, rarity: "common" },
			{ item: "sprout", weight: 30, rarity: "common" },
			{ item: "clover", weight: 15, rarity: "rare" },
			{ item: "meadow_egg", weight: 4, rarity: "epic" },
			{ item: "floppy_ears", weight: 1, rarity: "legendary" },
		],
	},
];

const ANIMALS = [
	{ id: "pip", name: "Pip", odds: 2, weight: 6 },
	{ id: "clover", name: "Clover", odds: 3, weight: 4 },
	{ id: "momo", name: "Momo", odds: 4, weight: 3 },
	{ id: "thistle", name: "Thistle", odds: 6, weight: 2 },
];

const PETS = [
	{ id: "pip", name: "Pip" },
	{ id: "clover", name: "Clover" },
	{ id: "momo", name: "Momo" },
];

const DAILY_QUESTS = [
	{ id: "mine", key: "mine", need: 2, label: "Mine twice" },
	{ id: "fish", key: "fish", need: 1, label: "Fish once" },
	{ id: "chop", key: "chop", need: 1, label: "Chop once" },
	{ id: "explore", key: "explore", need: 1, label: "Explore once" },
	{ id: "earn", key: "earn", need: 40, label: "Earn 40" },
	{ id: "gift", key: "gift", need: 1, label: "Gift a friend" },
];

const WEEKLY_QUESTS = [
	{ id: "mine", key: "mine", need: 8, label: "Mine 8 times" },
	{ id: "fish", key: "fish", need: 6, label: "Fish 6 times" },
	{ id: "adventure", key: "adventure", need: 4, label: "Adventure 4 times" },
	{ id: "crime", key: "crime", need: 3, label: "Try a heist 3 times" },
	{ id: "earn", key: "earn", need: 200, label: "Earn 200" },
];

const PERSONALITIES = {
	clover: "Sweet, encouraging, and full of soft thumps.",
	thorn: "Sassy but kind. Tease, never cruel.",
	sage: "Calm and brief, like a bun in a sunbeam.",
	binky: "Excited little zoomies. Still clear.",
};

const STYLES = {
	short: "Answer in 1-3 short sentences.",
	story: "Answer as a tiny SFW story, under 120 words.",
	bullets: "Answer as a few short bullet lines.",
};

const BANK_BASE = 400;
const BANK_PER_LEVEL = 250;
const BANK_TOKEN = 200;
const XP_PER_LEVEL = 100;
const WALLET_CAP = 2_000_000_000;
// Limits on losses taken from a server balance.
const FINE_CAP = 100;
const DEATH_RATE = 0.1;
const DEATH_CAP = 100;
const SHIFT_MS = 30 * 60 * 1000;
const GATHER_MS = 60 * 1000;
const BUFF_MS = 30 * 60 * 1000;
const WEEKLY_CARROTS = 200;
const WEEKLY_FLUFF = 1;
const TICKET_PRICE = 25;
const SCRATCH_COST = 20;
const RACE_MIN = 10;
const RACE_MAX = 500;
const ROOM_PER_HOUR = 150;
const STALL_START = 3;
const STALL_MAX = 12;
const VAULT_BASE = 10;

function seasonAt(now) {
	const month = new Date(now).getUTCMonth();
	return SEASONS.find((s) => s.months.includes(month)) || SEASONS[0];
}

function findItem(query) {
	if (!query) return null;
	const key = String(query).toLowerCase().replace(/\s+/g, "_");
	if (ITEMS[key]) return ITEMS[key];
	return Object.values(ITEMS).find((it) => it.name.toLowerCase() === String(query).toLowerCase()) || null;
}

function findZone(list, query) {
	if (!query) return null;
	const key = String(query).toLowerCase().replace(/\s+/g, "_");
	return list.find((z) => z.id === key || z.name.toLowerCase() === String(query).toLowerCase()) || null;
}

module.exports = {
	ITEMS,
	JOBS,
	PERK_LEVEL,
	ZONES,
	SEASONS,
	RECIPES,
	GLOBAL_SHOP,
	FLUFF_SHOP,
	BANNERS,
	ANIMALS,
	PETS,
	DAILY_QUESTS,
	WEEKLY_QUESTS,
	PERSONALITIES,
	STYLES,
	BANK_BASE,
	BANK_PER_LEVEL,
	BANK_TOKEN,
	XP_PER_LEVEL,
	WALLET_CAP,
	FINE_CAP,
	DEATH_RATE,
	DEATH_CAP,
	SHIFT_MS,
	GATHER_MS,
	BUFF_MS,
	WEEKLY_CARROTS,
	WEEKLY_FLUFF,
	TICKET_PRICE,
	SCRATCH_COST,
	RACE_MIN,
	RACE_MAX,
	ROOM_PER_HOUR,
	STALL_START,
	STALL_MAX,
	VAULT_BASE,
	seasonAt,
	findItem,
	findZone,
};
