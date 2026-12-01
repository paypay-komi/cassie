// Sends the optional public "trigger notice" in the channel where an automod
// filter fired. Configured per filter in the dashboard.
const automod = require("./automod");
const { getLogger } = require("./logger");

const log = getLogger("Automod");
const MAX_DELETE_SECONDS = 86400;

async function sendAutomodNotice(message, filter, type, options = {}) {
	if (!filter?.notifyEnabled) return null;
	if (filter.notifyOnlyOnDelete && !options.deleted) return null;

	const channel = message.channel;
	if (!channel?.isTextBased?.()) return null;

	const body = automod.formatNotifyMessage(filter, {
		user: message.author?.id,
		channel: message.channelId,
		reason: type,
	});
	if (!body) return null;

	const { prefix, allowedMentions } = automod.notifyMentions(
		filter,
		message.author?.id,
	);
	const content = (prefix ? `${prefix} ${body}` : body).slice(0, 2000);

	try {
		const sent = await channel.send({ content, allowedMentions });
		const delay = Math.min(
			MAX_DELETE_SECONDS,
			Math.max(0, Number(filter.notifyDeleteAfter) || 0),
		);
		if (delay > 0) {
			const timer = setTimeout(() => {
				sent.delete().catch(() => {});
			}, delay * 1000);
			timer.unref?.();
		}
		return sent;
	} catch (err) {
		log.warn(`Automod notice failed: ${err.message}`);
		return null;
	}
}

module.exports = { sendAutomodNotice };
