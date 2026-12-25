/**
 * Design tokens: the single source for colours, type and spacing. `pnpm --filter @hl/ui tokens`
 * writes src/styles/tokens.css from this file; a test checks contrast and that the CSS is current.
 */

export type ThemeName = 'light' | 'sepia' | 'dark';

export interface ThemeColors {
  paper: string; // page background
  surface: string; // cards, sheets
  surfaceRaised: string;
  ink: string; // body text
  inkMuted: string; // secondary text
  hairline: string; // borders
  primary: string; // links, primary buttons
  onPrimary: string;
  accent: string; // gold: ornament and highlights only, never body text
  lapis: string; // Quran and verse references
  madder: string; // warnings, weak
  olive: string; // sahih, reliable
  success: string;
  error: string;
  focus: string;
  ornamentOpacity: string;
  shadow: string;
  /** Floating pills and sheets. */
  shadowFloat: string;
  /** Inset grouped rows, pill tracks, segmented controls. */
  surfaceMuted: string;
  /** Frosted bars and sheets (used with backdrop blur). */
  glass: string;
  /** Third-level text: captions under captions. Decorative or large text only. */
  inkTertiary: string;
  primarySoft: string;
  accentSoft: string;
  borderGold: string;
  /** Shahadat and mourning marks in the calendar. */
  shahadat: string;
  /** Grading chip backgrounds and text, colour-blind safe and always paired with a label. */
  grade: Record<
    'sahih' | 'muwaththaq' | 'hasan' | 'daif' | 'majhul' | 'mursal' | 'other',
    { bg: string; fg: string }
  >;
  highlight: Record<'gold' | 'green' | 'blue' | 'rose', string>;
}

