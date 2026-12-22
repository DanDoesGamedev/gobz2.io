// Plays a list of runs (JSON in argv) in one process and prints the results as JSON.
import { loadGame } from './headless.mjs';
import { playRun } from './bot.mjs';
const { game } = await loadGame({ save: { 'gobz:meta': '{"bestDepth":99,"totalKills":9999,"runs":99,"bosses":99}' } });
Object.assign(game.tunables, JSON.parse(process.env.TUNE || '{}')); // try numbers without editing data: TUNE='{"spawnEvery":20}'
console.log(JSON.stringify(JSON.parse(process.argv[2]).map(job => playRun(game, job))));
process.exit(0);
