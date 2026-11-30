export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const languages = ['English', 'Tamil', 'Hindi', 'Kannada', 'Telugu', 'Malayalam', 'Bengali']
export const storyCategories = ['Nature & Gardens', 'Animals & Birds', 'Everyday Life', 'Festivals & Culture', 'Gentle Folk Tales', 'Family-themed Fiction', 'Relaxing Bedtime Stories']
export const activityCategories = ['Flowers', 'Fruits', 'Family', 'Music', 'Everyday objects', 'Gardening', 'Food', 'Festivals']
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export function invalid(field: string): never {
  throw new ApiError(400, `Invalid ${field}.`)
}

export function object(value: unknown, field = 'request body'): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid(field)
  return value as Record<string, unknown>
}

export function uuid(value: unknown, field = 'ID') {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) invalid(field)
  return value.toLowerCase()
}

export function text(body: Record<string, unknown>, key: string, max: number, required = false) {
  const value = body[key] ?? ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid(key)
  return value.trim()
}

export function phoneNumber(body: Record<string, unknown>, key: string, max = 32, required = false) {
  const value = text(body, key, max, required)
  const compact = value.replace(/[ ().-]/g, '')
  const digits = compact.replace(/\D/g, '')
  if (value && (!/^\+?\d+$/.test(compact) || digits.length < 7 || digits.length > 15)) invalid(key)
  return value
}

export function choice(body: Record<string, unknown>, key: string, allowed: readonly string[]) {
  const value = body[key]
  if (typeof value !== 'string' || !allowed.includes(value)) invalid(key)
  return value
}

export function bool(body: Record<string, unknown>, key: string, fallback?: boolean) {
  const value = body[key] ?? fallback
  if (typeof value !== 'boolean') invalid(key)
  return value
}

export function integer(body: Record<string, unknown>, key: string, min: number, max: number) {
  const value = body[key]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) invalid(key)
  return value
}

export function choices(body: Record<string, unknown>, key: string, allowed: readonly string[]) {
  const value = body[key]
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !allowed.includes(item))
    || value.length > allowed.length || new Set(value).size !== value.length) invalid(key)
  return value as string[]
}

export function ids(body: Record<string, unknown>, key: string) {
  const value = body[key]
  if (!Array.isArray(value) || value.length > 500) invalid(key)
  const normalized = value.map(item => uuid(item, key))
  if (new Set(normalized).size !== normalized.length) invalid(key)
  return normalized
}
