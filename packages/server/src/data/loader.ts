import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DIRECTIONS, type Direction } from '@aurinor/shared';
import { parse } from 'yaml';
import type { ZodType } from 'zod';
import { OPPOSITE } from '../text/pt';
import { areaSchema, classesSchema, helpSchema, racesSchema, tablesSchema, type AreaDef, type GameData } from './schema';

export interface Problem {
  level: 'error' | 'warning';
  where: string;
  message: string;
}

export class DataError extends Error {
  constructor(public problems: Problem[]) {
    super(problems.map((p) => `${p.where}: ${p.message}`).join('\n'));
  }
}

function readYaml<T>(file: string, schema: ZodType<T>, problems: Problem[]): T | null {
  let raw: unknown;
  try {
    raw = parse(readFileSync(file, 'utf8'));
  } catch (err) {
    problems.push({ level: 'error', where: path.basename(file), message: `não consegui ler: ${(err as Error).message}` });
    return null;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    for (const issue of result.error.issues) {
      problems.push({ level: 'error', where: `${path.basename(file)} › ${issue.path.join('.') || '(raiz)'}`, message: issue.message });
    }
    return null;
  }
  return result.data;
}

/** Splits "area:room" (or a bare "room" inside `areaId`) into a global room id. */
export function roomRef(areaId: string, ref: string): string {
  return ref.includes(':') ? ref : `${areaId}:${ref}`;
}

export function exitTarget(exit: AreaDef['rooms'][string]['exits'][Direction]): string | null {
  if (!exit) return null;
  return typeof exit === 'string' ? exit : exit.to;
}

/** Cross-reference checks that a schema cannot express. */
export function validateData(data: GameData): Problem[] {
  const problems: Problem[] = [];
  const rooms = new Map<string, { area: AreaDef; exits: AreaDef['rooms'][string]['exits'] }>();
  const areaIds = new Set<string>();

  for (const area of data.areas) {
    if (areaIds.has(area.id)) problems.push({ level: 'error', where: area.id, message: 'há duas áreas com este id' });
    areaIds.add(area.id);
    for (const [local, room] of Object.entries(area.rooms)) {
      rooms.set(`${area.id}:${local}`, { area, exits: room.exits });
      if (!room.scene) problems.push({ level: 'error', where: `${area.id}:${local}`, message: 'sala sem cena' });
    }
  }

  for (const [id, room] of rooms) {
    for (const dir of DIRECTIONS) {
      const ref = exitTarget(room.exits[dir]);
      if (!ref) continue;
      const target = roomRef(room.area.id, ref);
      const dest = rooms.get(target);
      if (!dest) {
        problems.push({ level: 'error', where: id, message: `a saída ${dir} leva a "${target}", que não existe` });
        continue;
      }
      const back = exitTarget(dest.exits[OPPOSITE[dir]]);
      if (!back || roomRef(dest.area.id, back) !== id) {
        problems.push({ level: 'warning', where: id, message: `a saída ${dir} leva a "${target}", mas de lá não há volta por ${OPPOSITE[dir]}` });
      }
    }
  }

  const start = data.tables.creation.startRoom;
  if (!rooms.has(start)) {
    problems.push({ level: 'error', where: 'tables.yaml', message: `a sala inicial "${start}" não existe` });
  } else {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const id = queue.pop()!;
      const room = rooms.get(id)!;
      for (const dir of DIRECTIONS) {
        const ref = exitTarget(room.exits[dir]);
        const target = ref ? roomRef(room.area.id, ref) : null;
        if (target && rooms.has(target) && !seen.has(target)) {
          seen.add(target);
          queue.push(target);
        }
      }
    }
    for (const id of rooms.keys()) {
      if (!seen.has(id)) problems.push({ level: 'warning', where: id, message: 'não dá para chegar a esta sala a partir da sala inicial' });
    }
  }

  const documented = new Map<string, string>();
  for (const topic of data.help) {
    for (const cmd of topic.commands) {
      const other = documented.get(cmd);
      if (other) problems.push({ level: 'error', where: `help.yaml › ${topic.id}`, message: `o comando "${cmd}" já está no tema "${other}"` });
      documented.set(cmd, topic.id);
    }
  }
  return problems;
}

/** Reads and validates every data file. Throws DataError when any error-level problem is found. */
export function loadGameData(dataDir: string): { data: GameData; warnings: Problem[] } {
  const problems: Problem[] = [];
  const races = readYaml(path.join(dataDir, 'races.yaml'), racesSchema, problems);
  const classes = readYaml(path.join(dataDir, 'classes.yaml'), classesSchema, problems);
  const tables = readYaml(path.join(dataDir, 'tables.yaml'), tablesSchema, problems);
  const help = readYaml(path.join(dataDir, 'help.yaml'), helpSchema, problems);

  const areas: AreaDef[] = [];
  const areasDir = path.join(dataDir, 'areas');
  for (const file of readdirSync(areasDir).filter((f) => f.endsWith('.yaml')).sort()) {
    const area = readYaml(path.join(areasDir, file), areaSchema, problems);
    if (!area) continue;
    if (`${area.id}.yaml` !== file) {
      problems.push({ level: 'error', where: file, message: `o id da área ("${area.id}") tem de ser igual ao nome do arquivo` });
    }
    areas.push(area);
  }

  if (!races || !classes || !tables || !help) throw new DataError(problems.filter((p) => p.level === 'error'));
  const data: GameData = { races, classes, tables, help, areas };
  problems.push(...validateData(data));
  const errors = problems.filter((p) => p.level === 'error');
  if (errors.length) throw new DataError(errors);
  return { data, warnings: problems.filter((p) => p.level === 'warning') };
}
