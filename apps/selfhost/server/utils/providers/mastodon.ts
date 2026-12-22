import { lookup } from 'node:dns/promises'
import { request as httpsRequest, type RequestOptions } from 'node:https'
import { randomUUID } from 'node:crypto'
import { isIP, type TcpNetConnectOpts } from 'node:net'
import ipaddr from 'ipaddr.js'
import { createError } from 'h3'
import {
  mastodonInstance,
  type MastodonRequest,
} from '../../../../../packages/shared/src/utils/requests/mastodon-api'

export const isPublicMastodonAddress = (address: string) =>
  ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast'

export const mastodonConnectionError = (error: unknown) =>
  createError({
    statusCode: 400,
    statusMessage: (error instanceof Error
      ? error.message
      : 'Mastodon connection failed.'
    )
      .replace(/[^\x20-\x7e]/g, ' ')
      .slice(0, 200),
  })

export const requestMastodon: MastodonRequest = async ({
  url: value,
  method,
  token,
  body,
  file,
}) => {
  const url = new URL(value)
  mastodonInstance(url.origin)
  if (url.username || url.password || url.protocol !== 'https:')
    throw new Error('Invalid Mastodon request URL.')
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  const literalFamily = isIP(hostname)
  const addresses = literalFamily
    ? [{ address: hostname, family: literalFamily }]
    : await lookup(hostname, { all: true, verbatim: true })
  const address = addresses.find(({ address: candidate }) =>
    isPublicMastodonAddress(candidate),
  )
  if (!address)
    throw new Error(
      'The Mastodon instance must resolve to a public IP address.',
    )
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  let payload: Buffer | undefined
  if (file) {
    const boundary = `localcrosspost-${randomUUID()}`
    const mime = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(file.type)
      ? file.type
      : 'application/octet-stream'
    payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="media"\r\nContent-Type: ${mime}\r\n\r\n`,
      ),
      Buffer.from(file.bytes),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`
  } else if (body) {
    payload = Buffer.from(JSON.stringify(body))
    headers['Content-Type'] = 'application/json'
  }
  if (payload) headers['Content-Length'] = String(payload.length)
  return new Promise((resolve, reject) => {
    const options: RequestOptions &
      Pick<TcpNetConnectOpts, 'autoSelectFamily'> = {
      method,
      headers,
      agent: false,
      family: address.family,
      autoSelectFamily: false,
      ...(literalFamily ? {} : { servername: hostname }),
      lookup: (_hostname, _options, callback) =>
        callback(null, address.address, address.family),
    }
    const req = httpsRequest(url, options, (response) => {
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > 1024 * 1024)
          response.destroy(
            new Error('Mastodon returned a response that is too large.'),
          )
        else chunks.push(chunk)
      })
      response.on('error', reject)
      response.on('end', () => {
        const status = response.statusCode || 0
        let data: unknown
        try {
          data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          reject(
            new Error(`Mastodon returned an unreadable response (${status}).`),
          )
          return
        }
        if (status < 200 || status >= 300) {
          const message =
            data &&
            typeof data === 'object' &&
            'error' in data &&
            typeof data.error === 'string'
              ? data.error
              : `Request failed (${status}).`
          reject(new Error(`Mastodon: ${message}`))
          return
        }
        resolve(data)
      })
    })
    req.setTimeout(30000, () =>
      req.destroy(new Error('Mastodon request timed out.')),
    )
    req.on('error', reject)
    req.end(payload)
  })
}
