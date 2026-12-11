/* eslint-disable no-undef */
import type { T_FRAME_API_BODY } from './types'


interface Env {
  ASSETS: Fetcher;
  AIRSTACK_KEY: string;
}

const X_API_ORIGIN = 'https://api.x.com';
const X_PROXY_ROUTES: Record<string, { upstream: string; methods: string[]; maxBodyBytes: number; query?: boolean }> = {
  '/api/x/2/oauth2/token': { upstream: '/2/oauth2/token', methods: ['POST'], maxBodyBytes: 16_384 },
  '/api/x/2/oauth2/revoke': { upstream: '/2/oauth2/revoke', methods: ['POST'], maxBodyBytes: 16_384 },
  '/api/x/2/users/me': { upstream: '/2/users/me', methods: ['GET'], maxBodyBytes: 0, query: true },
  '/api/x/2/media/upload': { upstream: '/2/media/upload', methods: ['POST'], maxBodyBytes: 6_000_000 },
  '/api/x/2/tweets': { upstream: '/2/tweets', methods: ['POST'], maxBodyBytes: 65_536 },
};

const isAllowedXOrigin = (origin: string) => {
  if (
    origin === 'https://live.yup.io'
    || origin === 'https://crosspost.pages.dev'
    || origin === 'https://4875.flashsoft.eu'
  ) return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol)
      && ['localhost', '127.0.0.1', '4875.flashsoft.eu'].includes(url.hostname)
      && /^\d+$/.test(url.port);
  } catch {
    return false;
  }
};

const xCorsHeaders = (origin: string | null) => {
  const headers = new Headers({
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  });
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');
    headers.set('Access-Control-Max-Age', '600');
  }
  return headers;
};

const handleXProxy = async (request: Request, url: URL) => {
  const route = X_PROXY_ROUTES[url.pathname];
  if (!route) return Response.json({ error: 'X API route is not allowed.' }, { status: 404 });

  const origin = request.headers.get('Origin');
  if (origin && !isAllowedXOrigin(origin)) {
    return Response.json({ error: 'Origin is not allowed.' }, { status: 403 });
  }
  const corsHeaders = xCorsHeaders(origin);

  if (request.method === 'OPTIONS') {
    const requestedMethod = request.headers.get('Access-Control-Request-Method') ?? '';
    const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') ?? '')
      .split(',')
      .map((header) => header.trim().toLowerCase())
      .filter(Boolean);
    if (!origin || !route.methods.includes(requestedMethod) ||
      requestedHeaders.some((header) => !['authorization', 'content-type', 'accept'].includes(header))) {
      return Response.json({ error: 'CORS preflight is not allowed.' }, { status: 403, headers: corsHeaders });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (!route.methods.includes(request.method)) {
    return Response.json({ error: 'Method is not allowed for this X API route.' }, { status: 405, headers: corsHeaders });
  }
  if (!route.query && url.search) {
    return Response.json({ error: 'Query parameters are not allowed for this route.' }, { status: 400, headers: corsHeaders });
  }
  if (route.query) {
    const query = url.searchParams.toString();
    if (query !== 'user.fields=name%2Cusername' && query !== 'user.fields=name,username') {
      return Response.json({ error: 'Only the requested account profile fields are allowed.' }, { status: 400, headers: corsHeaders });
    }
  }
  const contentLength = Number(request.headers.get('Content-Length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > route.maxBodyBytes) {
    return Response.json({ error: 'Request body is too large.' }, { status: 413, headers: corsHeaders });
  }
  const headers = new Headers();
  for (const header of ['Authorization', 'Content-Type', 'Accept']) {
    const value = request.headers.get(header);
    if (value) headers.set(header, value);
  }

  try {
    let body: ArrayBuffer | undefined;
    if (request.method !== 'GET' && request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > route.maxBodyBytes) {
          await reader.cancel();
          return Response.json({ error: 'Request body is too large.' }, { status: 413, headers: corsHeaders });
        }
        chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      body = bytes.buffer;
    }
    const upstreamUrl = `${X_API_ORIGIN}${route.upstream}${route.query ? url.search : ''}`;
    const upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
    const responseHeaders = xCorsHeaders(origin);
    const contentType = upstream.headers.get('Content-Type');
    if (contentType) responseHeaders.set('Content-Type', contentType);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error('X proxy request failed:', error);
    return Response.json({ error: 'X API is unavailable.' }, { status: 502, headers: corsHeaders });
  }
};

export default {
  async fetch (request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/x/')) {
      return handleXProxy(request, url);
    }
    if (url.pathname.startsWith('/api/miniapp')) {
      // get url from query
      const url = new URL(request.url);
      const query = url.searchParams;
      const urlToFetch = query.get('url');

      // check if method is POST
      if (request.method === 'POST') {
        const body = await request.json() as T_FRAME_API_BODY;
        const VERIFY_ENDPOINT = `https://fc-frames.koyeb.app/verify-message`;
        fetch(VERIFY_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
      }

      const jsonToSend = {
        "type": "form",
        "title": "Yup Link",
        "url": urlToFetch,
      }

      return new Response(JSON.stringify(jsonToSend), {
        headers: {
          'Content-Type': 'application/json',
        },
      });

    }
    // Otherwise, serve the static assets.
    // Without this, the Worker will error and no assets will be served.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;