/**
 * Validates every data file: schemas, exits, scenes, reachability, help coverage.
 * Usage: npm run validate
 */
import path from 'node:path';
import { buildCommands } from '../packages/server/src/commands';
import { DataError, loadGameData, type Problem } from '../packages/server/src/data/loader';
import { normalize } from '../packages/server/src/text/pt';

const dir = path.resolve(process.argv[2] ?? 'data');
const show = (p: Problem): void => console.log(`  ${p.level === 'error' ? 'ERRO ' : 'aviso'}  ${p.where}: ${p.message}`);

try {
  const { data, warnings } = loadGameData(dir);
  const problems: Problem[] = [...warnings];

  const documented = new Set(data.help.flatMap((t) => t.commands));
  const names = new Set<string>();
  for (const def of buildCommands().all()) {
    names.add(def.name);
    if (!documented.has(def.name)) problems.push({ level: 'error', where: 'help.yaml', message: `o comando "${def.name}" não tem texto de ajuda` });
  }
  for (const cmd of documented) {
    if (!names.has(cmd)) problems.push({ level: 'error', where: 'help.yaml', message: `há ajuda para "${cmd}", que não é um comando` });
  }

  // A skill is used by its own name, so that name cannot also be a command.
  const commandWords = new Set(buildCommands().words());
  for (const [id, skill] of Object.entries(data.skills)) {
    for (const word of [skill.name, ...skill.aliases]) {
      const first = normalize(word).split(/\s+/)[0]!;
      if (commandWords.has(first)) problems.push({ level: 'error', where: `skills.yaml › ${id}`, message: `"${word}" começa com "${first}", que já é um comando` });
    }
  }

  // A gesture is typed by its word: it cannot be a command, nor the first word of a skill.
  const skillFirst = new Set(Object.values(data.skills).flatMap((s) => [s.name, ...s.aliases].map((w) => normalize(w).split(/\s+/)[0]!)));
  for (const [id, social] of Object.entries(data.socials)) {
    for (const word of [id, ...social.aliases].map(normalize)) {
      if (commandWords.has(word)) problems.push({ level: 'error', where: `socials.yaml › ${id}`, message: `"${word}" já é um comando` });
      else if (skillFirst.has(word)) problems.push({ level: 'error', where: `socials.yaml › ${id}`, message: `"${word}" já é o nome de uma perícia` });
    }
  }

  const quests = data.areas.reduce((n, a) => n + Object.keys(a.quests).length, 0);
  const rooms = data.areas.reduce((n, a) => n + Object.keys(a.rooms).length, 0);
  console.log(`${data.areas.length} área(s), ${rooms} sala(s), ${names.size} comando(s), ${Object.keys(data.skills).length} perícia(s) e magia(s), ${Object.keys(data.socials).length} gesto(s), ${quests} missão(ões), ${data.help.length} tema(s) de ajuda.`);
  problems.forEach(show);
  const errors = problems.filter((p) => p.level === 'error').length;
  console.log(errors ? `${errors} erro(s).` : problems.length ? `Sem erros, ${problems.length} aviso(s).` : 'Tudo certo.');
  process.exit(errors ? 1 : 0);
} catch (err) {
  if (!(err instanceof DataError)) throw err;
  err.problems.forEach(show);
  console.log(`${err.problems.length} erro(s).`);
  process.exit(1);
}
