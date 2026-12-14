// Level-up tags Arcane-style: {previous} {next} {needed} and {earned: ...}.

function renderTags(template, vars) {
	const source = String(template || "");
	const earned = Boolean(vars.earned);
	let out = source.replace(/\{earned:([^{}]*)\}/g, (_, inner) => {
		if (!earned) return "";
		return inner.replaceAll("{role}", vars.role || "a role");
	});
	const map = {
		user: vars.user ?? "",
		level: vars.level ?? "",
		previous: vars.previous ?? "",
		next: vars.next ?? "",
		needed: vars.needed ?? "",
		role: vars.role ?? "",
	};
	for (const [key, value] of Object.entries(map)) {
		out = out.replaceAll(`{${key}}`, String(value));
	}
	return out;
}

function usesLevelmodTags(template) {
	return /\{(previous|next|needed|earned:)/.test(String(template || ""));
}

function wantsCustomAnnounce(settings, template) {
	if (!settings) return false;
	if (settings.levelUpEmbed || settings.levelUpImage) return true;
	return usesLevelmodTags(template);
}

module.exports = { renderTags, usesLevelmodTags, wantsCustomAnnounce };
