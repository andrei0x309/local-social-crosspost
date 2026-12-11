import { createRouter, createWebHistory } from 'vue-router'
import CrossPostHome from '@/pages/crosspost-home.vue'

const routes = [
  {
    path: '/',
    name: 'CrossPostHome',
    component: CrossPostHome,
    alias: ['/index.html'],
  },
  {
    path: '/oauth/twitter/callback',
    name: 'TwitterOAuthCallback',
    component: () => import('@/pages/twitter-oauth-callback.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior() {
    return { top: 0, left: 0 }
  }
})

export { routes, router }
