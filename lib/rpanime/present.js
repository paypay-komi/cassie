const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	MessageFlags,
	TextDisplayBuilder,
} = require("discord.js");
const { DEFAULT_ACCENT } = require("../rankCard");
const { safeImageUrl } = require("./text");

/**
 * Bunny pink from the rank card, used when a member has not picked a color.
 * These replies are components, same as Cassie's other new commands.
 */
function present(text, { imageUrl = null, buttons = [], pingUsers = false } = {}) {
	const container = new ContainerBuilder().setAccentColor(DEFAULT_ACCENT);
	const safe = imageUrl ? safeImageUrl(imageUrl) : null;
	if (safe) {
		container.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(safe)),
		);
	}
	container.addTextDisplayComponents(
		new TextDisplayBuilder().setContent(String(text || "The burrow got quiet. Try that again. 🐰").slice(0, 3900)),
	);
	const components = [container];
	if (buttons.length) {
		components.push(new ActionRowBuilder().addComponents(
			buttons.slice(0, 5).map((button) => {
				if (!String(button.id).startsWith("rpanime:")) {
					throw new Error("button id must start with rpanime:");
				}
				return new ButtonBuilder()
					.setCustomId(button.id)
					.setLabel(String(button.label).slice(0, 80))
					.setStyle(button.style === "primary" ? ButtonStyle.Primary : ButtonStyle.Secondary);
			}),
		));
	}
	return {
		components,
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: { parse: pingUsers ? ["users"] : [] },
	};
}

module.exports = { present, ACCENT: DEFAULT_ACCENT };
