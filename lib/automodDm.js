// Sends the optional pre-action DM to the member who triggered automod.
const automod = require("./automod");
const { getLogger } = require("./logger");

const log = getLogger("Automod");

async function sendAutomodDm(member, filter, vars = {}) {
	if (!filter?.dmEnabled || !member?.send || member.user?.bot) return null;
	const content = automod.formatDmMessage(filter, vars);
	if (!content) return null;

	try {
		return await member.send({
			content,
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		log.warn(
			`Automod DM failed for ${member.guild?.id || "guild"}/${member.id}: ${err.message}`,
		);
		return null;
	}
}

module.exports = { sendAutomodDm };
