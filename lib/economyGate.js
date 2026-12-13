const { say, ERR } = require("./v2Panel");

async function requireEconomy(message) {
	const config = await message.client.db.economy.getConfig(message.guildId);
	if (!config.enabled) {
		await message.reply(say("The economy is turned off in this server.", ERR));
		return null;
	}
	return config;
}

function coin(config, amount) {
	const label = Math.abs(amount) === 1 ? config.currencyName : config.currencyNamePlural;
	return `${config.currencySymbol} ${amount.toLocaleString()} ${label}`;
}

module.exports = { requireEconomy, coin };
