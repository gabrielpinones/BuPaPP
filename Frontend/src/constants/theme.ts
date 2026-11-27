/**
 * Colores aprobados por el cliente: la paleta (#26343B, #DCE9EC, #F5F7F8) y los
 * tres de aviso. Cualquier otro color es una consulta al cliente antes de usarlo.
 * #DCE9EC sobre #F5F7F8 da 1,16:1: una superficie celeste siempre lleva borde.
 * Los colores de aviso no van directo sobre #26343B (el rojo da 1,95:1): se
 * muestran en una tarjeta #F5F7F8 en los dos temas.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Palette = {
  ink: '#26343B',
  mist: '#DCE9EC',
  smoke: '#F5F7F8',
} as const;

export const NoticeColors = {
  error: '#B42318',
  success: '#0E6027',
  next: '#8A5300',
} as const;

export const Colors = {
  light: {
    text: Palette.ink,
    background: Palette.smoke,
    backgroundElement: Palette.ink,
    backgroundSelected: Palette.mist,
    textSelected: Palette.ink,
    textSecondary: Palette.ink,
    tabBarText: Palette.smoke,
    surface: Palette.mist,
    border: Palette.ink,
    primary: Palette.ink,
    onPrimary: Palette.smoke,
    noticeSurface: Palette.smoke,
    noticeText: Palette.ink,
    noticeBorder: Palette.ink,
    ...NoticeColors,
  },
  dark: {
    text: Palette.smoke,
    background: Palette.ink,
    backgroundElement: Palette.mist,
    backgroundSelected: Palette.mist,
    textSelected: Palette.ink,
    textSecondary: Palette.mist,
    tabBarText: Palette.ink,
    surface: Palette.ink,
    border: Palette.mist,
    primary: Palette.smoke,
    onPrimary: Palette.ink,
    noticeSurface: Palette.smoke,
    noticeText: Palette.ink,
    noticeBorder: Palette.mist,
    ...NoticeColors,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

// Escala tipográfica con la fuente del sistema (sin fontFamily). Los tamaños son sp: React Native
// los multiplica por el tamaño de texto del sistema operativo. textSecondary comparte color con text,
// así que la jerarquía sale del tamaño y del peso. El mínimo es 13.
export const Type = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
} as const;

// sm: rótulos · md: banners y campos · lg: tarjetas y diálogos · xl: hoja inferior · pill: botones y chips.
export const Radius = { sm: 8, md: 12, lg: 16, xl: 28, pill: 999 } as const;

// Alturas mínimas táctiles en dp. Se usan como minHeight, nunca como height.
export const Touch = { min: 48, field: 56, fab: 56 } as const;

// Grosores de borde: el borde es lo que separa #DCE9EC de #F5F7F8 (1,16:1).
export const Border = { thin: 1.5, strong: 2, focus: 3 } as const;

// Sombra y velo: la única transparencia permitida, siempre de #26343B (ink = 38, 52, 59).
export const Elevation = {
  card: { boxShadow: '0 2px 6px rgba(38, 52, 59, 0.18)' },
  fab: { boxShadow: '0 4px 10px rgba(38, 52, 59, 0.28)' },
  dialog: { boxShadow: '0 8px 16px rgba(38, 52, 59, 0.35)' },
} as const;
export const ScrimColor = 'rgba(38, 52, 59, 0.55)';
