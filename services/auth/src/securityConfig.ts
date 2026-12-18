const placeholderPattern = /(?:replace[-_ ]?with|change[-_ ]?me|set[-_ ]?me|placeholder)/i;

export function isConfiguredSecret(value: string | undefined): value is string {
  return Boolean(value && value.length >= 32 && !placeholderPattern.test(value));
}

export function isValidAdminPassword(value: string): boolean {
  return value.length >= 8 && value.length <= 128 && !placeholderPattern.test(value);
}
