import { DEFAULT_CONFIG } from './sim/rules';
import type { MatchConfig } from './sim/types';

const KEY = 'bangbang.settings.v1';

export interface Settings {
  config: MatchConfig;
  muted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  config: { ...DEFAULT_CONFIG },
  muted: false,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, config: { ...DEFAULT_CONFIG } };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      config: { ...DEFAULT_CONFIG, ...(parsed.config ?? {}) },
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS, config: { ...DEFAULT_CONFIG } };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode or a full quota: settings simply do not persist */
  }
}
