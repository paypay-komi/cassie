const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const tickets = require("../../../lib/tickets");

const getForm = tickets.getOptionForm;

module.exports = {
	commandId: "63cdf859-0a0b-43aa-b413-749f4710364d",
	name: "form",
	parent: "tickets",
	description: "Add, remove, or list ticket form questions",
	usage: "tickets form <add|remove|list> [question] [required:true|false]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const action = (args[0] || "").toLowerCase();
		const panel = await tickets.getPanel(prisma, guild.id);

		if (!panel) {
			return message.reply(buildMessage("No ticket panel found. Run `tickets setup` first.", 0xe05252));
		}

		const option = panel.options[0];
		if (!option) {
			return message.reply(buildMessage("No ticket options found. Run `tickets option add` first.", 0xe05252));
		}

		if (action === "list") {
			const form = await getForm(prisma, option);
			if (!form?.fields?.length) {
				return message.reply(
					buildMessage("No form questions yet. Add one with `tickets form add <question>`.", 0xe05252),
				);
			}

			const lines = form.fields.map(
				(field, index) =>
					`${index + 1}. ${field.label}${field.required ? " *(required)*" : ""}`,
			);
			return message.reply(
				buildMessage(
					`## Ticket Form\nApplying to **${option.label}**\n\n${lines.join("\n")}`,
					0x5865f2,
				),
			);
		}

		if (action === "remove") {
			const index = Number.parseInt(args[1], 10) - 1;
			const form = await getForm(prisma, option);
			if (!form?.fields?.length) {
				return message.reply(buildMessage("There are no form questions to remove.", 0xe05252));
			}
			if (!Number.isInteger(index) || index < 0 || index >= form.fields.length) {
				return message.reply(buildMessage("Provide a valid question number.", 0xe05252));
			}

			await prisma.ticketFormField.delete({ where: { id: form.fields[index].id } });
			return message.reply(buildMessage(`Removed question ${index + 1}.`, 0x57f287));
		}

		if (action === "add") {
			let question = args.slice(1).join(" ").trim();
			let required = true;

			const requiredMatch = question.match(/\s+required:(true|false)\s*$/i);
			if (requiredMatch) {
				required = requiredMatch[1].toLowerCase() === "true";
				question = question.slice(0, requiredMatch.index).trim();
			} else if (/\s+--optional\s*$/i.test(question)) {
				required = false;
				question = question.replace(/\s+--optional\s*$/i, "").trim();
			}

			if (!question) {
				return message.reply(
					buildMessage("Provide a question: `tickets form add <question> [required:true|false]`", 0xe05252),
				);
			}
			const result = await tickets.addFormQuestion(prisma, guild.id, option, { question, required });
			if (result.error) {
				return message.reply(buildMessage(result.error, 0xe05252));
			}

			return message.reply(
				buildMessage(
					`Question added to **${option.label}**: **${question}**${required ? " *(required)*" : ""}`,
					0x57f287,
				),
			);
		}

		return message.reply(
			buildMessage("Usage: `tickets form <add|remove|list> [question]`", 0xe05252),
		);
	},
};
