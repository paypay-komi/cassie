const { isBlocked } = require("../actionBlocks");
const { planAction, fetchActionGif } = require("./actions");
const { present } = require("./present");
const counts = require("./counts");
const browse = require("./browse");
const shelf = require("./shelf");
const crush = require("./crush");
const characters = require("./characters");
const images = require("./images");
const buttons = require("./buttons");
const { withCarrot } = require("./carrot");

function prismaOf(message) {
	return message.client?.db?.prisma || null;
}

async function runBop(message, args, options = {}) {
	const target = message.mentions?.users?.first?.() || null;
	const prisma = prismaOf(message);
	let blocked = false;
	if (target && prisma?.actionBlock) {
		try {
			blocked = await isBlocked(prisma, message.author.id, target.id);
		} catch {
			blocked = false;
		}
	}
	const plan = planAction({
		name: args[0],
		authorLabel: `${message.author}`,
		targetLabel: target ? `${target}` : "",
		now: options.now || new Date(),
		blocked,
	});
	if (plan.kind === "counts") {
		if (!message.guild) return message.reply(present(counts.guildTallyText()));
		const subject = target || message.author;
		const rows = await counts.loadTally(prisma, message.guildId, subject.id).catch(() => null);
		if (!rows) return message.reply(present(counts.tallyAsleepText()));
		return message.reply(present(counts.renderTally(rows, `${subject}`), { pingUsers: true }));
	}
	if (!plan.ok || plan.kind === "help") return message.reply(present(plan.text));
	const imageUrl = plan.gif ? await fetchActionGif(plan.gif, options.fetchImpl) : null;
	await message.channel.send(present(withCarrot(plan.text, options.random), { imageUrl, pingUsers: true }));
	if (plan.count && message.guildId && prisma) {
		await counts.noteAction(prisma, {
			guildId: message.guildId,
			actorId: message.author?.id,
			targetId: target?.id,
			action: plan.count,
		}).catch(() => {});
	}
}

async function runBrowse(message, args, options = {}) {
	const result = await browse.runBrowseQuery(args, options.fetchImpl);
	const text = result.ok === false ? result.text : withCarrot(result.text, options.random);
	return message.reply(present(text, { imageUrl: result.imageUrl }));
}

function shelfAsleep() {
	return present("The personal shelf isn't awake right now. Try again in a minute. 🐰");
}

async function runList(message, args) {
	const prisma = prismaOf(message);
	if (!prisma?.rpanimeMediaEntry) return message.reply(shelfAsleep());
	const userId = message.author.id;
	const sub = String(args[0] || "show").toLowerCase();
	const entries = await prisma.rpanimeMediaEntry.findMany({ where: { userId } });

	if (!args[0] || sub === "show" || sub === "help" || sub === "anime" || sub === "manga") {
		if (sub === "help") return message.reply(present(shelf.shelfHelp()));
		const kind = sub === "anime" || sub === "manga" ? shelf.parseKind(sub) : null;
		const view = shelf.renderShelf(entries, { kind });
		const row = buttons.hopButtons(
			(page) => buttons.listId(userId, page),
			view.page,
			view.hasPrev,
			view.hasNext,
		);
		return message.reply(present(view.text, { buttons: row }));
	}

	if (sub === "add") {
		const result = shelf.addToShelf(entries, { kind: args[1], title: args.slice(2).join(" ") });
		if (!result.ok) return message.reply(present(result.text));
		await prisma.rpanimeMediaEntry.create({
			data: {
				userId,
				kind: result.entry.kind,
				title: result.entry.title,
				titleKey: result.entry.titleKey,
				status: result.entry.status,
			},
		});
		return message.reply(present(result.text));
	}

	if (sub === "remove" || sub === "rm") {
		const result = shelf.removeFromShelf(entries, shelf.splitKindAndTitle(args.slice(1)));
		if (!result.ok) return message.reply(present(result.text));
		await prisma.rpanimeMediaEntry.delete({ where: { id: result.entry.id } });
		return message.reply(present(result.text));
	}

	if (sub === "status") {
		const result = shelf.setStatus(entries, { status: args[1], ...shelf.splitKindAndTitle(args.slice(2)) });
		if (!result.ok) return message.reply(present(result.text));
		await prisma.rpanimeMediaEntry.update({
			where: { id: result.entry.id },
			data: { status: result.entry.status },
		});
		return message.reply(present(result.text));
	}

	if (sub === "score") {
		const result = shelf.setScore(entries, { score: args[1], ...shelf.splitKindAndTitle(args.slice(2)) });
		if (!result.ok) return message.reply(present(result.text));
		await prisma.rpanimeMediaEntry.update({
			where: { id: result.entry.id },
			data: { score: result.entry.score },
		});
		return message.reply(present(result.text));
	}

	return message.reply(present(shelf.shelfHelp()));
}

