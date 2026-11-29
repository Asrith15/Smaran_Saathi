import { randomUUID } from 'node:crypto'
import { ApiError, choice, object } from './api-validation.ts'

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
const maxBytes = 5 * 1024 * 1024

export function photoColumns(value: unknown) {
  if (value === null) return { image_bytes: null, image_type: null, image_version: null }
  const image = object(value, 'image')
  const kind = choice(image, 'type', photoTypes)
  const encoded = image.base64
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new ApiError(400, 'Choose a valid image up to 5 MB.')
  }
  const bytes = Buffer.from(encoded, 'base64')
  const valid = kind === 'image/jpeg' ? bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : kind === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (!valid || bytes.length > maxBytes) throw new ApiError(400, 'Choose a JPEG, PNG or WebP image up to 5 MB.')
  return { image_bytes: bytes, image_type: kind, image_version: randomUUID() }
}
