import { describe, expect, it } from 'vitest';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../utils/currency';
import {
  formatEventDate,
  formatEventTime,
  localDateTimeInputToIso,
  toEndDateBoundaryIso,
  toStartDateBoundaryIso,
} from '../utils/datetime';

describe('Currency and date conversion utilities', () => {
  it('converts rupees strings to exact integer paise without floating-point precision loss', () => {
    expect(rupeesToPaise('0')).toBe(0);
    expect(rupeesToPaise('499')).toBe(49900);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('1250.5')).toBe(125050);
    expect(rupeesToPaise('-10')).toBeNull();
    expect(rupeesToPaise('10.123')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
  });

  it('formats paise as INR currency and editable rupee input strings', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(49900)).toBe('₹499');
    expect(formatINR(150000)).toBe('₹1,500');
    expect(formatINR(49950)).toBe('₹499.50');

    expect(paiseToRupeesInput(49900)).toBe('499');
    expect(paiseToRupeesInput(49950)).toBe('499.50');
  });

  it('converts date filter boundaries to timezone-aware ISO timestamps', () => {
    const startIso = toStartDateBoundaryIso('2026-12-25');
    const endIso = toEndDateBoundaryIso('2026-12-25');

    expect(startIso).toMatch(/Z$/);
    expect(endIso).toMatch(/Z$/);
    expect(startIso! < endIso!).toBe(true);
    expect(toStartDateBoundaryIso('invalid')).toBeNull();
  });

  it('converts local datetime inputs to ISO UTC strings and formats event dates/times', () => {
    const iso = localDateTimeInputToIso('2026-12-25T18:30');
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(localDateTimeInputToIso('')).toBeNull();

    expect(formatEventDate('2026-12-25T18:30:00.000Z').length).toBeGreaterThan(0);
    expect(formatEventTime('2026-12-25T18:30:00.000Z').length).toBeGreaterThan(0);
  });
});
