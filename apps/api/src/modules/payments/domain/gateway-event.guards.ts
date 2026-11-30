import type { Data } from './gateway-event.types.js';

export const isRecord = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isTextList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
