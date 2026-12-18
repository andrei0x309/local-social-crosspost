export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  devServer: {
    port: 4566
  },
  vite: {
    server: {
      allowedHosts: [
        'tun-4566.flashsoft.eu'
      ]
    }
  },
  colorMode: {
    preference: 'light',
    fallback: 'light',
    classSuffix: ''
  },
  app: {
    head: {
      title: 'LocalCrosspost',
      link: [
        { rel: 'icon', type: 'image/png', href: '/favicon.png' },
        { rel: 'apple-touch-icon', href: '/favicon.png' }
      ]
    }
  },
  modules: ['@nuxt/ui'],
  features: {
    inlineStyles: true
  },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {
      walletConnectProjectId: '01b0d25c8cc4d83850d75363337c29a2'
    }
  },
  nitro: {
    preset: 'node-server'
  },
  typescript: {
    strict: true
  }
})