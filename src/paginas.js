// Páginas HTML de las demos. Todo va en línea para no depender de nada externo
// (salvo el QR, que si falla muestra la dirección en texto).

const ESTILO_BASE = `
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#0f1020;color:#f4f4f8;min-height:100vh}
  a{color:#ffb84d}
  .qr{background:#fff;padding:10px;border-radius:12px;display:inline-flex;flex-direction:column;align-items:center;gap:6px}
  .qr img{width:180px;height:180px;display:block}
  .qr span{color:#111;font-weight:700;font-size:15px;word-break:break-all;max-width:220px;text-align:center}
`;

export const QR_SCRIPT = `
  function pintarQR(id, ruta){
    const url = location.origin + ruta;
    const caja = document.getElementById(id);
    caja.innerHTML = '<img alt="QR" src="https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=0&data=' +
      encodeURIComponent(url) + '"><span>' + url.replace(/^https?:\\/\\//, '') + '</span>';
    caja.querySelector('img').onerror = function(){ this.remove(); };
  }
`;

export function pagina(titulo, estilo, cuerpo, script = "") {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>${titulo}</title><style>${ESTILO_BASE}${estilo}</style></head>
<body>${cuerpo}<script>${script}</script></body></html>`;
}

// ---------------------------------------------------------------------------

export function paginaInicio() {
  return pagina("Demos Serverless", `
    main{max-width:720px;margin:0 auto;padding:40px 20px;display:grid;gap:20px}
    h1{font-size:32px}
    .tarjeta{background:#1c1e3a;border-radius:16px;padding:24px;display:grid;gap:10px}
    .tarjeta h2{font-size:22px}
    .botones{display:flex;gap:10px;flex-wrap:wrap}
    .botones a{background:#ffb84d;color:#111;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:10px}
  `, `<main>
    <h1>Demos de Serverless</h1>
    <div class="tarjeta"><h2>1. Muro de imágenes con IA</h2>
      <p>Escribe una idea y una función serverless la convierte en imagen con IA.</p>
      <div class="botones"><a href="/muro">Abrir en el celular</a><a href="/muro/pantalla">Pantalla del proyector</a></div></div>
    <div class="tarjeta"><h2>2. Tira y afloja</h2>
      <p>Dos equipos, una cuerda y un Durable Object que coordina a todos en tiempo real.</p>
      <div class="botones"><a href="/juego">Jugar desde el celular</a><a href="/juego/pantalla">Pantalla del proyector</a></div></div>
    <div class="tarjeta"><h2>3. Tienda con pipeline de eventos</h2>
      <p>Cada compra viaja por una cola, un consumidor por lotes y un flujo durable con reintentos, IA y compensación.</p>
      <div class="botones"><a href="/tienda">Comprar desde el celular</a><a href="/tienda/pantalla">Pantalla del proyector</a></div></div>
  </main>`);
}

// ---------------------------------------------------------------------------
// Demo 1: muro de imágenes con IA
// ---------------------------------------------------------------------------

export function paginaMuroCelular() {
  return pagina("Muro de IA", `
    main{max-width:520px;margin:0 auto;padding:24px 18px;display:grid;gap:16px}
    h1{font-size:28px}
    label{font-weight:600;font-size:15px;display:grid;gap:6px}
    textarea,input{width:100%;font:inherit;font-size:18px;padding:12px;border-radius:12px;border:2px solid #3a3d6b;background:#1c1e3a;color:#fff}
    textarea{min-height:110px;resize:none}
    button{font:inherit;font-size:20px;font-weight:800;padding:16px;border:0;border-radius:14px;background:#ffb84d;color:#111}
    button:disabled{opacity:.5}
    #estado{font-size:17px;min-height:24px}
    #resultado img{width:100%;border-radius:14px;display:block}
    .ejemplos{display:flex;flex-wrap:wrap;gap:8px}
    .ejemplos span{background:#2a2d55;padding:6px 10px;border-radius:999px;font-size:14px}
    .cargando{display:inline-block;width:18px;height:18px;border:3px solid #ffb84d55;border-top-color:#ffb84d;border-radius:50%;animation:g 1s linear infinite;vertical-align:middle;margin-right:8px}
    @keyframes g{to{transform:rotate(360deg)}}
  `, `<main>
    <h1>🎨 Muro de IA</h1>
    <p>Escribe una idea y una función serverless la dibuja con IA. Saldrá en el proyector.</p>
    <label>Tu idea<textarea id="idea" maxlength="200" placeholder="Un gato programando en la luna"></textarea></label>
    <div class="ejemplos" id="ejemplos">
      <span>Un dragón tomando café en la universidad</span><span>Una ciudad flotante al atardecer</span><span>Un robot jugando fútbol</span>
    </div>
    <label>Tu nombre (opcional)<input id="autor" maxlength="30" placeholder="Anónimo"></label>
    <button id="boton">Crear imagen</button>
    <div id="estado"></div>
    <div id="resultado"></div>
  </main>`, `
    let dispositivo = localStorage.getItem('dispositivo');
    if (!dispositivo) { dispositivo = crypto.randomUUID(); localStorage.setItem('dispositivo', dispositivo); }
    const $ = (id) => document.getElementById(id);
    $('autor').value = localStorage.getItem('autor') || '';
    document.querySelectorAll('#ejemplos span').forEach(s => s.onclick = () => { $('idea').value = s.textContent; });
    $('boton').onclick = async () => {
      const idea = $('idea').value.trim();
      if (idea.length < 3) { $('estado').textContent = 'Escribe una idea un poco más larga.'; return; }
      localStorage.setItem('autor', $('autor').value.trim());
      $('boton').disabled = true;
      $('resultado').innerHTML = '';
      $('estado').innerHTML = '<span class="cargando"></span>La IA está dibujando tu idea…';
      try {
        const r = await fetch('/api/generar', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idea, autor: $('autor').value.trim(), dispositivo }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Algo falló');
        $('estado').textContent = '¡Lista en ' + (d.ms / 1000).toFixed(1) + ' s! Mírala en el proyector 👀';
        $('resultado').innerHTML = '<img src="' + d.url + '" alt="">';
      } catch (e) {
        $('estado').textContent = e.message;
      } finally {
        $('boton').disabled = false;
      }
    };
  `);
}

export function paginaMuroPantalla() {
  return pagina("Muro de IA · Proyector", `
    header{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:20px 28px;background:#15172e}
    h1{font-size:40px}
    .sub{font-size:20px;opacity:.8;margin-top:6px}
    .contador{font-size:56px;font-weight:800;color:#ffb84d;text-align:center;line-height:1}
    .contador small{display:block;font-size:16px;color:#ccc;font-weight:500}
    #muro{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;padding:20px 28px}
    figure{background:#1c1e3a;border-radius:14px;overflow:hidden;animation:entra .6s ease-out}
    figure img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
    figcaption{padding:10px 12px;font-size:16px}
    figcaption b{color:#ffb84d}
    #vacio{padding:60px;text-align:center;font-size:26px;opacity:.7}
    #admin{position:fixed;bottom:10px;right:10px;opacity:.3}
    #admin:hover{opacity:1}
    #admin button{padding:6px 10px;border-radius:8px;border:0}
    @keyframes entra{from{transform:scale(.6);opacity:0}to{transform:none;opacity:1}}
  `, `<header>
      <div><h1>🎨 Muro de IA en vivo</h1><div class="sub">Escanea el QR, escribe una idea y una función serverless la dibuja.</div></div>
      <div class="contador"><span id="total">0</span><small>imágenes creadas</small></div>
      <div class="qr" id="qr"></div>
    </header>
    <div id="vacio">Esperando la primera idea…</div>
    <section id="muro"></section>
    <div id="admin"></div>`, QR_SCRIPT + `
    pintarQR('qr', '/muro');
    const clave = new URLSearchParams(location.search).get('clave');
    if (clave) {
      document.getElementById('admin').innerHTML = '<button id="vaciar">Vaciar muro</button>';
      document.getElementById('vaciar').onclick = async () => {
        if (!confirm('¿Borrar todas las imágenes?')) return;
        const r = await fetch('/api/vaciar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave }) });
        if (r.ok) location.reload(); else alert('Clave incorrecta');
      };
    }
    let ultimo = 0;
    const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    async function actualizar() {
      try {
        const r = await fetch('/api/imagenes?desde=' + ultimo);
        const d = await r.json();
        document.getElementById('total').textContent = d.total;
        for (const img of d.imagenes) {
          ultimo = Math.max(ultimo, img.id);
          const f = document.createElement('figure');
          f.innerHTML = '<img src="/img/' + img.id + '" alt=""><figcaption><b>' + esc(img.autor) + ':</b> ' + esc(img.idea) + '</figcaption>';
          document.getElementById('muro').prepend(f);
        }
        document.getElementById('vacio').style.display = d.total ? 'none' : 'block';
      } catch (e) { console.warn(e); }
      setTimeout(actualizar, 2000);
    }
    actualizar();
  `);
}

// ---------------------------------------------------------------------------
// Demo 2: tira y afloja
// ---------------------------------------------------------------------------

const CLIENTE_WS = `
  function conectar(params, alMensaje, alEstadoConexion) {
    let ws, espera = 500;
    function abrir() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + location.host + '/juego/ws?' + new URLSearchParams(params()));
      ws.onopen = () => { espera = 500; alEstadoConexion(true); };
      ws.onmessage = (e) => alMensaje(JSON.parse(e.data));
      ws.onclose = () => { alEstadoConexion(false); setTimeout(abrir, espera); espera = Math.min(espera * 2, 5000); };
    }
    abrir();
    return { enviar: (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); } };
  }
`;

export function paginaJuegoCelular() {
  return pagina("Tira y afloja", `
    html,body{height:100%;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none}
    #zona{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:20px;transition:background .2s}
    #zona.rojo{background:#d7263d}
    #zona.azul{background:#1b6fd8}
    #equipo{font-size:22px;font-weight:700;opacity:.9}
    #grande{font-size:64px;font-weight:900;line-height:1.05}
    #info{font-size:20px;opacity:.9}
    #mis{font-size:18px;opacity:.85}
    #zona.activo:active{filter:brightness(1.25)}
    #conexion{position:fixed;top:8px;right:10px;font-size:13px;opacity:.8}
  `, `<div id="zona"><div id="equipo">Conectando…</div><div id="grande">⏳</div><div id="info"></div><div id="mis"></div></div>
     <div id="conexion"></div>`, CLIENTE_WS + `
    const $ = (id) => document.getElementById(id);
    let equipo = sessionStorage.getItem('equipo');
    let estado = 'esperando', pendientes = 0, mios = 0;
    const nombres = { rojo: 'Equipo ROJO 🔴', azul: 'Equipo AZUL 🔵' };
    const conexion = conectar(() => (equipo ? { equipo } : {}), (m) => {
      if (m.t === 'bienvenida') {
        equipo = m.equipo; sessionStorage.setItem('equipo', equipo);
        $('zona').className = equipo; $('equipo').textContent = nombres[equipo];
      }
      if (m.t === 'estado') pintar(m);
    }, (ok) => { $('conexion').textContent = ok ? '● en línea' : '○ reconectando…'; });

    function pintar(m) {
      if (m.estado !== estado && m.estado === 'cuenta') mios = 0;
      estado = m.estado;
      $('zona').className = equipo + (estado === 'jugando' ? ' activo' : '');
      if (estado === 'esperando') { $('grande').textContent = '⏳'; $('info').textContent = 'Espera la señal… ' + (m.jugadores.rojo + m.jugadores.azul) + ' jugadores conectados'; }
      if (estado === 'cuenta') { $('grande').textContent = m.cuenta; $('info').textContent = '¡Prepárate!'; }
      if (estado === 'jugando') { $('grande').textContent = '¡TOCA!'; $('info').textContent = m.restante + ' s · toca lo más rápido que puedas'; }
      if (estado === 'terminado') {
        $('grande').textContent = m.ganador === 'empate' ? 'Empate 🤝' : (m.ganador === equipo ? '¡Ganaron! 🏆' : 'Perdieron 😅');
        $('info').textContent = 'Mira el proyector';
      }
      $('mis').textContent = mios ? 'Tus toques: ' + mios : '';
    }

    function tocar(e) {
      e.preventDefault();
      if (estado !== 'jugando') return;
      pendientes++; mios++;
      $('mis').textContent = 'Tus toques: ' + mios;
      if (navigator.vibrate) navigator.vibrate(10);
    }
    $('zona').addEventListener('pointerdown', tocar);
    document.addEventListener('keydown', (e) => { if (e.code === 'Space') tocar(e); });

    // Enviamos los toques agrupados cada 150 ms para no saturar la red.
    setInterval(() => {
      if (pendientes > 0) { conexion.enviar({ t: 'toques', n: pendientes }); pendientes = 0; }
    }, 150);
  `);
}

export function paginaJuegoPantalla() {
  return pagina("Tira y afloja · Proyector", `
    body{display:flex;flex-direction:column;height:100vh;overflow:hidden}
    header{display:flex;align-items:center;justify-content:space-between;padding:18px 28px;background:#15172e;gap:20px}
    h1{font-size:40px}
    .sub{font-size:20px;opacity:.8;margin-top:6px}
    main{flex:1;display:flex;flex-direction:column;justify-content:center;gap:30px;padding:20px 40px}
    .equipos{display:flex;justify-content:space-between;font-size:30px;font-weight:800}
    .rojo{color:#ff4d5e}.azul{color:#4d9bff}
    .equipos small{display:block;font-size:18px;color:#ccc;font-weight:500}
    .pista{position:relative;height:120px;border-radius:60px;background:linear-gradient(90deg,#d7263d33 0,#d7263d33 50%,#1b6fd833 50%,#1b6fd833 100%);border:3px solid #ffffff22;overflow:hidden}
    .meta{position:absolute;top:0;bottom:0;width:6px;background:#fff8}
    .meta.izq{left:6%}.meta.der{right:6%}
    .centro{position:absolute;left:50%;top:0;bottom:0;width:2px;background:#fff6}
    .cuerda{position:absolute;top:50%;left:-60%;right:-60%;height:12px;margin-top:-6px;background:repeating-linear-gradient(45deg,#c99a5b 0 10px,#a87a3f 10px 20px);border-radius:6px;transition:transform .12s linear}
    .nudo{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:#ffb84d;border:5px solid #fff;box-shadow:0 0 30px #ffb84d}
    #mensaje{text-align:center;font-size:72px;font-weight:900;min-height:90px}
    .stats{display:flex;justify-content:center;gap:50px;font-size:22px;opacity:.9}
    .stats b{font-size:36px;color:#ffb84d;display:block;text-align:center}
    #control{display:flex;gap:12px;justify-content:center}
    #control button{font:inherit;font-size:22px;font-weight:800;padding:12px 26px;border-radius:12px;border:0;background:#ffb84d;color:#111}
    #control button.sec{background:#2a2d55;color:#fff}
    #conexion{position:fixed;bottom:8px;left:10px;font-size:14px;opacity:.6}
  `, `<header>
      <div><h1>🪢 Tira y afloja serverless</h1><div class="sub">Escanea el QR: el sistema te asigna un equipo. Cuando empiece, ¡toca tu pantalla sin parar!</div></div>
      <div class="qr" id="qr"></div>
    </header>
    <main>
      <div class="equipos">
        <div class="rojo">🔴 ROJO<small><span id="jr">0</span> jugadores · <span id="tr">0</span> toques</small></div>
        <div class="azul" style="text-align:right">AZUL 🔵<small><span id="ja">0</span> jugadores · <span id="ta">0</span> toques</small></div>
      </div>
      <div class="pista"><div class="meta izq"></div><div class="meta der"></div><div class="centro"></div>
        <div class="cuerda" id="cuerda"><div class="nudo"></div></div></div>
      <div id="mensaje">Esperando jugadores…</div>
      <div class="stats">
        <div><b id="tps">0</b>toques/segundo</div>
        <div><b id="pico">0</b>pico toques/segundo</div>
        <div><b id="total">0</b>toques totales</div>
      </div>
      <div id="control"></div>
    </main>
    <div id="conexion"></div>`, QR_SCRIPT + CLIENTE_WS + `
    pintarQR('qr', '/juego');
    const $ = (id) => document.getElementById(id);
    const clave = new URLSearchParams(location.search).get('clave') || '';
    const conexion = conectar(() => ({ rol: 'pantalla', clave }), (m) => {
      if (m.t === 'bienvenida') {
        $('control').innerHTML = m.esAdmin
          ? '<button id="iniciar">▶ Iniciar ronda</button><button class="sec" id="reiniciar">↺ Reiniciar</button>'
          : '<span style="opacity:.6">Abre esta pantalla con ?clave=… para controlar el juego</span>';
        if (m.esAdmin) {
          $('iniciar').onclick = () => conexion.enviar({ t: 'iniciar' });
          $('reiniciar').onclick = () => conexion.enviar({ t: 'reiniciar' });
        }
      }
      if (m.t === 'estado') pintar(m);
    }, (ok) => { $('conexion').textContent = ok ? '● conectado al Durable Object' : '○ reconectando…'; });

    function pintar(m) {
      $('jr').textContent = m.jugadores.rojo; $('ja').textContent = m.jugadores.azul;
      $('tr').textContent = m.toques.rojo; $('ta').textContent = m.toques.azul;
      $('tps').textContent = m.tps; $('pico').textContent = m.picoTps;
      $('total').textContent = m.toques.rojo + m.toques.azul;
      // posicion: -1 (rojo gana) … 1 (azul gana). La cuerda se mueve hacia el equipo que tira más.
      $('cuerda').style.transform = 'translateX(' + (m.posicion * 20) + '%)';
      const msj = $('mensaje');
      if (m.estado === 'esperando') { msj.textContent = (m.jugadores.rojo + m.jugadores.azul) ? '¡Listos para empezar!' : 'Esperando jugadores…'; msj.className = ''; }
      if (m.estado === 'cuenta') { msj.textContent = m.cuenta; msj.className = ''; }
      if (m.estado === 'jugando') { msj.textContent = '¡TIREN! ' + m.restante + ' s'; msj.className = ''; }
      if (m.estado === 'terminado') {
        msj.textContent = m.ganador === 'empate' ? '¡Empate! 🤝' : (m.ganador === 'rojo' ? '🏆 ¡Gana ROJO!' : '🏆 ¡Gana AZUL!');
        msj.className = m.ganador === 'empate' ? '' : m.ganador;
      }
    }
  `);
}
