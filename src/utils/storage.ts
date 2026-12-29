import { STORAGE_KEY, tocaRepository } from '../services/tocaRepository.ts';
import type { PersistedAppState } from '../types/toca.ts';

export { STORAGE_KEY, tocaRepository };

export function loadAppState(): PersistedAppState {
  return tocaRepository.loadState();
}

export function saveAppState(state: PersistedAppState): void {
  tocaRepository.saveState(state);
}

export function resetAppState(): PersistedAppState {
  return tocaRepository.resetState();
}
