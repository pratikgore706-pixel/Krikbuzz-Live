import { api } from './api';
import { get } from './store';

const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const worker = async () => (await navigator.serviceWorker.getRegistration()) ?? null;

/** null means this browser cannot do it. */
export async function alertsOn(): Promise<boolean | null> {
  if (!can()) return null;
  const w = await worker();
  if (!w) return null;
  return !!(await w.pushManager.getSubscription());
}
export async function turnAlerts(on: boolean): Promise<boolean> {
  const w = await worker();
  if (!w) throw new Error('Alerts need the installed app or a secure page.');
  const old = await w.pushManager.getSubscription();
  if (!on) {
    if (old) { await api(`/matches/${get().matchId}/push`, { endpoint: old.endpoint }, 'DELETE').catch(() => {}); await old.unsubscribe(); }
    return false;
  }
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this site in your browser settings.');
  const { publicKey } = await api('/push/key');
  const sub = old ?? (await w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }).catch(() => { throw new Error('This browser could not reach its alert service. Try again later.'); }));
  await api(`/matches/${get().matchId}/push`, sub.toJSON());
  return true;
}
