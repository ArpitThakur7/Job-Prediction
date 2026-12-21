import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

// FLETCH_ROOT points the engine at another folder of config/ and data/ (tests use a temp copy).
export const ROOT = process.env.FLETCH_ROOT ? resolve(process.env.FLETCH_ROOT) : join(dirname(fileURLToPath(import.meta.url)), '..');

export async function loadYaml(relPath) {
  const raw = await readFile(join(ROOT, relPath), 'utf8');
  return yaml.load(raw);
}

export const loadProfile = () => loadYaml('config/profile.yaml');
export const loadBoards = () => loadYaml('config/boards.yaml');
