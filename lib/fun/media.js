const { fetchImageBuffer } = require("../remoteImage");

async function resolveImage(message) {
	const attachment = message.attachments?.first?.();
	if (attachment?.url) return fetchImageBuffer(attachment.url);
	if (message.reference?.messageId && typeof message.fetchReference === "function") {
		try {
			const replied = await message.fetchReference();
			const fromReply = replied.attachments?.first?.();
			if (fromReply?.url) return fetchImageBuffer(fromReply.url);
		} catch {
			// The replied message may be gone. Fall through to avatar or URL.
		}
	}
	const mentioned = message.mentions?.users?.first?.();
	if (mentioned?.displayAvatarURL) {
		return fetchImageBuffer(mentioned.displayAvatarURL({ extension: "png", size: 256 }));
	}
	const match = String(message.content || "").match(/https?:\/\/\S+/);
	if (match) return fetchImageBuffer(match[0].replace(/[>,)]+$/, ""));
	return null;
}

async function avatarBuffer(user) {
	return fetchImageBuffer(user.displayAvatarURL({ extension: "png", size: 256 }));
}

module.exports = { resolveImage, avatarBuffer };
