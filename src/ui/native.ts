/** Phone-only extras. Each one quietly does nothing in a browser. */
import { app, data, isNative, saveUi } from './state';
import { KOI_STAGE_NAMES, SPECIES_BY_ID } from '../index';

let lock: { release(): Promise<void> } | null = null;
let awake = false;
export async function keepAwake(on: boolean): Promise<void> {
  if (on === awake) return;
  awake = on;
  try {
    if (isNative) {
      const { KeepAwake } = await import('@capacitor-community/keep-awake');
      await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
    } else if (on) {
      const wl = await navigator.wakeLock?.request('screen');
      if (awake) lock = wl ?? null;
      else await wl?.release();
    } else {
      await lock?.release();
      lock = null;
    }
  } catch {
    // Not supported here; the screen simply follows its own setting.
  }
}

export async function askToNotify(): Promise<boolean> {
  if (!isNative) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return (await LocalNotifications.requestPermissions()).display === 'granted';
}

const BLOOM = 1;
const KOI = 2;
/** Refresh the two optional notes. Called when the app goes to the background. */
export async function scheduleNotes(): Promise<void> {
  if (!isNative) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: BLOOM }, { id: KOI }] });
    const now = Date.now();
    const list: { id: number; title: string; body: string; schedule: { at: Date } }[] = [];
    const bloom = app.settings.bloomReminders ? app.garden.game.nextBloomAt(now) : null;
    if (bloom && bloom > now) {
      const ready = app.garden.plots().filter((p) => p.species && p.msToBloom > 0).sort((a, b) => a.msToBloom - b.msToBloom)[0];
      const name = ready?.species ? SPECIES_BY_ID[ready.species]?.name : undefined;
      list.push({ id: BLOOM, title: 'Pocket Garden', body: name ? `Your ${name} has bloomed.` : 'Your garden has bloomed.', schedule: { at: new Date(bloom) } });
    }
    const grow = data.koiNotes ? app.koi.nextEventAt() : null;
    if (grow && grow > now) {
      const f = app.koi.view().fish.filter((x) => x.msToNextStage > 0).sort((a, b) => a.msToNextStage - b.msToNextStage)[0];
      const next = f ? Object.values(KOI_STAGE_NAMES)[f.stageIndex + 1] : undefined;
      list.push({ id: KOI, title: 'Koi Pond', body: f && next ? `${f.name} has grown: ${next}.` : 'A koi has grown.', schedule: { at: new Date(grow) } });
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
  } catch {
    // Reminders are a nicety; never let them get in the way.
  }
}

/** Write a backup file: the share sheet on a phone, a download in a browser. */
export async function saveBackup(): Promise<boolean> {
  const text = JSON.stringify({ app: 'stillwater', savedAt: Date.now(), save: app.exportSave(), ui: data });
  const d = new Date();
  const name = `stillwater-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  try {
    if (isNative) {
      const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
      const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: 'Stillwater backup', files: [uri] });
    } else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    saveUi({ lastBackup: Date.now() });
    return true;
  } catch {
    return false; // The share sheet was closed, or the file could not be written.
  }
}

export interface BackupFile {
  save: string;
  ui: unknown;
  savedAt: number | null;
}
export function readBackup(text: string): BackupFile | null {
  const t = text.trim();
  if (t.startsWith('SW1:')) return { save: t, ui: null, savedAt: null };
  try {
    const j = JSON.parse(t) as Record<string, unknown>;
    if (j.app !== 'stillwater' || typeof j.save !== 'string') return null;
    return { save: j.save, ui: j.ui ?? null, savedAt: typeof j.savedAt === 'number' ? j.savedAt : null };
  } catch {
    return null;
  }
}
