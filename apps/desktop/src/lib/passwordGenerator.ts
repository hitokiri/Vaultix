export type GeneratorOptions = {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
};

export const GENERATOR_OPTIONS_KEY = "vaultix.passwordGenerator";
export const GENERATOR_LENGTH_MIN = 8;
export const GENERATOR_LENGTH_MAX = 64;

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
  length: 24,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
};

const UPPER_CASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER_CASE = "abcdefghijklmnopqrstuvwxyz";
const DIGITS = "0123456789";
const SYMBOLS = "!@#$%^&*()_+-=";
const AMBIGUOUS_CHARS = "0O1lI|'\"`";

function clampLength(length: number): number {
  if (!Number.isFinite(length)) return GENERATOR_LENGTH_MIN;
  return Math.min(GENERATOR_LENGTH_MAX, Math.max(GENERATOR_LENGTH_MIN, Math.round(length)));
}

function booleanOption(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function readGeneratorOptions(): GeneratorOptions {
  if (typeof localStorage === "undefined") return DEFAULT_GENERATOR_OPTIONS;
  const raw = localStorage.getItem(GENERATOR_OPTIONS_KEY);
  if (raw === null) return DEFAULT_GENERATOR_OPTIONS;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return DEFAULT_GENERATOR_OPTIONS;
    }
    const record = parsed as Record<string, unknown>;
    return {
      length: typeof record.length === "number" ? clampLength(record.length) : DEFAULT_GENERATOR_OPTIONS.length,
      upper: booleanOption(record.upper, DEFAULT_GENERATOR_OPTIONS.upper),
      lower: booleanOption(record.lower, DEFAULT_GENERATOR_OPTIONS.lower),
      digits: booleanOption(record.digits, DEFAULT_GENERATOR_OPTIONS.digits),
      symbols: booleanOption(record.symbols, DEFAULT_GENERATOR_OPTIONS.symbols),
      avoidAmbiguous: booleanOption(record.avoidAmbiguous, DEFAULT_GENERATOR_OPTIONS.avoidAmbiguous),
    };
  } catch {
    return DEFAULT_GENERATOR_OPTIONS;
  }
}

export function writeGeneratorOptions(options: GeneratorOptions): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(GENERATOR_OPTIONS_KEY, JSON.stringify(options));
}

function withoutAmbiguous(set: string): string {
  return [...set].filter((char) => !AMBIGUOUS_CHARS.includes(char)).join("");
}

function classSets(options: GeneratorOptions): string[] {
  const raw: string[] = [];
  if (options.upper) raw.push(UPPER_CASE);
  if (options.lower) raw.push(LOWER_CASE);
  if (options.digits) raw.push(DIGITS);
  if (options.symbols) raw.push(SYMBOLS);
  const sets = (options.avoidAmbiguous ? raw.map(withoutAmbiguous) : raw).filter((set) => set.length > 0);
  return sets.length > 0 ? sets : [LOWER_CASE];
}

function randomIndex(max: number): number {
  const limit = Math.floor(256 / max) * max;
  const bytes = new Uint8Array(1);
  let byte = 0;
  do {
    crypto.getRandomValues(bytes);
    byte = bytes[0];
  } while (byte >= limit);
  return byte % max;
}

export function generatePassword(options: GeneratorOptions): string {
  const sets = classSets(options);
  const alphabet = sets.join("");
  const chars = sets.map((set) => set[randomIndex(set.length)]);
  while (chars.length < clampLength(options.length)) {
    chars.push(alphabet[randomIndex(alphabet.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}