async function runCrush(message, args, kind, options = {}) {
	const sub = String(args[0] || "help").toLowerCase();
	const fetchImpl = options.fetchImpl;
	const now = options.now || new Date();
	if (sub === "help") return message.reply(present(crush.crushHelp(kind)));

	if (sub === "search") {
		const found = await characters.searchCharacters(args.slice(1).join(" "), fetchImpl);
		if (!found.ok) return message.reply(present(found.text));
		const heading = kind === "husbando" ? "Husbando search" : "Waifu search";
		return message.reply(present(
			characters.renderCharacterList(kind, found.characters, { heading }),
			{ imageUrl: found.characters[0].imageUrl },
		));
	}

	if (sub === "random") {
		const found = await characters.randomCharacter(fetchImpl);
		if (!found.ok) return message.reply(present(found.text));
		const label = kind === "husbando" ? "A random husbando hop" : "A random waifu hop";
		return message.reply(present(characters.renderOne(kind, found.character, label), {
			imageUrl: found.character.imageUrl,
		}));
	}

	if (sub === "top" || sub === "browse") {
		const found = await characters.topCharacters(0, fetchImpl);
		if (!found.ok) return message.reply(present(found.text));
		const heading = kind === "husbando" ? "Husbando browser" : "Waifu browser";
		const row = buttons.hopButtons((page) => buttons.topId(kind, page), 0, false, found.hasNext);
		return message.reply(present(
			characters.renderCharacterList(kind, found.characters, { heading }),
			{ imageUrl: found.characters[0].imageUrl, buttons: row },
		));
	}

	if (sub !== "vote" && sub !== "rank" && sub !== "mine") {
		return message.reply(present(crush.crushHelp(kind)));
	}
	if (!message.guild) return message.reply(present(crush.guildBoardText()));
	const prisma = prismaOf(message);
	if (!prisma?.rpanimeCrushVote) return message.reply(present(crush.boardAsleepText()));
	const month = crush.monthKey(now);

	if (sub === "vote") {
		const name = args.slice(1).join(" ");
		let imageUrl = "";
		try {
			const looked = await characters.searchCharacters(name, fetchImpl);
			if (looked.ok && looked.characters[0]?.imageUrl) imageUrl = looked.characters[0].imageUrl;
		} catch {
			imageUrl = "";
		}
		const plan = crush.planVote({
			guildId: message.guildId,
			userId: message.author.id,
			kind,
			name,
			now,
			imageUrl,
		});
		if (!plan.ok) return message.reply(present(plan.text));
		await crush.saveVote(prisma, plan.row);
		return message.reply(present(
			`Pinned **${plan.row.name}** as your ${kind} for ${plan.row.monthKey}. 🥕`,
			{ imageUrl: plan.row.imageUrl },
		));
	}

	if (sub === "mine") {
		const vote = await prisma.rpanimeCrushVote.findUnique({
			where: {
				guildId_userId_monthKey_kind: {
					guildId: message.guildId,
					userId: message.author.id,
					monthKey: month,
					kind,
				},
			},
		});
		return message.reply(present(crush.renderMine(vote, kind), { imageUrl: vote?.imageUrl }));
	}

	const votes = await prisma.rpanimeCrushVote.findMany({
		where: { guildId: message.guildId, kind, monthKey: month },
	});
	const board = crush.rankBoard(votes, { guildId: message.guildId, kind, month, page: 0 });
	const row = buttons.hopButtons((page) => buttons.rankId(kind, page), board.page, board.hasPrev, board.hasNext);
	return message.reply(present(crush.renderRank(board, { kind, month }), { buttons: row }));
}

async function runImage(message, args, options = {}) {
	const result = await images.resolveImage(args.join(" "), options.fetchImpl);
	const text = result.ok === false ? result.text : withCarrot(result.text, options.random);
	return message.reply(present(text, { imageUrl: result.imageUrl }));
}

module.exports = { runBop, runBrowse, runList, runCrush, runImage };
