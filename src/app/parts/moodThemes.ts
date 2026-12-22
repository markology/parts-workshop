export type MoodKey =
  | "sunlit"
  | "coral"
  | "electric"
  | "twilight"
  | "blossom"
  | "ember"
  | "storm"
  | "meadow";

export type MoodTheme = {
  label: string;
  frame: string;
  glow: string;
  skyTop: string;
  skyBottom: string;
  accent: string;
  highlight: string;
  badgeBg: string;
  badgeText: string;
};

export const MOOD_KEYS: MoodKey[] = [
  "sunlit",
  "coral",
  "electric",
  "twilight",
  "blossom",
  "ember",
  "storm",
  "meadow",
];

export const MOOD_THEME: Record<MoodKey, MoodTheme> = {
  sunlit: {
    label: "Sunlit Gold",
    frame: "#D99B26",
    glow: "rgba(217, 155, 38, 0.30)",
    skyTop: "#FFF3C4",
    skyBottom: "#F6C86E",
    accent: "#B86E12",
    highlight: "#FFFDF5",
    badgeBg: "rgba(217, 155, 38, 0.14)",
    badgeText: "#9E640C",
  },
  coral: {
    label: "Warm Coral",
    frame: "#E06348",
    glow: "rgba(224, 99, 72, 0.30)",
    skyTop: "#FFE4DA",
    skyBottom: "#F7A086",
    accent: "#B63A22",
    highlight: "#FFF8F5",
    badgeBg: "rgba(224, 99, 72, 0.14)",
    badgeText: "#A83820",
  },
  electric: {
    label: "Electric Violet",
    frame: "#8B5CF6",
    glow: "rgba(139, 92, 246, 0.32)",
    skyTop: "#EDE9FE",
    skyBottom: "#B794F6",
    accent: "#5B21B6",
    highlight: "#FBF9FF",
    badgeBg: "rgba(139, 92, 246, 0.14)",
    badgeText: "#6D28D9",
  },
  twilight: {
    label: "Starry Indigo",
    frame: "#4F6BD8",
    glow: "rgba(79, 107, 216, 0.30)",
    skyTop: "#DCE7FF",
    skyBottom: "#8CA6F2",
    accent: "#283E9B",
    highlight: "#F7FAFF",
    badgeBg: "rgba(79, 107, 216, 0.14)",
    badgeText: "#364FB3",
  },
  blossom: {
    label: "Rose Blossom",
    frame: "#D95D89",
    glow: "rgba(217, 93, 137, 0.30)",
    skyTop: "#FFE4EE",
    skyBottom: "#F49CBC",
    accent: "#A62B5A",
    highlight: "#FFF7FA",
    badgeBg: "rgba(217, 93, 137, 0.14)",
    badgeText: "#A32D5A",
  },
  ember: {
    label: "Bright Ember",
    frame: "#EA580C",
    glow: "rgba(234, 88, 12, 0.32)",
    skyTop: "#FFEDD5",
    skyBottom: "#FB923C",
    accent: "#9A3412",
    highlight: "#FFF9F2",
    badgeBg: "rgba(234, 88, 12, 0.14)",
    badgeText: "#B43D0A",
  },
  storm: {
    label: "Ocean Mist",
    frame: "#0E94A3",
    glow: "rgba(14, 148, 163, 0.28)",
    skyTop: "#D5F5F6",
    skyBottom: "#67C8D4",
    accent: "#0D5C66",
    highlight: "#F4FEFF",
    badgeBg: "rgba(14, 148, 163, 0.14)",
    badgeText: "#0B6E7A",
  },
  meadow: {
    label: "Open Meadow",
    frame: "#2E9E6B",
    glow: "rgba(46, 158, 107, 0.30)",
    skyTop: "#DCFCE7",
    skyBottom: "#74D4A4",
    accent: "#166534",
    highlight: "#F5FFF8",
    badgeBg: "rgba(46, 158, 107, 0.14)",
    badgeText: "#1B7A4E",
  },
};

const LEGACY_MOOD_MAP: Record<string, MoodKey> = {
  sunlit: "sunlit",
  sunrise: "sunlit",
  honey: "sunlit",
  lemon: "sunlit",
  peach: "coral",
  coral: "coral",
  electric: "electric",
  lilac: "electric",
  twilight: "twilight",
  sky: "twilight",
  blossom: "blossom",
  berry: "blossom",
  ember: "ember",
  storm: "storm",
  mint: "storm",
  meadow: "meadow",
};

function hashString(value: string): number {
  let hash = 0;
  for (const char of value) {
    hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  }
  return hash;
}

export function resolveMoodKey(
  partId: string,
  moodTheme?: string,
  role?: string
): MoodKey {
  const mapped = moodTheme ? LEGACY_MOOD_MAP[moodTheme.trim().toLowerCase()] : undefined;
  if (mapped) return mapped;
  const seed = `${partId}::${(role || "custom").toLowerCase()}`;
  const mixed = hashString(seed) ^ hashString(partId.split("").reverse().join(""));
  return MOOD_KEYS[mixed % MOOD_KEYS.length] ?? "sunlit";
}

export function moodThemeFor(
  partId: string,
  moodTheme?: string,
  role?: string
): MoodTheme & { key: MoodKey } {
  const key = resolveMoodKey(partId, moodTheme, role);
  return { key, ...MOOD_THEME[key] };
}

export function partImageSrc(entry: {
  imageUrl?: string;
  image?: string;
}): string | undefined {
  const value = entry.imageUrl || entry.image;
  return value?.trim() ? value : undefined;
}

export function partRoleLabel(entry: {
  partType?: string;
  customPartType?: string;
}): string {
  if (entry.partType === "custom" && entry.customPartType) {
    return entry.customPartType;
  }
  return entry.partType || "custom";
}
