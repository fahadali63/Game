/**
 * Key/value storage adapters. On a phone the app uses Capacitor Preferences
 * (SharedPreferences on Android, UserDefaults on iOS), which the OS never
 * clears under storage pressure, unlike WebView localStorage.
 */
import { Capacitor } from '@capacitor/core';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  readonly map = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
}

export class LocalStorageStore implements KeyValueStore {
  constructor(private ls: Storage = globalThis.localStorage) {}
  async get(key: string): Promise<string | null> {
    return this.ls.getItem(key);
  }
  async set(key: string, value: string): Promise<void> {
    this.ls.setItem(key, value);
  }
  async remove(key: string): Promise<void> {
    this.ls.removeItem(key);
  }
}

export class CapacitorPreferencesStore implements KeyValueStore {
  private mod: Promise<typeof import('@capacitor/preferences')> = import('@capacitor/preferences');
  async get(key: string): Promise<string | null> {
    const { Preferences } = await this.mod;
    return (await Preferences.get({ key })).value;
  }
  async set(key: string, value: string): Promise<void> {
    const { Preferences } = await this.mod;
    await Preferences.set({ key, value });
  }
  async remove(key: string): Promise<void> {
    const { Preferences } = await this.mod;
    await Preferences.remove({ key });
  }
}

/** Picks the best store for the current platform. */
export function createDefaultStore(): KeyValueStore {
  if (Capacitor.isNativePlatform()) return new CapacitorPreferencesStore();
  try {
    const ls = globalThis.localStorage;
    const probe = '__sw_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return new LocalStorageStore(ls);
  } catch {
    return new MemoryStore();
  }
}
