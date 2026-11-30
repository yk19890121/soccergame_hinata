import { CUTIN_PORTRAIT_ASSET } from '../assets/AssetManifest';

/**
 * Returns HTML markup for the character close-up portrait inside the shoot cut-in strip.
 * - When CUTIN_PORTRAIT_ASSET.enabled is true, displays the custom character image
 *   matching the user's character reference artwork.
 * - Until then, renders a crisp anime/chibi close-up SVG echoing the fierce close-up eye
 *   framing of the PawaSaka reference image (using our player's sky-blue/white colors).
 */
export function renderCutInPortraitMarkup(): string {
  if (CUTIN_PORTRAIT_ASSET.enabled) {
    return `<img class="cutin-portrait-img" src="${CUTIN_PORTRAIT_ASSET.url}" alt="じぶん" />`;
  }

  return `
    <svg class="cutin-portrait-svg" viewBox="0 0 360 220" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="cutinSkin" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffe2c4" />
          <stop offset="100%" stop-color="#f7be8c" />
        </linearGradient>
        <linearGradient id="cutinBand" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#1d4ed8" />
          <stop offset="55%" stop-color="#38bdf8" />
          <stop offset="100%" stop-color="#0284c7" />
        </linearGradient>
        <linearGradient id="cutinHair" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#6b3e1e" />
          <stop offset="100%" stop-color="#3a1d0b" />
        </linearGradient>
        <linearGradient id="cutinIris" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#1e3a8a" />
          <stop offset="60%" stop-color="#2563eb" />
          <stop offset="100%" stop-color="#7dd3fc" />
        </linearGradient>
      </defs>

      <!-- Dynamic spiky anime hair back & side tufts -->
      <path d="M18 110 L6 52 L55 60 L48 16 L124 38 L168 6 L220 34 L288 18 L275 68 L322 86 L296 142 Z"
            fill="url(#cutinHair)" stroke="#0f172a" stroke-width="6" stroke-linejoin="round" />

      <!-- Rounded chibi face close-up (cropped dramatically like PawaSaka cut-in) -->
      <ellipse cx="164" cy="148" rx="134" ry="102"
               fill="url(#cutinSkin)" stroke="#0f172a" stroke-width="6.5" />

      <!-- Cheek blush highlight -->
      <ellipse cx="78" cy="186" rx="22" ry="11" fill="#fb7185" opacity="0.28" />
      <ellipse cx="242" cy="184" rx="20" ry="10" fill="#fb7185" opacity="0.24" />

      <!-- Sporty sky-blue & white headband across forehead -->
      <path d="M28 96 Q164 48 298 92 L292 126 Q164 86 32 130 Z"
            fill="url(#cutinBand)" stroke="#0f172a" stroke-width="6" stroke-linejoin="round" />
      <path d="M40 107 Q164 64 288 102"
            fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity="0.88" />

      <!-- Forehead hair bangs over headband -->
      <path d="M88 60 L122 106 L142 62 L176 112 L202 64 L238 98 L254 58"
            fill="url(#cutinHair)" stroke="#0f172a" stroke-width="5.5" stroke-linejoin="round" />

      <!-- Left intense determined anime eye (large stylized vertical oval matching reference!) -->
      <g transform="translate(112 152)">
        <ellipse cx="0" cy="0" rx="34" ry="44" fill="#ffffff" stroke="#0f172a" stroke-width="6" />
        <ellipse cx="7" cy="2" rx="19" ry="32" fill="url(#cutinIris)" stroke="#0f172a" stroke-width="3.5" />
        <ellipse cx="9" cy="4" rx="9" ry="17" fill="#0f172a" />
        <circle cx="-2" cy="-14" r="8" fill="#ffffff" />
        <circle cx="14" cy="14" r="4.5" fill="#e0f2fe" />
      </g>

      <!-- Right intense determined anime eye -->
      <g transform="translate(216 148)">
        <ellipse cx="0" cy="0" rx="31" ry="42" fill="#ffffff" stroke="#0f172a" stroke-width="6" />
        <ellipse cx="6" cy="2" rx="18" ry="30" fill="url(#cutinIris)" stroke="#0f172a" stroke-width="3.5" />
        <ellipse cx="8" cy="4" rx="8.5" ry="16" fill="#0f172a" />
        <circle cx="-2" cy="-13" r="7.5" fill="#ffffff" />
        <circle cx="13" cy="13" r="4" fill="#e0f2fe" />
      </g>

      <!-- Sharp furrowed determined eyebrows -->
      <path d="M74 108 L148 124" stroke="#0f172a" stroke-width="9" stroke-linecap="round" />
      <path d="M250 104 L182 122" stroke="#0f172a" stroke-width="9" stroke-linecap="round" />

      <!-- Subtle fiery rim glow on right edge -->
      <path d="M286 98 Q304 150 282 208" fill="none" stroke="#fef08a" stroke-width="7" opacity="0.72" stroke-linecap="round" />
    </svg>
  `;
}
