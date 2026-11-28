export function normalizeSupabaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function isValidSupabaseUrl(value: string): boolean {
  return /^https:\/\/[^\s]+\.supabase\.co$/i.test(normalizeSupabaseUrl(value));
}
