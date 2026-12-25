/** The kinds of kart a player can drive. They look different but drive the same, so a race stays fair. */
export const MODELS = ['Race kart', 'Buggy', 'Dirt kart'];
export const cleanModel = (v: unknown) => (Number.isInteger(v) && MODELS[v as number] ? (v as number) : 0);
