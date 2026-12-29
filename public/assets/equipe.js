/* Personal codes, page side (Amarok Car and Amarok Spa). The code is made here, and only a proof of it is sent. */
window.AmkEquipe = (() => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 O 1 I
  return {
    code: () => [...crypto.getRandomValues(new Uint8Array(12))].map((b, i) => (i && i % 4 === 0 ? '-' : '') + A[b % 32]).join(''),
    // what was typed, as a code (small letters, spaces and missing dashes are fine), or ''
    norm: t => { t = String(t).toUpperCase().replace(/[\s\-–—.]/g, ''); return /^[A-HJ-NP-Z2-9]{12}$/.test(t) ? t.match(/.{4}/g).join('-') : ''; },
    async proof(code, salt) {
      const E = new TextEncoder(), k = await crypto.subtle.importKey('raw', E.encode(code), 'PBKDF2', false, ['deriveBits']);
      return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode(salt), iterations: 310000 }, k, 256))].map(x => x.toString(16).padStart(2, '0')).join('');
    },
    // the link sent on WhatsApp carries the code after #, a part that browsers never send to a server. It is read once, then taken out of the address.
    link() { const m = /^#code=([A-Za-z0-9-]{12,20})$/.exec(location.hash); if (!m) return ''; history.replaceState(null, '', location.pathname + location.search); return this.norm(m[1]); },
    wa: (name, code, site) => 'https://wa.me/?text=' + encodeURIComponent(`Bonjour ${name}, voici votre accès aux réservations ${site} :\n${location.origin + location.pathname}#code=${code}\n\nVotre code personnel : ${code}\nGardez-le pour vous.`),
    when: t => { if (!t) return 'Pas encore connecté'; const d = new Date(t); return 'Dernière connexion : ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  };
})();
