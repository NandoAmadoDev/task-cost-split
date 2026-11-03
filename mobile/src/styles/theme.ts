export const theme = {
  colors: {
    // Cores principais
    primary: "#1FAD66",
    primaryLight: "#36C77B",
    primaryDark: "#16834C",

    // Fundos
    background: "#09090B",
    surface: "#18181B",
    surfaceSecondary: "#27272A",
    input: "#18181B",

    // Textos
    text: "#FAFAFA",
    textSecondary: "#A1A1AA",
    textMuted: "#71717A",
    placeholder: "#71717A",

    // Bordas
    border: "#27272A",
    borderLight: "#3F3F46",

    // Situações
    success: "#22C55E",
    warning: "#F59E0B",
    danger: "#EF4444",
    info: "#3B82F6",

    // Outras
    white: "#FFFFFF",
    black: "#000000",
    transparent: "transparent",
  },

  fontSizes: {
    xs: 10,
    sm: 12,
    md: 14,
    base: 16,
    lg: 18,
    xl: 20,
    xxl: 24,
    title: 28,
    heading: 32,
  },

  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    base: 16,
    lg: 20,
    xl: 24,
    xxl: 32,
    xxxl: 40,
  },

  borderRadius: {
    sm: 4,
    md: 8,
    lg: 12,
    xl: 16,
    xxl: 24,
    full: 999,
  },
} as const;
