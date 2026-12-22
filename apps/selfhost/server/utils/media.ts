import type { MultiPartData } from 'h3'
import { createError } from 'h3'
import { Buffer } from 'node:buffer'

export interface UploadedMedia {
  filename: string
  mimeType: string
  data: Buffer
}

export const readPostForm = (parts: MultiPartData[] | undefined) => {
  if (!parts)
    throw createError({
      statusCode: 400,
      statusMessage: 'The post form is empty.',
    })
  const textPart = parts.find((part) => part.name === 'text' && !part.filename)
  const text = textPart?.data.toString('utf8').trim()
  const platforms = parts
    .filter((part) => part.name === 'platforms' && !part.filename)
    .map((part) => part.data.toString('utf8'))
  const files = parts
    .filter(
      (part): part is MultiPartData & { filename: string } =>
        part.name === 'media' && !!part.filename,
    )
    .map((part) => ({
      filename: part.filename,
      mimeType: part.type || 'application/octet-stream',
      data: Buffer.from(part.data),
    }))

  if (!text || text.length > 10000) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Write a post between 1 and 10,000 characters.',
    })
  }
  if (files.length > 10 || files.some(({ data }) => !data.length)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Attach no more than 10 non-empty files.',
    })
  }
  return { text, platforms: [...new Set(platforms)], files }
}
