export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@nuxt/ui', 'nuxt-auth-utils'],
  // Every page is private and depends on the device's time zone, so there is nothing to render on the server.
  ssr: false,
  css: ['~/assets/css/main.css'],
  ui: { fonts: false },
  icon: { clientBundle: { scan: true } },
  // Filled at run time from NUXT_* variables. DATABASE_URL and CRON_SECRET keep the names their providers use.
  runtimeConfig: {
    hevyApiKey: '',
    hevyWebhookSecret: '',
    allowedGithubId: '',
  },
  app: {
    head: {
      title: 'Spotr',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'robots', content: 'noindex' },
        { name: 'apple-mobile-web-app-title', content: 'Spotr' },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/icon-180.png' },
      ],
    },
  },
})
