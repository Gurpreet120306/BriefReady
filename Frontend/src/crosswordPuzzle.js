const clueSets = [
    [
        ["ORBIT", "The path a moon takes around its planet"], ["COMET", "Icy visitor that can grow a tail near the Sun"],
        ["VENUS", "Planet named for a Roman goddess of love"], ["CRATER", "Bowl-shaped mark left by an impact"],
        ["EARTH", "The only planet known to support life"], ["MARS", "Planet nicknamed the Red Planet"],
        ["SATURN", "Planet famous for its broad, bright rings"], ["METEOR", "Streak of light from a space rock entering the atmosphere"],
        ["ROVER", "Wheeled vehicle that explores another world"], ["NEBULA", "Cloud of gas and dust in space"],
        ["SOLAR", "Relating to the Sun"], ["ECLIPSE", "Event in which one celestial body blocks light from another"],
        ["SPACE", "The vast expanse beyond Earth's atmosphere"], ["TITAN", "Largest moon of Saturn"],
        ["NOVA", "A sudden brightening of a star"], ["PLUTO", "Dwarf planet visited by New Horizons"],
    ],
    [
        ["LEMON", "Yellow citrus fruit used to make a tart drink"], ["GARLIC", "A bulb separated into cloves"],
        ["BASIL", "Herb traditionally used in pesto"], ["OLIVE", "Small fruit pressed for cooking oil"],
        ["SUGAR", "Granulated sweetener in many cakes"], ["PASTA", "Food that includes penne and spaghetti"],
        ["GINGER", "Spicy root that flavors many cookies"], ["PEPPER", "Spice ground from dried peppercorns"],
        ["TOMATO", "Fruit that forms the base of many pizza sauces"], ["ONION", "Vegetable with layers that can make you cry"],
        ["THYME", "A woody herb whose name sounds like a clock reading"], ["HONEY", "Sweet food made by bees"],
        ["BUTTER", "Spread made by churning cream"], ["FLOUR", "Powder made by grinding grain"],
        ["GRATER", "Kitchen tool that turns a block of cheese into shreds"], ["RISOTTO", "Creamy Italian rice dish"],
    ],
    [
        ["OTTER", "Playful mammal that may float on its back"], ["EAGLE", "Bird of prey used as a symbol of the United States"],
        ["ZEBRA", "African animal with a black-and-white striped coat"], ["TIGER", "Striped big cat native to Asia"],
        ["WHALE", "Ocean mammal that breathes through a blowhole"], ["CORAL", "Tiny animal that helps build tropical reefs"],
        ["RAVEN", "Large black bird in a poem by Edgar Allan Poe"], ["PANDA", "Bear that spends much of the day eating bamboo"],
        ["KOALA", "Australian marsupial that eats eucalyptus leaves"], ["GECKO", "Lizard known for climbing walls"],
        ["HERON", "Long-legged bird often seen wading in shallow water"], ["BISON", "Shaggy grazer of the North American plains"],
        ["SALMON", "Fish famous for swimming upstream to spawn"], ["IGUANA", "Large lizard often seen basking in tropical climates"],
        ["MOTH", "Often nocturnal insect related to a butterfly"], ["LLAMA", "Domesticated Andean animal related to the alpaca"],
    ],
    [
        ["RIVER", "Natural waterway that flows toward a lake or sea"], ["DELTA", "Landform made by sediment at a river's mouth"],
        ["CANYON", "Deep valley with steep sides"], ["GLACIER", "Large body of ice that moves slowly over land"],
        ["ISLAND", "Land surrounded by water on all sides"], ["OASIS", "Fertile spot in a desert with a water source"],
        ["TUNDRA", "Cold, largely treeless biome"], ["DUNE", "Hill of sand shaped by the wind"],
        ["BASIN", "Low-lying area that collects or drains water"], ["COAST", "Land along the edge of the sea"],
        ["ATOLL", "Ring-shaped reef enclosing a lagoon"], ["STRAIT", "Narrow channel connecting two larger bodies of water"],
        ["REEF", "Ridge of rock or coral below the surface of the sea"], ["MARSH", "Wetland dominated by grasses or reeds"],
        ["RIDGE", "Long, narrow crest of elevated ground"], ["SUMMIT", "Highest point of a mountain"],
    ],
];

