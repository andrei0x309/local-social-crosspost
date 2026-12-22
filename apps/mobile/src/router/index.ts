import {
  createRouter as createIonicRouter,
  createWebHistory,
} from '@ionic/vue-router'
import type { RouteRecordRaw } from 'vue-router'
import LocalPostingPage from '@/views/LocalPostingPage.vue'

const routes = [
  {
    path: '/',
    component: LocalPostingPage,
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
] as RouteRecordRaw[]

export const IonicRouter = createIonicRouter({
  history: createWebHistory('/'),
  routes,
})
