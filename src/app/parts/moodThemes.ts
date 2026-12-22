export type MoodTheme = {
  id: string;
  label: string;
  surface: string;
  ink: string;
};

export const MOOD_THEMES: MoodTheme[] = [
  {
    id: "sunrise",
    label: "Sunrise",
    surface: "linear-gradient(160deg, #ffe08a 0%, #ffb38a 48%, #ff8fab 100%)",
    ink: "#7a3b12",
  },
  {
    id: "meadow",
    label: "Meadow",
    surface: "linear-gradient(160deg, #d9f99d 0%, #86efac 52%, #5eead4 100%)",
    ink: "#14532d",
  },
  {
    id: "berry",
    label: "Berry",
    surface: "linear-gradient(160deg, #fbcfe8 0%, #f9a8d4 46%, #c4b5fd 100%)",
    ink: "#831843",
  },
  {
    id: "sky",
    label: "Sky",
    surface: "linear-gradient(160deg, #bae6fd 0%, #7dd3fc 50%, #a5b4fc 100%)",
    ink: "#1e3a8a",
  },
  {
    id: "honey",
    label: "Honey",
    surface: "linear-gradient(160deg, #fde68a 0%, #fcd34d 50%, #fdba74 100%)",
    ink: "#78350f",
  },
  {
    id: "coral",
    label: "Coral",
    surface: "linear-gradient(160deg, #fecaca 0%, #fda4af 48%, #fdba74 100%)",
    ink: "#9f1239",
  },
  {
    id: "lilac",
    label: "Lilac",
    surface: "linear-gradient(160deg, #e9d5ff 0%, #d8b4fe 50%, #fbcfe8 100%)",
    ink: "#6b21a8",
  },
  {
    id: "mint",
    label: "Mint",
    surface: "linear-gradient(160deg, #ccfbf1 0%, #99f6e4 50%, #a7f3d0 100%)",
    ink: "#115e59",
  },
  {
    id: "peach",
    label: "Peach",
    surface: "linear-gradient(160deg, #ffedd5 0%, #fed7aa 50%, #fecdd3 100%)",
    ink: "#9a3412",
  },
  {
    id: "lemon",
    label: "Lemon",
    surface: "linear-gradient(160deg, #fef9c3 0%, #fde047 52%, #bef264 100%)",
    ink: "#3f6212",
  },
];

export function moodThemeFor(
  partId: string,
  moodTheme?: string
): MoodTheme {
  const chosen = MOOD_THEMES.find((theme) => theme.id === moodTheme);
  if (chosen) return chosen;
  let hash = 0;
  for (const char of partId) {
    hash = (hash + char.charCodeAt(0) * 17) % MOOD_THEMES.length;
  }
  return MOOD_THEMES[hash] ?? MOOD_THEMES[0]!;
}

export function partImageSrc(entry: {
  imageUrl?: string;
  image?: string;
}): string | undefined {
  const value = entry.imageUrl || entry.image;
  return value?.trim() ? value : undefined;
}
