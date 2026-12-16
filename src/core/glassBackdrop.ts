import { dataUrlToBytes, decodePngRgba, inspectPngBytes } from './pngUtils';
import type { RgbaColor } from './colorUtils';
import type { CustomAsset } from './types';

export interface GlassSample {
  color: RgbaColor;
  keyboard: boolean;
  image: string;
}

// Normalized input text lanes. The keyboard raises the composer to mid-screen.
// The two lower rows cover the centered Studio crop and a tall phone respectively.
// Average neighborhoods instead of testing isolated pixels through the blur.
export async function sampleGlassBackdrop(bytes: Uint8Array, image: string): Promise<GlassSample[]> {
  const info = inspectPngBytes(bytes);
  if (!info.width || !info.height || info.width * info.height > 16_000_000) return [];
  const png = await decodePngRgba(bytes);
  if (!png) return [];
  const { width, height, rgba } = png;
  const samples: GlassSample[] = [];
  for (const y of [0.555, 0.88, 0.93]) {
    for (const x of [0.18, 0.30, 0.42, 0.54, 0.66, 0.78]) {
      let r = 0, g = 0, b = 0, alpha = 0, count = 0;
      for (let py = Math.floor((y - 0.026) * height); py < (y + 0.026) * height; py++) {
        for (let px = Math.floor((x - 0.06) * width); px < (x + 0.06) * width; px++) {
          const i = (py * width + px) * 4;
          const a = rgba[i + 3] / 255;
          r += rgba[i] * a;
          g += rgba[i + 1] * a;
          b += rgba[i + 2] * a;
          alpha += a;
          count++;
        }
      }
      const weight = alpha || 1;
      samples.push({
        image, keyboard: y < 0.7,
        color: { r: r / weight, g: g / weight, b: b / weight, a: alpha / count },
      });
    }
  }
  return samples;
}

// Keep decoded samples out of saved projects, undo records and export fingerprints.
const cache = new WeakMap<CustomAsset, GlassSample[]>();

export function glassSamples(asset?: CustomAsset): GlassSample[] {
  return (asset && cache.get(asset)) ?? [];
}

export function hasCompleteGlassSamples(asset: CustomAsset): boolean {
  const samples = glassSamples(asset);
  const needs2x = asset.dataUrl2x && asset.dataUrl2x !== asset.dataUrl;
  return samples.some(s => s.image === '@3x') && (!needs2x || samples.some(s => s.image === '@2x'));
}

export async function prepareGlassBackdrop(asset?: CustomAsset): Promise<void> {
  if (!asset || cache.has(asset)) return;
  const samples: GlassSample[] = [];
  for (const [scale, url] of [['@3x', asset.dataUrl], ['@2x', asset.dataUrl2x]] as const) {
    if (!url || (scale === '@2x' && url === asset.dataUrl)) continue;
    try {
      samples.push(...await sampleGlassBackdrop(dataUrlToBytes(url), scale));
    } catch {
      // Malformed data from a project JSON cannot supply a background sample.
    }
  }
  cache.set(asset, samples);
}
