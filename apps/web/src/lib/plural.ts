/** "1 reply", "9 replies": a count with the right form of its noun. */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
