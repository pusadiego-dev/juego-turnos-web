// Abre una prueba dentro del menú y la puede parar en cualquier momento, sin tocar el juego:
// retiene sus fotogramas, su reloj y su sonido. Funciona porque está en el mismo sitio web.
const Pausa = (() => {
  let ficha = null, vigia = 0;

  function preparar(w, alPulsar) {
    const f = {w, parado: false, desfase: 0, desde: 0, cola: new Map(), n: 1, audios: new Set(), callados: [], foto: null};
    const pedir = w.requestAnimationFrame.bind(w), anular = w.cancelAnimationFrame.bind(w), ahora = w.performance.now.bind(w.performance);
    f.ahora = ahora;
    f.pedir = pedir;
    const dar = (id, hacer) => { f.cola.set(id, {hacer, real: f.parado ? 0 : pedir(t => tocar(id, t))}); };
    const tocar = (id, t) => {
      const c = f.cola.get(id);
      if (!c) return;
      if (f.parado) { c.real = 0; return; }
      f.cola.delete(id);
      try { c.hacer.call(w, Math.max(0, t - f.desfase)); } finally { if (f.foto) f.foto(); }
    };
    f.soltar = () => { for (const [id, c] of f.cola) if (!c.real) c.real = pedir(t => tocar(id, t)); };
    w.requestAnimationFrame = hacer => { const id = f.n++; dar(id, hacer); return id; };
    w.cancelAnimationFrame = id => { const c = f.cola.get(id); if (c && c.real) anular(c.real); f.cola.delete(id); };
    w.performance.now = () => (f.parado ? f.desde : ahora()) - f.desfase;
    for (const nombre of ['AudioContext', 'webkitAudioContext']) {
      const Base = w[nombre];
      if (Base) w[nombre] = class extends Base { constructor(...a) { super(...a); f.audios.add(this); } };
    }
    w.addEventListener('keydown', e => { if (e.key === 'F2') { e.preventDefault(); e.stopImmediatePropagation(); alPulsar(); } }, true);
    return f;
  }

  return {
    abrir(marco, direccion, alPulsar) {
      this.cerrar(marco);
      const meta = new URL(direccion, location.href).href;
      marco.src = meta;
      // Se engancha en cuanto existe la página, antes de que arranque el motor.
      vigia = setInterval(() => {
        const w = marco.contentWindow;
        if (!w || w.location.href.split(/[?#]/)[0] !== meta || !w.document.documentElement) return;
        if (ficha && ficha.w.document === w.document && ficha.doc === w.document) return;
        ficha = preparar(w, alPulsar);
        ficha.doc = w.document;
        if (w.document.readyState === 'complete') marco.focus();
        else w.addEventListener('load', () => marco.focus());
      }, 15);
    },
    cerrar(marco) { clearInterval(vigia); ficha = null; if (marco.getAttribute('src')) { marco.src = 'about:blank'; marco.removeAttribute('src'); } },
    // Hace la foto y para. La foto se toma justo después de dibujar, que es cuando se puede leer.
    async parar() {
      const f = ficha;
      if (!f || f.parado) return null;
      let mejor = null;
      const c = f.doc.getElementById('canvas');
      if (c && c.width && f.cola.size) {
        const p = document.createElement('canvas'), k = Math.min(1, 960 / c.width);
        p.width = Math.round(c.width * k); p.height = Math.round(c.height * k);
        const x = p.getContext('2d');
        f.foto = () => { try { x.drawImage(c, 0, 0, p.width, p.height); const s = p.toDataURL('image/jpeg', .72); if (!mejor || s.length > mejor.length) mejor = s; } catch {} };
        await new Promise(r => { let n = 0; const paso = () => ++n > 2 ? r() : f.pedir(paso); f.pedir(paso); setTimeout(r, 1800); });
        f.foto = null;
        // Un lienzo todavía vacío da una imagen mínima.
        if (mejor && mejor.length < 6000) mejor = null;
      }
      if (f !== ficha) return null;
      f.desde = f.ahora(); f.parado = true;
      f.callados = [...f.audios].filter(a => a.state === 'running');
      f.callados.forEach(a => a.suspend());
      return mejor;
    },
    seguir() {
      const f = ficha;
      if (!f || !f.parado) return;
      f.desfase += f.ahora() - f.desde; f.parado = false;
      f.callados.forEach(a => a.resume()); f.callados = [];
      f.soltar();
    },
  };
})();
