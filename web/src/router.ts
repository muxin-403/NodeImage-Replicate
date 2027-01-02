import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import MainView from '@/views/MainView.vue'
import AboutView from '@/views/AboutView.vue'
import PrivacyView from '@/views/PrivacyView.vue'
import NotFoundView from '@/views/NotFoundView.vue'

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    { path: '/', name: 'home', component: MainView },
    { path: '/history', redirect: { path: '/', query: { view: 'history' } } },
    { path: '/api', redirect: { path: '/', query: { view: 'api' } } },
    { path: '/settings', redirect: '/admin' },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/AdminView.vue'),
      meta: { requiresAuth: true, requiresAdmin: true, layout: 'admin' },
    },
    { path: '/about', name: 'about', component: AboutView },
    { path: '/privacy', name: 'privacy', component: PrivacyView },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.ensure()
  const protectedMainView = to.name === 'home'
    && (to.query.view === 'history' || to.query.view === 'api')
  if ((to.meta.requiresAuth || protectedMainView) && !auth.user) {
    return {
      name: 'home',
      query: { auth: 'login', redirect: to.fullPath },
    }
  }
  if (to.meta.requiresAdmin && !auth.isAdmin) {
    return { name: 'home' }
  }
  return true
})
