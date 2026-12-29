export type ThemeId =
  | 'grafito'
  | 'claro'
  | 'papel'
  | 'oceano'
  | 'bosque'
  | 'atardecer'
  | 'lavanda'
  | 'alto-contraste'
  | 'cafe'
  | 'medianoche'
  | 'menta'
  | 'rosa'
  | 'arena'
  | 'nordico'
  | 'vino'
  | 'cielo';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  description: string;
  colorScheme: 'dark' | 'light';
  preview: [string, string, string]; // bg, surface, accent
  vars: Record<string, string>;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'grafito',
    name: 'Grafito',
    description: 'Oscuro neutro, el clásico de CoopeDocs.',
    colorScheme: 'dark',
    preview: ['#0f1722', '#1a2232', '#72aa82'],
    vars: {
      '--app-bg': '#0f1722', '--app-surface': '#1a2232', '--app-surface-2': '#202a3a',
      '--app-surface-3': '#111a27', '--app-border': '#344256', '--app-border-strong': '#475569',
      '--app-text': '#e5e7eb', '--app-muted': '#a8b4c3', '--app-accent': '#72aa82',
      '--app-accent-strong': '#3f6b52', '--app-accent-soft': '#d7e5da', '--app-danger': '#c97b7b',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.25)',
    },
  },
  {
    id: 'claro',
    name: 'Claro',
    description: 'Limpio y luminoso para trabajar de día.',
    colorScheme: 'light',
    preview: ['#f4f7fb', '#ffffff', '#4f8a66'],
    vars: {
      '--app-bg': '#f4f7fb', '--app-surface': '#ffffff', '--app-surface-2': '#eef2f7',
      '--app-surface-3': '#f8fafc', '--app-border': '#d5dde7', '--app-border-strong': '#b8c6d8',
      '--app-text': '#1f2937', '--app-muted': '#415062', '--app-accent': '#3b7453',
      '--app-accent-strong': '#3f7456', '--app-accent-soft': '#e7f1ea', '--app-danger': '#a84444',
      '--app-shadow': '0 1px 2px rgba(15,23,42,0.08)',
    },
  },
  {
    id: 'papel',
    name: 'Papel',
    description: 'Cálido tipo cuaderno, ideal para escribir.',
    colorScheme: 'light',
    preview: ['#f7f2e8', '#fffaf0', '#a06a3a'],
    vars: {
      '--app-bg': '#f6f1e7', '--app-surface': '#fffaf1', '--app-surface-2': '#f3eadb',
      '--app-surface-3': '#fffdf8', '--app-border': '#e2d6c2', '--app-border-strong': '#ccb999',
      '--app-text': '#3d3328', '--app-muted': '#55493c', '--app-accent': '#8a582d',
      '--app-accent-strong': '#86562d', '--app-accent-soft': '#f3e5d5', '--app-danger': '#a84444',
      '--app-shadow': '0 1px 2px rgba(61,51,40,0.08)',
    },
  },
  {
    id: 'oceano',
    name: 'Océano',
    description: 'Azules profundos, foco y calma.',
    colorScheme: 'dark',
    preview: ['#0b1b2b', '#13283d', '#4aa3b5'],
    vars: {
      '--app-bg': '#0b1b2b', '--app-surface': '#13283d', '--app-surface-2': '#18324b',
      '--app-surface-3': '#0f2235', '--app-border': '#2a4663', '--app-border-strong': '#3b6287',
      '--app-text': '#e6f1fb', '--app-muted': '#a7bfd4', '--app-accent': '#4aa3b5',
      '--app-accent-strong': '#256c7c', '--app-accent-soft': '#d7eef2', '--app-danger': '#d07a7a',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.28)',
    },
  },
  {
    id: 'bosque',
    name: 'Bosque',
    description: 'Verdes naturales, suave y concentrado.',
    colorScheme: 'dark',
    preview: ['#101a14', '#18261d', '#7fb089'],
    vars: {
      '--app-bg': '#101a14', '--app-surface': '#18261d', '--app-surface-2': '#1f3025',
      '--app-surface-3': '#142019', '--app-border': '#2f4a39', '--app-border-strong': '#446a52',
      '--app-text': '#e7f0e9', '--app-muted': '#afc7b3', '--app-accent': '#7fb089',
      '--app-accent-strong': '#3f6b52', '--app-accent-soft': '#dceade', '--app-danger': '#cf7f7f',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.25)',
    },
  },
  {
    id: 'atardecer',
    name: 'Atardecer',
    description: 'Tonos cálidos con energía suave.',
    colorScheme: 'dark',
    preview: ['#1f1714', '#2c201c', '#e09a6a'],
    vars: {
      '--app-bg': '#1f1714', '--app-surface': '#2c201c', '--app-surface-2': '#382a24',
      '--app-surface-3': '#261c18', '--app-border': '#5a4036', '--app-border-strong': '#7a5748',
      '--app-text': '#f3e9e3', '--app-muted': '#d2c1b6', '--app-accent': '#e09a6a',
      '--app-accent-strong': '#96552f', '--app-accent-soft': '#fde8d8', '--app-danger': '#e07a7a',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.28)',
    },
  },
  {
    id: 'lavanda',
    name: 'Lavanda',
    description: 'Violeta suave, creativo pero legible.',
    colorScheme: 'dark',
    preview: ['#191726', '#232036', '#b39ddb'],
    vars: {
      '--app-bg': '#191726', '--app-surface': '#232036', '--app-surface-2': '#2d2945',
      '--app-surface-3': '#1f1c30', '--app-border': '#454066', '--app-border-strong': '#5f5890',
      '--app-text': '#eceaf6', '--app-muted': '#c3bedb', '--app-accent': '#b39ddb',
      '--app-accent-strong': '#6a54a1', '--app-accent-soft': '#ece6f8', '--app-danger': '#d07f8f',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.28)',
    },
  },
  {
    id: 'alto-contraste',
    name: 'Alto contraste',
    description: 'Máxima legibilidad para accesibilidad.',
    colorScheme: 'dark',
    preview: ['#000000', '#111111', '#00e676'],
    vars: {
      '--app-bg': '#000000', '--app-surface': '#111111', '--app-surface-2': '#1a1a1a',
      '--app-surface-3': '#000000', '--app-border': '#f5f5f5', '--app-border-strong': '#ffffff',
      '--app-text': '#ffffff', '--app-muted': '#f0f0f0', '--app-accent': '#00e676',
      '--app-accent-strong': '#047a36', '--app-accent-soft': '#d7ffe9', '--app-danger': '#ff6b6b',
      '--app-shadow': 'none',
    },
  },
  {
    id: 'cafe',
    name: 'Café',
    description: 'Marrones cómodos, estilo cafetería.',
    colorScheme: 'dark',
    preview: ['#1c1612', '#2a211b', '#d2a679'],
    vars: {
      '--app-bg': '#1c1612', '--app-surface': '#2a211b', '--app-surface-2': '#352a22',
      '--app-surface-3': '#231c17', '--app-border': '#564436', '--app-border-strong': '#76604f',
      '--app-text': '#f2e9df', '--app-muted': '#d3c3b2', '--app-accent': '#d2a679',
      '--app-accent-strong': '#7a5427', '--app-accent-soft': '#f7eadb', '--app-danger': '#d08383',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.28)',
    },
  },
  {
    id: 'medianoche',
    name: 'Medianoche',
    description: 'Azul noche profundo con acento cian.',
    colorScheme: 'dark',
    preview: ['#0a1020', '#141c33', '#7dd3fc'],
    vars: {
      '--app-bg': '#0a1020', '--app-surface': '#141c33', '--app-surface-2': '#1a2542',
      '--app-surface-3': '#10182b', '--app-border': '#2b3a5f', '--app-border-strong': '#3f558a',
      '--app-text': '#e8eefc', '--app-muted': '#b2c0dd', '--app-accent': '#7dd3fc',
      '--app-accent-strong': '#1d6c96', '--app-accent-soft': '#ddf4ff', '--app-danger': '#f08a8a',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.3)',
    },
  },
  {
    id: 'menta',
    name: 'Menta',
    description: 'Fresco y claro, con verde suave.',
    colorScheme: 'light',
    preview: ['#eef7f2', '#ffffff', '#2f8a68'],
    vars: {
      '--app-bg': '#edf7f2', '--app-surface': '#ffffff', '--app-surface-2': '#e3f0e9',
      '--app-surface-3': '#f7fcf9', '--app-border': '#bfd7ca', '--app-border-strong': '#8fb8a1',
      '--app-text': '#1f3a2f', '--app-muted': '#3b5549', '--app-accent': '#247558',
      '--app-accent-strong': '#257457', '--app-accent-soft': '#ddf3ea', '--app-danger': '#a63f3f',
      '--app-shadow': '0 1px 2px rgba(31,58,47,0.08)',
    },
  },
  {
    id: 'rosa',
    name: 'Rosa suave',
    description: 'Cálido y amable, con personalidad.',
    colorScheme: 'light',
    preview: ['#fbf1f4', '#fffafb', '#c85f7d'],
    vars: {
      '--app-bg': '#fbf1f4', '--app-surface': '#fffafb', '--app-surface-2': '#f7e7eb',
      '--app-surface-3': '#fff5f7', '--app-border': '#ead1d8', '--app-border-strong': '#d9b2bf',
      '--app-text': '#4a2f38', '--app-muted': '#57414a', '--app-accent': '#b04867',
      '--app-accent-strong': '#a34660', '--app-accent-soft': '#fde8ee', '--app-danger': '#a63f3f',
      '--app-shadow': '0 1px 2px rgba(74,47,56,0.08)',
    },
  },
  {
    id: 'arena',
    name: 'Arena',
    description: 'Claro y cálido, tipo arena suave.',
    colorScheme: 'light',
    preview: ['#f7f4ee', '#fffdf9', '#b07a4a'],
    vars: {
      '--app-bg': '#f7f4ee', '--app-surface': '#fffdf9', '--app-surface-2': '#f0e9df',
      '--app-surface-3': '#fbf8f2', '--app-border': '#ddd2c2', '--app-border-strong': '#c6b49a',
      '--app-text': '#3a332a', '--app-muted': '#524b40', '--app-accent': '#8f5d33',
      '--app-accent-strong': '#8c5a32', '--app-accent-soft': '#f6eadf', '--app-danger': '#a34242',
      '--app-shadow': '0 1px 2px rgba(58,51,42,0.08)',
    },
  },
  {
    id: 'nordico',
    name: 'Nórdico',
    description: 'Claro frío, minimalista y profesional.',
    colorScheme: 'light',
    preview: ['#f2f5f8', '#ffffff', '#4a7fa8'],
    vars: {
      '--app-bg': '#f2f5f8', '--app-surface': '#ffffff', '--app-surface-2': '#eaf0f5',
      '--app-surface-3': '#f8fafc', '--app-border': '#d2dce7', '--app-border-strong': '#afc2d6',
      '--app-text': '#243242', '--app-muted': '#435466', '--app-accent': '#3a6c93',
      '--app-accent-strong': '#3a688c', '--app-accent-soft': '#e4eff7', '--app-danger': '#a34242',
      '--app-shadow': '0 1px 2px rgba(36,50,66,0.08)',
    },
  },
  {
    id: 'vino',
    name: 'Vino',
    description: 'Oscuro elegante con acento borgoña.',
    colorScheme: 'dark',
    preview: ['#1d1418', '#2a1d22', '#d07a8c'],
    vars: {
      '--app-bg': '#1d1418', '--app-surface': '#2a1d22', '--app-surface-2': '#36262c',
      '--app-surface-3': '#24191d', '--app-border': '#5a3d47', '--app-border-strong': '#7a5562',
      '--app-text': '#f5eaed', '--app-muted': '#d0bcc2', '--app-accent': '#d07a8c',
      '--app-accent-strong': '#934558', '--app-accent-soft': '#f8e4e8', '--app-danger': '#e07a7a',
      '--app-shadow': '0 1px 2px rgba(0,0,0,0.28)',
    },
  },
  {
    id: 'cielo',
    name: 'Cielo',
    description: 'Azul claro y aireado, muy legible.',
    colorScheme: 'light',
    preview: ['#eef6fb', '#ffffff', '#3f8fb8'],
    vars: {
      '--app-bg': '#eef6fb', '--app-surface': '#ffffff', '--app-surface-2': '#e3eff7',
      '--app-surface-3': '#f7fbfe', '--app-border': '#c9dbe8', '--app-border-strong': '#9fc0d8',
      '--app-text': '#1f3645', '--app-muted': '#425d72', '--app-accent': '#286f96',
      '--app-accent-strong': '#2d6f91', '--app-accent-soft': '#e0f2fa', '--app-danger': '#a63f3f',
      '--app-shadow': '0 1px 2px rgba(31,54,69,0.08)',
    },
  },
];

