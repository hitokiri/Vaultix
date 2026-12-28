export type StrengthLevel = "weak" | "fair" | "strong" | "excellent";

/** Heurística simple de fuerza: diversidad de clases de caracteres + longitud. */
export function passwordStrength(value: string): StrengthLevel {
  if (!value) return "weak";

  let classes = 0;
  const noSpace = value.replace(/\s/g, "");
  if (/[a-z]/.test(value)) classes += 1;
  if (/[A-Z]/.test(value)) classes += 1;
  if (/\d/.test(value)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(noSpace)) classes += 1;

  const lengthScore = value.length >= 20 ? 3 : value.length >= 14 ? 2 : value.length >= 10 ? 1 : 0;
  const score = classes + lengthScore;

  if (value.length < 8 || classes <= 1) return "weak";
  if (score <= 5) return "fair";
  if (score <= 6) return "strong";
  return "excellent";
}

export const STRENGTH_CLASS: Record<StrengthLevel, string> = {
  weak: "strength-weak",
  fair: "strength-fair",
  strong: "strength-strong",
  excellent: "strength-excellent",
};