export const THEMES: Record<ThemeName, ThemeColors> = {
  light: {
    paper: '#FAF7F0',
    surface: '#FFFFFF',
    surfaceRaised: '#FFFFFF',
    ink: '#1A1916',
    inkMuted: '#5C564C',
    hairline: '#E7E2D7',
    primary: '#1F3F8F',
    onPrimary: '#FFFFFF',
    accent: '#B88A44',
    lapis: '#283C78',
    madder: '#8E2C22',
    olive: '#5E6B2F',
    success: '#4F5B26',
    error: '#8E2C22',
    focus: '#1F3F8F',
    ornamentOpacity: '0.10',
    shadow: '0 1px 2px rgba(26, 25, 22, 0.04), 0 8px 24px rgba(26, 25, 22, 0.04)',
    shadowFloat: '0 10px 32px rgba(26, 25, 22, 0.14), 0 2px 8px rgba(26, 25, 22, 0.06)',
    surfaceMuted: '#F3EEE4',
    glass: 'rgba(250, 247, 240, 0.78)',
    inkTertiary: '#7A7367',
    primarySoft: 'rgba(31, 63, 143, 0.10)',
    accentSoft: 'rgba(184, 138, 68, 0.14)',
    borderGold: 'rgba(184, 138, 68, 0.35)',
    shahadat: '#8C3B3B',
    grade: {
      sahih: { bg: '#E6EAD6', fg: '#3F4A1C' },
      muwaththaq: { bg: '#DCE7EE', fg: '#1E3A6B' },
      hasan: { bg: '#E3E9E1', fg: '#2E4A3A' },
      daif: { bg: '#F3DCD6', fg: '#7A261D' },
      majhul: { bg: '#EAE4D8', fg: '#4D4538' },
      mursal: { bg: '#EFE2C6', fg: '#5E4515' },
      other: { bg: '#ECE6DA', fg: '#4D4538' },
    },
    highlight: { gold: '#F3E2B3', green: '#D5E7D7', blue: '#D7E1F0', rose: '#F2D9D6' },
  },
  sepia: {
    paper: '#F3E9D8',
    surface: '#FBF4E8',
    surfaceRaised: '#FFF9EF',
    ink: '#2B2118',
    inkMuted: '#5E4E3E',
    hairline: '#E0D3BE',
    primary: '#233F84',
    onPrimary: '#F8F0DD',
    accent: '#A87B36',
    lapis: '#283C78',
    madder: '#842A20',
    olive: '#525E27',
    success: '#4A5524',
    error: '#842A20',
    focus: '#233F84',
    ornamentOpacity: '0.12',
    shadow: '0 1px 2px rgba(43, 33, 23, 0.07)',
    shadowFloat: '0 10px 32px rgba(62, 47, 30, 0.16), 0 2px 8px rgba(62, 47, 30, 0.07)',
    surfaceMuted: '#E9DEC9',
    glass: 'rgba(243, 233, 216, 0.82)',
    inkTertiary: '#7B6956',
    primarySoft: 'rgba(35, 63, 132, 0.10)',
    accentSoft: 'rgba(168, 123, 54, 0.15)',
    borderGold: 'rgba(168, 123, 54, 0.35)',
    shahadat: '#86362F',
    grade: {
      sahih: { bg: '#DFE0C4', fg: '#3A441A' },
      muwaththaq: { bg: '#D6DDE0', fg: '#1E3A6B' },
      hasan: { bg: '#DCDEC9', fg: '#2B4636' },
      daif: { bg: '#EBD2C4', fg: '#74241B' },
      majhul: { bg: '#E2D7C0', fg: '#4A3F2E' },
      mursal: { bg: '#E8D7B0', fg: '#573F12' },
      other: { bg: '#E3D8C2', fg: '#4A3F2E' },
    },
    highlight: { gold: '#EAD39A', green: '#CFDDC4', blue: '#CFD8E2', rose: '#E9CFC5' },
  },
  dark: {
    paper: '#0B1020',
    surface: '#141B2E',
    surfaceRaised: '#1C2540',
    ink: '#EEF0F6',
    inkMuted: '#A6ADC2',
    hairline: '#232C45',
    primary: '#6B8FE8',
    onPrimary: '#0A1024',
    accent: '#D4A85F',
    lapis: '#A9BEF0',
    madder: '#E08A7E',
    olive: '#B3C17A',
    success: '#B3C17A',
    error: '#E08A7E',
    focus: '#6B8FE8',
    ornamentOpacity: '0.07',
    shadow: '0 2px 12px rgba(0, 0, 0, 0.4)',
    shadowFloat: '0 12px 36px rgba(0, 0, 0, 0.6)',
    surfaceMuted: '#1C2540',
    glass: 'rgba(11, 16, 32, 0.78)',
    inkTertiary: '#7D859D',
    primarySoft: 'rgba(107, 143, 232, 0.16)',
    accentSoft: 'rgba(212, 168, 95, 0.16)',
    borderGold: 'rgba(212, 168, 95, 0.30)',
    shahadat: '#D16B6B',
    grade: {
      sahih: { bg: '#2C3120', fg: '#C9D59A' },
      muwaththaq: { bg: '#1F2A38', fg: '#A9C2E6' },
      hasan: { bg: '#21302A', fg: '#A8D0BE' },
      daif: { bg: '#3A2420', fg: '#EBA79C' },
      majhul: { bg: '#2B2823', fg: '#CFC5B2' },
      mursal: { bg: '#36301F', fg: '#E0C887' },
      other: { bg: '#2B2823', fg: '#CFC5B2' },
    },
    highlight: { gold: '#4A3D1E', green: '#203828', blue: '#1F2C42', rose: '#3E2522' },
  },
};

export const FONTS = {
  arabic: "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif",
  quran: "'Amiri Quran', 'Amiri', serif",
  /** UI stacks start with Inter, which has no Arabic glyphs, so Latin runs stay in Inter. */
  arabicUi: "'Inter Variable', 'IBM Plex Sans Arabic', 'Noto Sans Arabic', system-ui, sans-serif",
  urduUi: "'Inter Variable', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', sans-serif",
  urdu: "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', serif",
  urduNaskh: "'Noto Naskh Arabic', 'Amiri', serif",
  ui: "'Inter Variable', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
  serif: "'Source Serif 4 Variable', 'Source Serif 4', 'Lora', Georgia, serif",
  /** Glyph fallback for honorific ligatures (ﷺ etc.). */
  symbols: "'Amiri', 'Noto Naskh Arabic', serif",
} as const;

/** Type scale per script: [size px, line-height]. */
export const TYPE_SCALE = {
  latin: {
    display: [40, 1.15],
    h1: [30, 1.2],
    h2: [23, 1.3],
    h3: [19, 1.4],
    body: [16, 1.55],
    reading: [18, 1.65],
    caption: [13, 1.4],
  },
  arabic: {
    display: [44, 1.6],
    h1: [34, 1.7],
    h2: [28, 1.8],
    h3: [24, 1.8],
    body: [20, 1.9],
    reading: [26, 2.0],
    caption: [15, 1.7],
  },
  urdu: {
    display: [36, 2.2],
    h1: [28, 2.3],
    h2: [24, 2.3],
    h3: [21, 2.3],
    body: [18, 2.3],
    reading: [22, 2.4],
    caption: [14, 2.2],
  },
} as const;