export function localPuzzleDate(date = new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map((part) => String(part).padStart(2, "0")).join("-");
}

const directions = { Across: [0, 1], Down: [1, 0] };
const cellKey = (row, col) => `${row},${col}`;

function buildGrid(words, random) {
    const grid = new Map();
    const entries = [];
    let bottom = 0;
    let right = 0;

    function place(word, clue, row, col, direction) {
        const [dy, dx] = directions[direction];
        const keys = [...word].map((letter, index) => {
            const y = row + index * dy;
            const x = col + index * dx;
            const key = cellKey(y, x);
            const cell = grid.get(key) ?? { key, row: y, col: x, letter, directions: [] };
            cell.directions.push(direction);
            grid.set(key, cell);
            bottom = Math.max(bottom, y);
            right = Math.max(right, x);
            return key;
        });
        entries.push({ clue, direction, keys });
    }

    function fit(word, row, col, direction) {
        const [dy, dx] = directions[direction];
        if (row < 0 || col < 0 || row + dy * (word.length - 1) >= 11 || col + dx * (word.length - 1) >= 11) return false;
        if (grid.has(cellKey(row - dy, col - dx)) || grid.has(cellKey(row + dy * word.length, col + dx * word.length))) return false;
        return [...word].every((letter, index) => {
            const y = row + index * dy;
            const x = col + index * dx;
            const existing = grid.get(cellKey(y, x));
            return existing ? existing.letter === letter && !existing.directions.includes(direction)
                : !grid.has(cellKey(y + dx, x + dy)) && !grid.has(cellKey(y - dx, x - dy));
        });
    }

    place(...words[0], 5, 2, "Across");
    for (const [word, clue] of words.slice(1)) {
        const positions = [];
        for (const cell of grid.values()) {
            if (cell.directions.length !== 1) continue;
            const direction = cell.directions[0] === "Across" ? "Down" : "Across";
            const [dy, dx] = directions[direction];
            for (let i = 0; i < word.length; i++) {
                if (word[i] !== cell.letter) continue;
                const row = cell.row - i * dy;
                const col = cell.col - i * dx;
                if (fit(word, row, col, direction)) positions.push([row, col, direction]);
            }
        }
        if (positions.length) place(word, clue, ...positions[Math.floor(random() * positions.length)]);
        if (entries.length === 9) break;
    }

    const cells = [...grid.values()].sort((a, b) => a.row - b.row || a.col - b.col);
    const starts = new Set(entries.map(({ keys }) => keys[0]));
    const minRow = Math.min(...cells.map(({ row }) => row));
    const minCol = Math.min(...cells.map(({ col }) => col));
    let number = 0;
    for (const cell of cells) {
        if (starts.has(cell.key)) cell.number = ++number;
        cell.row -= minRow;
        cell.col -= minCol;
    }
    for (const entry of entries) {
        entry.number = grid.get(entry.keys[0]).number;
        entry.id = `${entry.number}-${entry.direction}`;
    }
    return { cells, entries: entries.sort((a, b) => a.number - b.number), rows: bottom - minRow + 1, cols: right - minCol + 1 };
}

export function makeDailyCrossword(date) {
    const day = Math.floor(Date.parse(date) / 86_400_000);
    const set = clueSets[((day % clueSets.length) + clueSets.length) % clueSets.length];
    let seed = day >>> 0;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    let puzzle;
    for (let attempt = 0; attempt < 10; attempt++) {
        const words = [...set];
        for (let i = words.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [words[i], words[j]] = [words[j], words[i]];
        }
        const candidate = buildGrid(words, random);
        if (!puzzle || candidate.entries.length > puzzle.entries.length) puzzle = candidate;
        if (puzzle.entries.length === 9) break;
    }
    return puzzle;
}
