/* The four seasons. The world has a day counter; every `seasonDays` days the season moves on. A season changes the
   colour of grass and leaves (the atlas tiles are repainted, see applySeasonToAtlas), tints the light and brings
   weather: rain in spring, snow in winter. */

export type Season = "spring" | "summer" | "autumn" | "winter";
export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];

export function seasonForDay(day: number, daysPerSeason: number): Season {
  return SEASONS[Math.floor(Math.max(0, day) / Math.max(1, daysPerSeason)) % 4];
}

/** colour multiplier for the whole picture */
export const SEASON_TINT: Record<Season, [number, number, number]> = {
  spring: [1.0, 1.03, 1.0],
  summer: [1.04, 1.02, 0.97],
  autumn: [1.06, 0.94, 0.8],
  winter: [0.9, 0.97, 1.1],
};

export const SEASON_NAME: Record<Season, { pl: string; en: string; icon: string }> = {
  spring: { pl: "Wiosna", en: "Spring", icon: "🌱" },
  summer: { pl: "Lato", en: "Summer", icon: "☀" },
  autumn: { pl: "Jesień", en: "Autumn", icon: "🍂" },
  winter: { pl: "Zima", en: "Winter", icon: "❄" },
};
