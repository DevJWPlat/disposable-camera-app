import { loadAccount } from './useAccount.js'

// Pages at app.<domain>. Pages marked auth need a signed-in account.
export const accountRoutes = [
  { path: '/founder', name: 'account-founder', component: () => import('./FounderDashboard.vue'), meta: { auth: true } },
  { path: '/', name: 'account-events', component: () => import('./AccountEvents.vue'), meta: { auth: true } },
  { path: '/events/new', name: 'account-new', component: () => import('./AccountNew.vue'), meta: { auth: true } },
  { path: '/events/:slug', name: 'account-event', component: () => import('./AccountEvent.vue'), meta: { auth: true } },
  { path: '/sign-in', name: 'account-sign-in', component: () => import('./AccountSignIn.vue') },
  { path: '/auth', name: 'account-auth', component: () => import('./AccountAuth.vue') },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

export async function accountGuard(to) {
  if (!to.meta.auth) return true
  const account = await loadAccount()
  if (account) return true
  return { name: 'account-sign-in', query: to.fullPath === '/' ? {} : { next: to.fullPath } }
}
