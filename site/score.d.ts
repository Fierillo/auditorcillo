type ScoreLike = { parts: Partial<Record<string, number>>; alerts: readonly string[]; cap?: number };
export declare function scoreTen(points: number | null | undefined, max: number | null | undefined): number | null;
export declare function scorePoints(score: ScoreLike): number;
export declare function scoreTotal(score: ScoreLike, weights: Partial<Record<string, number>>): number;
