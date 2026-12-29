/* Phone alerts, page side (Amarok Car and Amarok Spa). AmkAlertes({ sw, scope, api }) → { state, on, off, others } */
window.AmkAlertes = ({ sw, scope, api }) => {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const mine = async () => { const r = await navigator.serviceWorker.getRegistration(scope); return r ? r.pushManager.getSubscription() : null; };
  const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const same = (a, b) => { const x = new Uint8Array(a || []); return x.length === b.length && b.every((v, i) => v === x[i]); };
  const stop = m => { throw new Error(m); };
  return {
    n: 0,
    // 'on', 'off', 'ios' = first add the page to the home screen, 'no' = this browser cannot, 'denied' = refused in the browser
    async state() {
      if (!can) return ios && !app ? 'ios' : 'no';
      if (Notification.permission === 'denied') return 'denied';
      const s = Notification.permission === 'granted' ? await mine() : null, j = await api('POST', { op: 'have', ep: s ? s.endpoint : '' });
      this.n = j.n; return s && j.on ? 'on' : 'off';
    },
    async on() {
      const p = await Notification.requestPermission();
      if (p !== 'granted') stop(p === 'denied' ? 'Les notifications sont bloquées. Autorisez-les pour ce site dans les réglages du téléphone, puis réessayez.' : 'Touchez « Autoriser » quand le téléphone pose la question.');
      await navigator.serviceWorker.register(sw, { scope, updateViaCache: 'none' });
      const r = await navigator.serviceWorker.ready, k = bytes((await api('GET')).key); let s = await r.pushManager.getSubscription();
      if (s && !same(s.options && s.options.applicationServerKey, k)) { await s.unsubscribe(); s = null; }
      s = s || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k }).catch(() => stop('Le téléphone n’a pas pu activer les alertes. Vérifiez la connexion internet et réessayez.'));
      this.n = (await api('POST', { op: 'on', sub: s.toJSON() })).n;
    },
    async off() { const s = await mine(); if (!s) return; this.n = (await api('POST', { op: 'off', ep: s.endpoint })).n; await s.unsubscribe().catch(() => { }); },
    async others() { const s = await mine(); this.n = (await api('POST', { op: 'others', ep: s ? s.endpoint : '' })).n; }
  };
};
