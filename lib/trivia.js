/** Original questions. Nothing is fetched from a trivia service. */
const QUESTIONS = [
	{ q: "Which planet is famous for its rings?", choices: ["Mars", "Saturn", "Venus", "Mercury"], answer: 1 },
	{ q: "How many legs does a typical insect have?", choices: ["Four", "Six", "Eight", "Ten"], answer: 1 },
	{ q: "What do bees collect from flowers besides nectar?", choices: ["Pollen", "Bark", "Sand", "Salt"], answer: 0 },
	{ q: "Which ocean is the largest?", choices: ["Atlantic", "Indian", "Arctic", "Pacific"], answer: 3 },
	{ q: "What is a group of wolves called?", choices: ["A pod", "A pack", "A flock", "A school"], answer: 1 },
	{ q: "Which gas do plants take in for photosynthesis?", choices: ["Oxygen", "Carbon dioxide", "Helium", "Nitrogen only"], answer: 1 },
	{ q: "How many days are in a leap year?", choices: ["365", "366", "364", "360"], answer: 1 },
	{ q: "What is the hardest natural substance?", choices: ["Gold", "Iron", "Diamond", "Quartz"], answer: 2 },
	{ q: "Which animal is a marsupial?", choices: ["Kangaroo", "Penguin", "Otter", "Hedgehog"], answer: 0 },
	{ q: "What does a thermometer measure?", choices: ["Speed", "Temperature", "Weight", "Volume"], answer: 1 },
	{ q: "Which of these is a primary color of light?", choices: ["Red", "Pink", "Brown", "Teal"], answer: 0 },
	{ q: "How many continents are there in the common seven-continent model?", choices: ["Five", "Six", "Seven", "Eight"], answer: 2 },
	{ q: "What is H2O more commonly called?", choices: ["Salt", "Water", "Air", "Sugar"], answer: 1 },
	{ q: "Which bird is often unable to fly?", choices: ["Swallow", "Ostrich", "Robin", "Sparrow"], answer: 1 },
	{ q: "What do you call a baby goat?", choices: ["A kid", "A calf", "A foal", "A cub"], answer: 0 },
	{ q: "Which season comes after winter in the northern hemisphere?", choices: ["Autumn", "Summer", "Spring", "Fall"], answer: 2 },
	{ q: "How many sides does a hexagon have?", choices: ["Five", "Six", "Seven", "Eight"], answer: 1 },
	{ q: "What is the main gas in the air we breathe?", choices: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"], answer: 1 },
	{ q: "Which instrument has black and white keys?", choices: ["Flute", "Drum", "Piano", "Violin"], answer: 2 },
	{ q: "A tadpole grows up into which animal?", choices: ["A frog", "A fish", "A turtle", "A newt only"], answer: 0 },
	{ q: "Which fruit is usually dried to make raisins?", choices: ["Apples", "Grapes", "Bananas", "Plums"], answer: 1 },
	{ q: "What is the closest star to Earth?", choices: ["Polaris", "The Sun", "Sirius", "Vega"], answer: 1 },
	{ q: "How many minutes are in two hours?", choices: ["90", "100", "120", "180"], answer: 2 },
	{ q: "Which of these lives in a hive?", choices: ["Ants only", "Honeybees", "Spiders", "Beetles"], answer: 1 },
	{ q: "What do you call frozen rain that bounces when it hits the ground?", choices: ["Hail", "Fog", "Dew", "Mist"], answer: 0 },
	{ q: "Which organ pumps blood?", choices: ["The lungs", "The heart", "The liver", "The stomach"], answer: 1 },
	{ q: "A shape with three sides is a...", choices: ["Square", "Triangle", "Oval", "Cube"], answer: 1 },
	{ q: "Which of these is a renewable source of energy?", choices: ["Wind", "Coal", "Oil", "Natural gas"], answer: 0 },
	{ q: "What color is chlorophyll, the pigment in most leaves?", choices: ["Green", "Red", "Blue", "White"], answer: 0 },
	{ q: "How many strings does a standard violin have?", choices: ["Three", "Four", "Five", "Six"], answer: 1 },
];

function deal(question, random = Math.random) {
	const choices = question.choices.map((label, index) => ({
		label,
		correct: index === question.answer,
	}));
	for (let i = choices.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[choices[i], choices[j]] = [choices[j], choices[i]];
	}
	return { q: question.q, choices };
}

function draw(random = Math.random) {
	const question = QUESTIONS[Math.floor(random() * QUESTIONS.length)];
	return deal(question, random);
}

module.exports = { QUESTIONS, deal, draw };
