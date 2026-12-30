export const CONDITIONAL_ACCESS_CODE = "AADSTS53003";

export function withConditionalAccessHint(message: string, hint: string): string {
  return message.includes(CONDITIONAL_ACCESS_CODE) ? `${message} ${hint}` : message;
}