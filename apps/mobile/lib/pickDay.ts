/** 달력이 없는 곳에서는 전날·다음 날 단추로 옮긴다. */
export const pickDay: ((title: string, value: string) => Promise<string | null>) | null = null;
