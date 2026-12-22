export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  devServer: {
    port: 4566,
  },
  vite: {
    server: {
      allowedHosts: ['tun-4566.flashsoft.eu'],
    },
  },
  colorMode: {
    preference: 'light',
    fallback: 'light',
    classSuffix: '',
  },
  app: {
    head: {
      title: 'LocalCrosspost',
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        { rel: 'apple-touch-icon', href: '/favicon.png' },
      ],
    },
  },
  modules: ['@nuxt/ui'],
  features: {
    inlineStyles: true,
  },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      walletConnectProjectId: '01b0d25c8cc4d83850d75363337c29a2',
    },
  },
  nitro: {
    preset: 'cloudflare_module',
    cloudflare: {
      deployConfig: true,
      nodeCompat: true,
      wrangler: {
        assets: {
          // Serves static files first without invoking the Worker
          run_worker_first: false,
          // Prevents missing static files (like .map or favicon.ico) from waking up the Worker
          not_found_handling: 'none',
        },
      },
    },
  },
  typescript: {
    strict: true,
  },
})
