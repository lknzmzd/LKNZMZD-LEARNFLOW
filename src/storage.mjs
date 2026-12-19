import { newState, upgrade, validState } from './core.mjs';

// Keep the original key so v0.1 learners on the same origin retain their data.
export const KEY = 'lknzmzd.learnflow.v1';
export const MAX_BYTES = 16 * 1024 * 1024;
const format = 'learnflow-backup';
const bytes = text => new TextEncoder().encode(text).length;

export function backup(state, now = Date.now()) {
  if (!validState(state)) throw new Error('Cannot export an invalid workspace.');
  const file = JSON.stringify({ format, version: 3, exportedAt: new Date(now).toISOString(), workspace: state });
  if (bytes(file) > MAX_BYTES) throw new Error('Backup exceeds the 16 MiB limit.');
  return file;
}

export function readBackup(text) {
  if (typeof text !== 'string' || bytes(text) > MAX_BYTES) throw new Error('Choose a JSON backup up to 16 MiB.');
  let value;
  try { value = JSON.parse(text); }
  catch { throw new Error('Could not read JSON. Choose a LearnFlow backup.'); }
  if (value?.format === format && [2,3].includes(value.version) && Object.keys(value).length === 4 &&
      value.workspace?.version === value.version && typeof value.exportedAt === 'string' &&
      Number.isFinite(Date.parse(value.exportedAt))) {
    return { state: upgrade(value.workspace), exportedAt: Date.parse(value.exportedAt) };
  }
  const state = upgrade(value);
  backup(state);
  return { state, exportedAt: null };
}

export function openWorkspace(storage) {
  let raw = storage.getItem(KEY);
  let current = raw === null ? newState() : upgrade(JSON.parse(raw));
  return {
    get state() { return current; },
    changed() { return storage.getItem(KEY) !== raw; },
    save(next) {
      backup(next);
      const nextRaw = JSON.stringify(next);
      if (this.changed()) throw new Error('Workspace changed in another tab. Reload before saving.');
      // Quota and permissions can make setItem throw. Only advance state after success.
      storage.setItem(KEY, nextRaw);
      raw = nextRaw;
      current = next;
    }
  };
}
