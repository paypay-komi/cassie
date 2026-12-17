// In-memory burrow bits the message listener must read before its first await.
const prefixFree = new Map();
const afkIgnore = new Map();
const scriptNames = new Set();

function setPrefixFree(guildId, channelIds) {
	prefixFree.set(guildId, new Set(channelIds || []));
}

function setAfkIgnore(guildId, channelIds) {
	afkIgnore.set(guildId, new Set(channelIds || []));
}

function afkChannelIgnored(guildId, channelId) {
	return Boolean(afkIgnore.get(guildId)?.has(channelId));
}

function rememberScript(name) {
	const key = String(name || "").toLowerCase();
	if (key) scriptNames.add(key);
	return key;
}

function knownScript(name) {
	return scriptNames.has(String(name || "").toLowerCase());
}

// Only rewrite chat that already names a real command, so normal talk stays talk.
function maybePrefix(message) {
	if (!message?.guildId || message.author?.bot) return false;
	const channels = prefixFree.get(message.guildId);
	if (!channels?.has(message.channelId)) return false;
	const content = String(message.content || "");
	if (!content.trim()) return false;
	if (/^\s*c\./i.test(content)) return false;
	const first = content.trim().split(/\s+/)[0].toLowerCase();
	const commands = message.client?.textCommands;
	const aliases = message.client?.textAliases;
	const known = commands?.has(first) || aliases?.has(first) || scriptNames.has(first);
	if (!known) return false;
	message.content = `c.${content.trim()}`;
	return true;
}

module.exports = {
	setPrefixFree,
	setAfkIgnore,
	afkChannelIgnored,
	rememberScript,
	knownScript,
	maybePrefix,
	scriptNames,
};
