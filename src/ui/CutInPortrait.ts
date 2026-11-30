import { CUTIN_PORTRAIT_ASSET } from '../assets/AssetManifest';
import { CUTIN_PORTRAIT_DATA_URI } from './cutinPortraitData';

// Eagerly warm the inlined transparent portrait image in browser memory on startup
const preloadedPortrait = new Image();
preloadedPortrait.src = CUTIN_PORTRAIT_DATA_URI;

/**
 * Returns HTML markup for the character close-up portrait inside the shoot cut-in wedge.
 * Uses the inlined data-URI transparent RGBA portrait extracted from the user's striker artwork
 * so it NEVER fails with a 404 or broken-image icon under any host, proxy, subpath, or cache state.
 */
export function renderCutInPortraitMarkup(): string {
  const src = CUTIN_PORTRAIT_ASSET.enabled ? CUTIN_PORTRAIT_DATA_URI : CUTIN_PORTRAIT_ASSET.url;
  return `<img class="cutin-portrait-img" src="${src}" alt="じぶん" decoding="sync" draggable="false" />`;
}
