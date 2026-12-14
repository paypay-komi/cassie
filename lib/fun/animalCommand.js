const { FILE_PERMS, imageReply } = require("./present");
const { loadAnimal } = require("./animals");

function animalCommand(spec) {
	return {
		commandId: spec.commandId,
		name: spec.name,
		aliases: spec.aliases || [],
		description: spec.description,
		parent: "animal",
		slash: false,
		requiredBotPermissions: FILE_PERMS,
		async execute(message) {
			const result = await loadAnimal(spec.species);
			const title = result.source === "photo" ? spec.name : `paw-drawn ${spec.name}`;
			return message.reply(
				imageReply({
					title,
					description: result.fact,
					file: result.buffer,
					filename: `${spec.name}.png`,
				}),
			);
		},
	};
}

module.exports = { animalCommand };
