// Centralized theme tokens from /app/design_guidelines.json
export const colors = {
  surface: '#FFFFFF',
  onSurface: '#111413',
  surfaceSecondary: '#F4F5F4',
  onSurfaceSecondary: '#49504C',
  surfaceTertiary: '#EAECEA',
  onSurfaceTertiary: '#68706B',
  surfaceInverse: '#181C1A',
  onSurfaceInverse: '#FFFFFF',
  brand: '#1E4D3B',
  brandPrimary: '#1E4D3B',
  onBrandPrimary: '#FFFFFF',
  brandSecondary: '#2E6B53',
  onBrandSecondary: '#FFFFFF',
  brandTertiary: '#E3ECE7',
  onBrandTertiary: '#14382A',
  success: '#276E4B',
  warning: '#A0711C',
  error: '#962D24',
  info: '#2E6B53',
  border: '#EAECEA',
  borderStrong: '#C8CDC9',
  divider: '#F4F5F4',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const radius = {
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
};

export const typography = {
  display: { fontSize: 32, fontWeight: '600' as const, color: colors.onSurface },
  h1: { fontSize: 28, fontWeight: '600' as const, color: colors.onSurface },
  h2: { fontSize: 22, fontWeight: '600' as const, color: colors.onSurface },
  h3: { fontSize: 18, fontWeight: '600' as const, color: colors.onSurface },
  body: { fontSize: 15, fontWeight: '400' as const, color: colors.onSurface },
  caption: { fontSize: 12, fontWeight: '500' as const, color: colors.onSurfaceSecondary },
  label: { fontSize: 13, fontWeight: '500' as const, color: colors.onSurfaceSecondary },
};

export const API = (process.env.EXPO_PUBLIC_BACKEND_URL || '') + '/api';
