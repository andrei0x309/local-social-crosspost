import type { IMainStore } from '../types/store'
import { fetchWAuth } from './auth'

const API_BASE = import.meta.env.VITE_YUP_API_BASE

export const FCReq = async (
  fcToken: string,
  endpoint: string,
  options?: any,
) => {
  if (!options) options = {}
  if (!options.headers) options.headers = {}
  if (!options.headers['Content-Type'])
    options.headers['Content-Type'] = 'application/json'
  if (!options.headers.Authorization)
    options.headers.Authorization = `Bearer ${fcToken}`
  return fetch(endpoint, options)
}

export const getFidByToken = async (fcToken: string, base?: string) => {
  try {
    const req = await fetch(`${base ? base : API_BASE}/proxy/farcaster/v2/me`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${fcToken}`,
      },
    })
    if (req.ok) {
      const data = await req.json()
      return data?.result?.user?.fid
    } else {
      return false
    }
  } catch (error) {
    console.error('Failed to retrieve Farcaster FID by token', error)
    return false
  }
}

export const getFidByAddress = async (
  store: IMainStore,
  address: string,
  base?: string,
) => {
  try {
    const req = await fetchWAuth(
      store,
      `${base ? base : API_BASE}/farcaster/hub/get-register-by-address/${address}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      },
    )
    if (req.ok) {
      const data = await req.json()
      return data?.message?.fid
    } else {
      return false
    }
  } catch (error) {
    console.error('Failed to retrieve Farcaster FID by address', error)
    return false
  }
}

export const FCSendCast = async (
  fcToken: string,
  text: string,
  base?: string,
  replayTo: { fid: string; hash: string } | null = null,
): Promise<{
  error: boolean
  message: string
}> => {
  try {
    if (!text) {
      return {
        error: true,
        message: 'Cast cannot be empty',
      }
    }
    const body: {
      text: string
      parent?: {
        hash: string
        fid: string
      }
    } = { text }
    if (replayTo) {
      body.parent = { hash: replayTo.hash, fid: replayTo.fid }
    }
    const req = await fetch(
      `${base ? base : API_BASE}/proxy/farcaster/v2/casts`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fcToken}`,
        },
        body: JSON.stringify(body),
      },
    )
    if (req.ok) {
      return {
        error: false,
        message: 'Cast sent successfully',
      }
    } else {
      return {
        error: true,
        message: `Error sending cast: ${await req.text()}`,
      }
    }
  } catch (e) {
    return {
      error: true,
      message: `Error sending cast: ${String(e)}`,
    }
  }
}