/** Handmade-paper grain as a CSS background (SVG fractal noise). Use on margins, covers and headers. */
export const GRAIN_URL =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.35 0 0 0 0 0.28 0 0 0 0 0.18 0 0 0 1 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export const SPACE = [0, 4, 8, 12, 16, 24, 32, 48, 64, 96] as const;
export const RADIUS = { sm: 6, md: 8, lg: 12, cover: 4, pill: 999 } as const;
export const MOTION = {
  fast: '150ms',
  base: '200ms',
  slow: '250ms',
  ease: 'cubic-bezier(0.2, 0, 0, 1)',
} as const;

/** Reading font size limits (px) for the user's slider. */
export const READING_SIZE = {
  min: 18,
  max: 40,
  arabicDesktop: 26,
  arabicMobile: 22,
  urduDesktop: 22,
  urduMobile: 19,
} as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

function themeVars(t: ThemeColors): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(t)) {
    if (typeof v === 'string') lines.push(`  --hl-${kebab(k)}: ${v};`);
  }
  for (const [g, c] of Object.entries(t.grade))
    lines.push(`  --hl-grade-${g}-bg: ${c.bg};`, `  --hl-grade-${g}-fg: ${c.fg};`);
  for (const [h, c] of Object.entries(t.highlight)) lines.push(`  --hl-highlight-${h}: ${c};`);
  // Semantic aliases named in the spec.
  lines.push(
    '  --hl-bg: var(--hl-paper);',
    '  --hl-text-primary: var(--hl-ink);',
    '  --hl-text-muted: var(--hl-ink-muted);',
    '  --hl-border: var(--hl-hairline);',
    // The names used in the visual design brief.
    '  --bg-canvas: var(--hl-paper);',
    '  --bg-surface: var(--hl-surface);',
    '  --bg-surface-muted: var(--hl-surface-muted);',
    '  --bg-glass: var(--hl-glass);',
    '  --border-hairline: var(--hl-hairline);',
    '  --border-gold: var(--hl-border-gold);',
    '  --ink-primary: var(--hl-ink);',
    '  --ink-secondary: var(--hl-ink-muted);',
    '  --ink-tertiary: var(--hl-ink-tertiary);',
    '  --accent-primary: var(--hl-primary);',
    '  --accent-primary-soft: var(--hl-primary-soft);',
    '  --accent-gold: var(--hl-accent);',
    '  --accent-gold-soft: var(--hl-accent-soft);',
    '  --status-shahadat: var(--hl-shahadat);',
    '  --shadow-card: var(--hl-shadow);',
    '  --shadow-float: var(--hl-shadow-float);',
  );
  return lines.join('\n');
}

/** CSS for all themes. `data-theme` wins; without it the OS preference picks light or dark. */
export function tokensCss(): string {
  const shared = [
    ...Object.entries(FONTS).map(([k, v]) => `  --hl-font-${kebab(k)}: ${v};`),
    ...SPACE.map((v, i) => `  --hl-space-${i}: ${v}px;`),
    ...Object.entries(RADIUS).map(([k, v]) => `  --hl-radius-${k}: ${v}px;`),
    ...Object.entries(MOTION).map(([k, v]) => `  --hl-motion-${k}: ${v};`),
    `  --hl-reading-ar: ${READING_SIZE.arabicMobile}px;`,
    `  --hl-reading-ur: ${READING_SIZE.urduMobile}px;`,
    '  --hl-reading-en: 18px;',
    '  --hl-reading-scale: 1;',
    `  --hl-grain: ${GRAIN_URL};`,
  ];
  return `/* Generated from src/tokens.ts by \`pnpm --filter @hl/ui tokens\`. Do not edit. */
:root {
${shared.join('\n')}
}
@media (min-width: 900px) {
  :root {
    --hl-reading-ar: ${READING_SIZE.arabicDesktop}px;
    --hl-reading-ur: ${READING_SIZE.urduDesktop}px;
    --hl-reading-en: 19px;
  }
}
:root,
[data-theme='light'] {
${themeVars(THEMES.light)}
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
${themeVars(THEMES.dark).replace(/^/gm, '  ')}
    color-scheme: dark;
  }
}
[data-theme='sepia'] {
${themeVars(THEMES.sepia)}
  color-scheme: light;
}
[data-theme='dark'] {
${themeVars(THEMES.dark)}
  color-scheme: dark;
}
`;
}

// ---------------------------------------------------------------- contrast (WCAG 2.2)

function luminance(hex: string): number {
  const n = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}
