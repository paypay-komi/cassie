const {
	ContainerBuilder,
	TextDisplayBuilder,
	SeparatorBuilder,
	SectionBuilder,
	ThumbnailBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	SeparatorSpacingSize,
	MessageFlags,
} = require("discord.js");
const { BOOST_COLORS } = require("./constants");
const { renderPlaceholders } = require("./placeholders");

function parseColor(value, fallback) {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	const text = String(value || "").trim();
	if (!/^#?[0-9a-f]{6}$/i.test(text)) return fallback;
	return Number.parseInt(text.replace("#", ""), 16);
}

function safeUrl(value) {
	const text = String(value || "").trim();
	if (!text) return null;
	try {
		const url = new URL(text);
		if (url.protocol !== "https:" && url.protocol !== "http:") return null;
		return url.toString();
	} catch {
		return null;
	}
}

function textDisplay(content) {
	return new TextDisplayBuilder().setContent(content);
}

function fitRewardLines(lines, maxLength) {
	const output = [];
	let used = 0;
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		const extra = used ? 1 : 0;
		if (used + extra + line.length > maxLength) {
			const remaining = lines.length - index;
			const suffix = `...and ${remaining} more`;
			const available = maxLength - used - extra;
			if (available > suffix.length + 4) {
				output.push(suffix);
			} else if (used + extra + 3 <= maxLength) {
				output.push("...");
			}
			break;
		}
		output.push(line);
		used += extra + line.length;
	}
	return output;
}

function renderBoostMessage(template, context = {}) {
	const title = renderPlaceholders(template?.title, context).trim();
	const body = renderPlaceholders(template?.body, context).trim();
	const footer = renderPlaceholders(template?.footer, context).trim();
	const thumbnailUrl = safeUrl(
		renderPlaceholders(template?.thumbnailUrl, context),
	);
	const imageUrl = safeUrl(renderPlaceholders(template?.imageUrl, context));
	const rawRewardLines = Array.isArray(context.rewardLines)
		? context.rewardLines.filter(Boolean)
		: [];
	const rewardBudget = Math.max(
		200,
		3600 - title.length - body.length - footer.length - 16,
	);
	const rewardLines = fitRewardLines(rawRewardLines, rewardBudget);
	const color = parseColor(
		renderPlaceholders(template?.color, context),
		BOOST_COLORS[template?.eventType] ?? BOOST_COLORS.start,
	);

	const container = new ContainerBuilder().setAccentColor(color);
	let hasContent = false;

	if (title) {
		container.addTextDisplayComponents(textDisplay(`## ${title}`));
		hasContent = true;
	}

	if (body) {
		if (thumbnailUrl) {
			const section = new SectionBuilder()
				.addTextDisplayComponents(textDisplay(body))
				.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnailUrl));
			container.addSectionComponents(section);
		} else {
			container.addTextDisplayComponents(textDisplay(body));
		}
		hasContent = true;
	}

	if (rewardLines.length) {
		if (hasContent) {
			container.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			);
		}
		container.addTextDisplayComponents(textDisplay(rewardLines.join("\n")));
		hasContent = true;
	}

	if (footer) {
		if (hasContent && template?.showSeparator !== false) {
			container.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			);
		}
		container.addTextDisplayComponents(textDisplay(`-# ${footer}`));
		hasContent = true;
	}

	if (imageUrl) {
		container.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(
				new MediaGalleryItemBuilder().setURL(imageUrl),
			),
		);
		hasContent = true;
	}

	if (!hasContent) {
		container.addTextDisplayComponents(textDisplay("Boost update"));
	}

	const userId = context.userId;
	const mentionUser = template?.mentionMode === "user" && userId;

	return {
		components: [container],
		flags: MessageFlags.IsComponentsV2,
		allowedMentions: {
			parse: [],
			users: mentionUser ? [userId] : [],
		},
	};
}

function renderTemplatePreview(template, context = {}) {
	const rewardLines = Array.isArray(context.rewardLines)
		? context.rewardLines.filter(Boolean)
		: [];
	return {
		eventType: template?.eventType || "start",
		enabled: template?.enabled !== false,
		title: renderPlaceholders(template?.title, context),
		body: renderPlaceholders(template?.body, context),
		footer: renderPlaceholders(template?.footer, context),
		color: template?.color || "",
		thumbnailUrl: safeUrl(
			renderPlaceholders(template?.thumbnailUrl, context),
		),
		imageUrl: safeUrl(renderPlaceholders(template?.imageUrl, context)),
		mentionMode: template?.mentionMode || "none",
		showSeparator: template?.showSeparator !== false,
		rewardLines,
		userMention: context.userMention || "",
		server: context.server || "",
	};
}

module.exports = {
	parseColor,
	safeUrl,
	renderBoostMessage,
	renderTemplatePreview,
};
