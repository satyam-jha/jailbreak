export interface ManifestEntry {
  /** Path under public/assets, or null while there is no file yet. */
  file: string | null;
  /** Width and height of one frame, for sprite sheets. */
  frame?: [number, number];
  source: string;
  licence: string;
}
export type Manifest = Record<string, ManifestEntry>;

const FOLDER = 'assets/';
let manifest: Manifest = {};
const warned = new Set<string>();

/** Images held in memory, so a lost connection can't remove art halfway through a run. */
const images = new Map<string, string>();

/** Reads the manifest and every image in it. Whatever fails to load becomes a placeholder. */
export async function loadAssets(): Promise<void> {
  try {
    manifest = (await (await download('manifest.json')).json()) as Manifest;
  } catch (error) {
    console.warn('Could not load the asset manifest, so everything will be a placeholder.', error);
  }
  await Promise.all(
    Object.entries(manifest).map(async ([id, { file }]) => {
      if (!file?.endsWith('.png')) return;
      try {
        images.set(id, URL.createObjectURL(await (await download(file)).blob()));
      } catch {
        warnMissing(id);
      }
    }),
  );
}

async function download(file: string): Promise<Response> {
  const response = await fetch(FOLDER + file);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response;
}

/** The address of an asset, or null if there is nothing to load for it. */
export function assetUrl(id: string): string | null {
  const file = manifest[id]?.file;
  if (images.has(id)) return images.get(id)!;
  if (file && !file.endsWith('.png')) return FOLDER + file;
  // Entries with no file are known to be missing, so only the rest are worth a warning.
  if (file !== null) warnMissing(id);
  return null;
}

export function warnMissing(id: string): void {
  if (warned.has(id)) return;
  warned.add(id);
  console.warn(`Missing asset "${id}", so a placeholder is shown.`);
}

export const assetFrame = (id: string) => manifest[id]?.frame;
export const assetIds = () => Object.keys(manifest);
