export const WELLNESS_REFERENCES = {
  1: "Bull FC, et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. Br J Sports Med, 2020.",
  2: "Thomas DT, Erdman KA, Burke LM. Nutrition and Athletic Performance (posicionamiento conjunto ACSM, Academy of Nutrition and Dietetics y Dietitians of Canada). Med Sci Sports Exerc, 2016.",
  3: "Collins J, et al. UEFA expert group statement on nutrition in elite football. Br J Sports Med, 2021.",
  4: "Maughan RJ, et al. IOC consensus statement: dietary supplements and the high-performance athlete. Br J Sports Med, 2018.",
  5: "Sawka MN, et al. ACSM position stand: Exercise and fluid replacement. Med Sci Sports Exerc, 2007.",
  6: "Soligard T, et al. Comprehensive warm-up programme to prevent injuries in young female footballers (FIFA 11+). BMJ, 2008.",
  7: "Hirshkowitz M, et al. National Sleep Foundation's sleep time duration recommendations. Sleep Health, 2015.",
} as const;

export const WELLNESS_CATEGORIES = {
  training: "Entrenamiento", nutrition: "Alimentación", hydration: "Hidratación",
  recovery: "Recuperación", sleep: "Sueño",
} as const;
export const WELLNESS_POSITIONS = ["POR", "DEF", "MED", "DEL"] as const;

export interface WellnessPiece {
  category: string;
  day_from: number;
  day_to: number;
  audience: string;
  positions: readonly string[] | null;
  is_active: boolean;
}

interface WellnessMatch {
  date: string;
  position?: string | null;
}

const DAY_MS = 86_400_000;

/** Fechas de calendario YYYY-MM-DD, ya convertidas a la zona local del jugador. */
export function buildWeeklyPlan<T extends WellnessPiece>({ today, matches, position, content }: {
  today: string;
  matches: readonly WellnessMatch[];
  position: string | null;
  content: readonly T[];
}) {
  const start = Date.parse(today);
  const schedule = matches.map((match) => ({ ...match, time: Date.parse(match.date) }))
    .filter((match) => match.time >= start - 2 * DAY_MS && match.time <= start + 11 * DAY_MS)
    .sort((a, b) => a.time - b.time);
  const adultContent = content.filter((piece) => piece.audience === "adult" && piece.is_active);

  return Array.from({ length: 7 }, (_, index) => {
    const time = start + index * DAY_MS;
    const nextIndex = schedule.findIndex((match) => match.time >= time);
    const next = schedule[nextIndex];
    const previous = nextIndex === -1 ? schedule.at(-1) : schedule[nextIndex - 1];
    const since = previous ? (time - previous.time) / DAY_MS : Infinity;
    const until = next ? (next.time - time) / DAY_MS : Infinity;
    const congested = since > 0 && until > 0 && since + until <= 3;
    // Un partido el mismo día sigue siendo MD. Entre partidos manda MD+1.
    const usePrevious = until !== 0 && (since === 1 || congested || since < until);
    const offset = usePrevious ? since : next ? -until : null;
    const recovery = usePrevious && (since === 1 || congested);
    const matchPosition = (usePrevious ? previous : next)?.position;
    const inContentWindow = offset !== null && offset >= -5 && offset <= 2;
    const dayPosition = (inContentWindow ? matchPosition : null) ?? position;
    // El material de mantenimiento ocupa la franja lejana al partido (MD-5).
    const contentOffset = inContentWindow ? offset : -5;
    const pieces = adultContent.filter((piece) =>
      contentOffset >= piece.day_from && contentOffset <= piece.day_to &&
      (piece.positions === null || (dayPosition !== null && piece.positions.includes(dayPosition))) &&
      (!recovery || piece.category !== "training"),
    );
    return {
      date: new Date(time).toISOString().slice(0, 10),
      offset,
      label: offset === null ? "Mantenimiento" : offset === 0 ? "MD" : `MD${offset > 0 ? "+" : ""}${offset}`,
      pieces: Object.fromEntries(Object.keys(WELLNESS_CATEGORIES)
        .map((category) => [category, pieces.filter((piece) => piece.category === category)])) as Record<keyof typeof WELLNESS_CATEGORIES, T[]>,
    };
  });
}
