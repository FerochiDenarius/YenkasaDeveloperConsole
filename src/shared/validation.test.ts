import { describe, expect, it } from 'vitest';
import { isValidSupabaseUrl, normalizeSupabaseUrl } from './validation';

describe('Supabase configuration validation', () => {
  it('normalizes a project URL without changing the host', () => {
    expect(normalizeSupabaseUrl('  https://demo.supabase.co///  ')).toBe('https://demo.supabase.co');
  });

  it('accepts a Supabase project URL and rejects unsafe values', () => {
    expect(isValidSupabaseUrl('https://demo.supabase.co')).toBe(true);
    expect(isValidSupabaseUrl('http://demo.supabase.co')).toBe(false);
    expect(isValidSupabaseUrl('https://demo.example.com')).toBe(false);
  });
});
