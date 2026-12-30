// La lista de mejoras. Vive en este navegador y, si has entrado, también en el servidor
// (juego-turnos: servidor/mejoras.sql). Lo que no se ha podido subir se reintenta.
const Mejoras = (() => {
  const SERVIDOR = localStorage.getItem('menu.servidor') || 'https://mdndzgadouswqmdyjbfr.supabase.co/rest/v1';
  // Clave pública: solo permite llamar a las funciones online_*.
  const CLAVE = 'sb_publishable_4rxJLelMCaELR02qVbPcsw_ATgYbkkx';
  const leer = (k, x) => { try { return JSON.parse(localStorage.getItem(k)) ?? x; } catch { return x; } };
  let datos = leer('menu.mejoras', {}), sesion = leer('menu.sesion', null);
  let avisar = () => {}, quejarse = () => {}, enCurso = null;
  const fotos = new Map(), DECISIONES = 'Decisiones';

  function guardar() {
    try { localStorage.setItem('menu.mejoras', JSON.stringify(datos)); return true; } catch { return false; }
  }
  function recordar(s) { sesion = s; s ? localStorage.setItem('menu.sesion', JSON.stringify(s)) : localStorage.removeItem('menu.sesion'); }

  async function pedir(funcion, cuerpo) {
    let r, d;
    try {
      r = await fetch(SERVIDOR + '/rpc/online_' + funcion, {method: 'POST', headers: {'Content-Type': 'application/json', apikey: CLAVE}, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000)});
      d = await r.json();
    } catch { return {error: 'No hay conexión con el servidor. La lista sigue guardada en este navegador.', red: true}; }
    if (r.ok) return d;
    const propio = d.code === 'P0001';
    return {error: propio ? d.message : 'El servidor de la lista no responde todavía. Sigue guardada en este navegador.', red: !propio, fuera: propio && /Vuelve a entrar|de Diego/.test(d.message)};
  }

  // Puede haber varias pestañas abiertas: antes de tocar nada se vuelve a leer lo guardado,
  // para no pisar lo que haya apuntado otra.
  function refrescar() { datos = leer('menu.mejoras', {}); }
  addEventListener('storage', e => {
    if (e.key === 'menu.mejoras') { refrescar(); avisar(); }
    if (e.key === 'menu.sesion') { sesion = leer('menu.sesion', null); avisar(); }
  });

  async function subir() {
    refrescar();
    for (const m of Object.values(datos).filter(m => m.sucio)) {
      const r = m.borrada ? await pedir('mejora_borrar', {p_token: sesion.token, p_id: m.id})
        : await pedir('mejora_guardar', {p_token: sesion.token, p_id: m.id, p_tema: m.tema, p_texto: m.texto, p_donde: m.donde, p_marcada: m.marcada, p_creada: m.creada, ...(typeof m.foto === 'string' ? {p_foto: m.foto} : {})});
      if (r.error) return r;
      if (!sesion) return {};
      refrescar();
      const hoy = datos[m.id];
      // Si ha cambiado mientras subía, se queda pendiente.
      if (!hoy || hoy.v !== m.v) continue;
      if (hoy.borrada) delete datos[m.id];
      else { delete hoy.sucio; if (typeof hoy.foto === 'string') { fotos.set(m.id, hoy.foto); hoy.foto = true; } }
      guardar();
    }
    const r = await pedir('mejoras', {p_token: sesion.token});
    if (r.error || !sesion) return r;
    refrescar();
    const nuevos = {};
    for (const m of r.mejoras) nuevos[m.id] = m;
    for (const m of Object.values(datos)) if (m.sucio) nuevos[m.id] = m;
    datos = nuevos; guardar();
    return {};
  }
  function sincronizar(callado = true) {
    if (!sesion) return Promise.resolve({});
    // De una en una; lo que cambie mientras tanto sale en la siguiente.
    enCurso = (enCurso || Promise.resolve()).then(async () => {
      if (!sesion) return {};
      const r = await subir();
      if (r.fuera) recordar(null);
      if (r.error && (!callado || r.fuera)) quejarse(r.error);
      avisar();
      return r;
    });
    return enCurso;
  }
  const tocar = m => { m.sucio = true; m.v = (m.v || 0) + 1; };
  const uuid = () => crypto.randomUUID();

  return {
    // Las respuestas de la sección de decisiones viajan por el mismo sitio, con su propio tema.
    respuesta(id) { const m = datos[id]; if (!m || m.borrada) return {}; try { return JSON.parse(m.texto); } catch { return {}; } },
    responder(id, donde, r) {
      refrescar();
      const antes = datos[id];
      if (!r) { if (antes && !antes.borrada) this.borrar(id); return; }
      const m = {creada: new Date().toISOString(), ...(antes || {}), id, tema: DECISIONES, texto: JSON.stringify(r), donde, marcada: true, foto: false};
      delete m.borrada; tocar(m); datos[id] = m;
      if (!guardar()) quejarse('No cabe nada más en este navegador. Entra con tu nombre para que se guarde.');
      avisar(); sincronizar(false);
    },
    lista: () => Object.values(datos).filter(m => !m.borrada && m.tema !== DECISIONES).sort((a, b) => new Date(a.creada) - new Date(b.creada)),
    sesion: () => sesion,
    sinSubir: () => Object.values(datos).filter(m => m.sucio).length,
    alCambiar(f) { avisar = f; }, alFallar(f) { quejarse = f; },
    sincronizar,
    crear({texto, tema, donde, foto}) {
      const m = {id: uuid(), tema, texto, donde, marcada: false, creada: new Date().toISOString(), foto: foto || false};
      refrescar(); tocar(m); datos[m.id] = m;
      if (!guardar()) {
        m.foto = false;
        if (guardar()) quejarse('No cabía la imagen: se ha guardado solo el texto.');
        else { delete datos[m.id]; quejarse('No cabe nada más en este navegador. Entra con tu nombre o borra alguna.'); return false; }
      }
      avisar(); sincronizar(false); return true;
    },
    cambiar(id, c) { this.cambiarVarias([id], c); },
    cambiarVarias(ids, c) { refrescar(); for (const id of ids) if (datos[id]) { Object.assign(datos[id], c); tocar(datos[id]); } guardar(); avisar(); sincronizar(false); },
    borrar(id) { refrescar(); const m = datos[id]; if (!m) return; if (sesion) { m.borrada = true; tocar(m); } else delete datos[id]; guardar(); avisar(); sincronizar(false); },
    // Quita sin preguntar las que ya están hechas y contestadas: de aquí y, con la sesión abierta, del servidor.
    limpiar(ids) {
      refrescar();
      const van = ids.filter(id => datos[id] && !datos[id].borrada);
      if (!van.length) return;
      for (const id of van) if (sesion) { datos[id].borrada = true; tocar(datos[id]); } else delete datos[id];
      guardar(); sincronizar();
    },
    async foto(m) {
      if (typeof m.foto === 'string') return m.foto;
      if (!fotos.has(m.id) && sesion) fotos.set(m.id, pedir('mejora_foto', {p_token: sesion.token, p_id: m.id}).then(r => { if (r.error) fotos.delete(m.id); return r.foto || null; }));
      return fotos.get(m.id) || null;
    },
    async entrar(nombre, pin) {
      const r = await pedir('entrar', {p_nombre: nombre, p_pin: pin});
      if (r.error) return r;
      recordar({token: r.token, nombre: r.nombre});
      const s = await sincronizar(); avisar();
      return s;
    },
    salir() {
      // Lo que ya está en el servidor se quita de aquí; lo pendiente se queda.
      refrescar();
      for (const m of Object.values(datos)) if (!m.sucio) delete datos[m.id];
      guardar(); recordar(null); avisar();
    },
  };
})();