export const DEFAULT_THEME: ThemeId = 'grafito';

export interface ThemePrefs {
  theme: ThemeId;
  accent?: string; // custom accent override
  fontSize: 'sm' | 'md' | 'lg';
  density: 'comfortable' | 'compact';
}

export const DEFAULT_PREFS: ThemePrefs = {
  theme: DEFAULT_THEME,
  fontSize: 'lg',
  density: 'comfortable',
};

const STORAGE_KEY = 'coopedocs.themePrefs';

export function loadThemePrefs(): ThemePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // migrate old contrast setting
      const contrast = localStorage.getItem('coopedocs.contrast');
      if (contrast === 'high') return { ...DEFAULT_PREFS, theme: 'alto-contraste' };
      return { ...DEFAULT_PREFS };
    }
    const parsed = JSON.parse(raw) as Partial<ThemePrefs>;
    const theme = THEMES.some((t) => t.id === parsed.theme) ? (parsed.theme as ThemeId) : DEFAULT_THEME;
    const fontSize = 'lg' as const;
    const density = 'comfortable' as const;
    const accent = typeof parsed.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accent) ? parsed.accent : undefined;
    return { theme, accent, fontSize, density };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveThemePrefs(prefs: ThemePrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function applyThemePrefs(prefs: ThemePrefs): void {
  const theme = THEMES.find((t) => t.id === prefs.theme) ?? THEMES[0];
  if (!theme) return;
  const root = document.documentElement;
  root.dataset.theme = theme.id;
  root.dataset.colorScheme = theme.colorScheme;
  root.style.colorScheme = theme.colorScheme;
  for (const [key, value] of Object.entries(theme.vars)) {
    root.style.setProperty(key, value);
  }
  if (prefs.accent) {
    root.style.setProperty('--app-accent', prefs.accent);
    root.style.setProperty('--app-accent-strong', prefs.accent);
  }
  const fontSizes = { sm: '15px', md: '16px', lg: '18px' };
  root.style.setProperty('--app-font-size', fontSizes[prefs.fontSize]);
  root.style.fontSize = fontSizes[prefs.fontSize];
  root.dataset.density = prefs.density;
  // keep legacy contrast key in sync for any old code
  root.dataset.contrast = theme.id === 'alto-contraste' ? 'high' : 'normal';
}
