// Páginas de la demo 3: tienda de ropa con pipeline de eventos.
import { pagina, QR_SCRIPT } from "./paginas.js";

const COMUN = `
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COLOR_CSS = { negro: '#222', blanco: '#f4f4f4', rojo: '#d7263d', azul: '#1b6fd8', verde: '#2a9d5c', beige: '#d8c3a0' };
  const ESTADOS = {
    en_cola: ['En cola', '#7c83ff'], procesando: ['Reservando stock', '#ffb84d'], pago: ['Cobrando', '#ffb84d'],
    despacho: ['Preparando despacho', '#4dd0e1'], confirmado: ['Confirmado', '#3ecf8e'], agotado: ['Agotado', '#ff6b6b'],
    pago_rechazado: ['Pago rechazado', '#ff6b6b'], fallido: ['Falló (DLQ)', '#ff6b6b'],
  };
  function conectarTablero(params, alMensaje, alEstado) {
    let ws, espera = 500;
    function abrir() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(proto + '//' + location.host + '/tienda/ws?' + new URLSearchParams(params));
      ws.onopen = () => { espera = 500; alEstado && alEstado(true); };
      ws.onmessage = (e) => { if (e.data !== 'pong') alMensaje(JSON.parse(e.data)); };
      ws.onclose = () => { alEstado && alEstado(false); setTimeout(abrir, espera); espera = Math.min(espera * 2, 5000); };
    }
    abrir();
    setInterval(() => { if (ws && ws.readyState === 1) ws.send('ping'); }, 25000);
  }
`;

// ---------------------------------------------------------------------------
// Celular
// ---------------------------------------------------------------------------

export function paginaTiendaCelular() {
  return pagina("Tienda Serverless", `
    main{max-width:560px;margin:0 auto;padding:20px 16px 60px;display:grid;gap:16px}
    h1{font-size:28px}
    h2{font-size:20px;margin-top:6px}
    .sub{opacity:.8;font-size:15px}
    #productos{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .prod{background:#1c1e3a;border:2px solid transparent;border-radius:16px;padding:14px;text-align:center;display:grid;gap:4px;cursor:pointer}
    .prod.sel{border-color:#ffb84d}
    .prod .emo{font-size:48px;line-height:1.1}
    .prod b{font-size:15px}
    .prod .precio{color:#ffb84d;font-weight:800;font-size:18px}
    .prod .stock{font-size:13px;opacity:.8}
    .prod.agotado{opacity:.4;pointer-events:none}
    #compra{background:#1c1e3a;border-radius:16px;padding:16px;display:none;gap:12px}
    .fila{display:flex;gap:8px;flex-wrap:wrap}
    .chip{font:inherit;font-weight:700;padding:10px 14px;border-radius:12px;border:2px solid #3a3d6b;background:#15172e;color:#fff;min-width:48px}
    .chip.sel{border-color:#ffb84d;background:#3a2e14}
    .sw{width:40px;height:40px;border-radius:50%;border:3px solid #3a3d6b}
    .sw.sel{border-color:#ffb84d;transform:scale(1.1)}
    input{width:100%;font:inherit;font-size:17px;padding:12px;border-radius:12px;border:2px solid #3a3d6b;background:#15172e;color:#fff}
    #comprar{font:inherit;font-size:20px;font-weight:800;padding:16px;border:0;border-radius:14px;background:#ffb84d;color:#111}
    #comprar:disabled{opacity:.5}
    #aviso{min-height:22px;font-size:15px}
    .pedido{background:#1c1e3a;border-radius:16px;padding:14px;display:grid;gap:10px;animation:entra .4s ease-out}
    .pedido .cab{display:flex;justify-content:space-between;gap:8px;align-items:center}
    .estado{font-size:13px;font-weight:800;padding:4px 10px;border-radius:999px;color:#111;white-space:nowrap}
    .linea{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
    .linea div{display:grid;gap:4px;text-align:center;font-size:11px;opacity:.45}
    .linea div::before{content:'';height:6px;border-radius:3px;background:#3a3d6b}
    .linea div.ok{opacity:1}.linea div.ok::before{background:#3ecf8e}
    .linea div.act{opacity:1}.linea div.act::before{background:#ffb84d;animation:lat 1s infinite}
    .linea div.mal{opacity:1}.linea div.mal::before{background:#ff6b6b}
    .nota{background:#15172e;border-left:4px solid #ffb84d;padding:8px 10px;border-radius:8px;font-size:15px}
    .nota.mal{border-left-color:#ff6b6b}
    .log{font-size:12px;opacity:.75;font-family:ui-monospace,monospace}
    #conexion{position:fixed;top:8px;right:10px;font-size:12px;background:#15172ecc;padding:3px 8px;border-radius:999px}
    @keyframes entra{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}
    @keyframes lat{50%{opacity:.4}}
  `, `<main>
    <div><h1>🛍️ Tienda Serverless</h1><div class="sub">Elige una prenda. Tu pedido viajará por una cola y un flujo durable; míralo avanzar aquí y en el proyector.</div></div>
    <section id="productos"></section>
    <section id="compra">
      <b id="elegido"></b>
      <div>Talla</div><div class="fila" id="tallas"></div>
      <div>Color</div><div class="fila" id="colores"></div>
      <input id="cliente" maxlength="24" placeholder="Tu nombre (opcional)">
      <button id="comprar">Comprar</button>
      <div id="aviso"></div>
    </section>
    <h2 id="titMis" style="display:none">Mis pedidos</h2>
    <section id="mis" style="display:grid;gap:12px"></section>
  </main><div id="conexion"></div>`, COMUN + `
    let dispositivo = localStorage.getItem('dispositivo');
    if (!dispositivo) { dispositivo = crypto.randomUUID(); localStorage.setItem('dispositivo', dispositivo); }
    $('cliente').value = localStorage.getItem('autor') || '';
    let productos = [], pedidos = new Map(), sel = { producto: null, talla: 'M', color: 'negro' };
    const PASOS = ['Recibido', 'Cola', 'Stock', 'Pago', 'IA', 'Listo'];
    const NIVEL = { en_cola: 2, procesando: 2, pago: 3, despacho: 5, confirmado: 6 };

    function pintarProductos() {
      $('productos').innerHTML = productos.map(p =>
        '<div class="prod ' + (p.stock <= 0 ? 'agotado ' : '') + (sel.producto === p.id ? 'sel' : '') + '" data-id="' + p.id + '">' +
        '<div class="emo">' + p.emoji + '</div><b>' + esc(p.nombre) + '</b><div class="precio">$' + p.precio + '</div>' +
        '<div class="stock">' + (p.stock > 0 ? 'Quedan ' + p.stock : 'Agotado') + '</div></div>').join('');
      document.querySelectorAll('.prod').forEach(el => el.onclick = () => elegir(el.dataset.id));
    }
    function elegir(id) {
      sel.producto = id;
      const p = productos.find(x => x.id === id);
      $('elegido').textContent = p.emoji + ' ' + p.nombre + ' · $' + p.precio;
      $('compra').style.display = 'grid';
      pintarProductos();
      $('compra').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    $('tallas').innerHTML = ['S','M','L','XL'].map(t => '<button class="chip" data-t="' + t + '">' + t + '</button>').join('');
    $('colores').innerHTML = Object.entries(COLOR_CSS).map(([c, v]) => '<button class="sw" title="' + c + '" data-c="' + c + '" style="background:' + v + '"></button>').join('');
    function marcarOpciones() {
      document.querySelectorAll('#tallas .chip').forEach(b => b.classList.toggle('sel', b.dataset.t === sel.talla));
      document.querySelectorAll('#colores .sw').forEach(b => b.classList.toggle('sel', b.dataset.c === sel.color));
    }
    document.querySelectorAll('#tallas .chip').forEach(b => b.onclick = () => { sel.talla = b.dataset.t; marcarOpciones(); });
    document.querySelectorAll('#colores .sw').forEach(b => b.onclick = () => { sel.color = b.dataset.c; marcarOpciones(); });
    marcarOpciones();

    $('comprar').onclick = async () => {
      if (!sel.producto) return;
      localStorage.setItem('autor', $('cliente').value.trim());
      $('comprar').disabled = true; $('aviso').textContent = 'Enviando…';
      const t0 = performance.now();
      try {
        const r = await fetch('/api/tienda/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...sel, cliente: $('cliente').value.trim(), dispositivo }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Algo falló');
        const ms = Math.round(performance.now() - t0);
        $('aviso').textContent = '✅ La API respondió 202 en ' + ms + ' ms (datacenter ' + d.colo + '). El resto ocurre en segundo plano 👇';
        const p = pedidos.get(d.pedido.id) || { ...d.pedido, log: [] };
        p.log.push('API → 202 Aceptado en ' + ms + ' ms · encolado');
        pedidos.set(p.id, p); pintarPedidos();
      } catch (e) { $('aviso').textContent = e.message; }
      finally { $('comprar').disabled = false; }
    };

    function pintarPedidos() {
      const lista = [...pedidos.values()].sort((a, b) => b.creado - a.creado);
      $('titMis').style.display = lista.length ? 'block' : 'none';
      $('mis').innerHTML = lista.map(p => {
        const prod = productos.find(x => x.id === p.producto) || {};
        const [txt, col] = ESTADOS[p.estado] || [p.estado, '#ccc'];
        const fin = ['agotado', 'pago_rechazado', 'fallido'].includes(p.estado);
        const nivel = NIVEL[p.estado] ?? (p.estado === 'agotado' ? 2 : p.estado === 'pago_rechazado' ? 3 : 1);
        const pasos = PASOS.map((n, i) => {
          let c = i < nivel ? 'ok' : (i === nivel ? (fin ? 'mal' : (p.estado === 'confirmado' ? 'ok' : 'act')) : '');
          return '<div class="' + c + '">' + n + '</div>';
        }).join('');
        return '<div class="pedido"><div class="cab"><b>' + (prod.emoji || '') + ' ' + esc(prod.nombre || p.producto) + ' · ' + p.talla + ' · ' + p.color + '</b>' +
          '<span class="estado" style="background:' + col + '">' + txt + '</span></div><div class="linea">' + pasos + '</div>' +
          (p.nota ? '<div class="nota' + (fin ? ' mal' : '') + '">💬 ' + esc(p.nota) + '</div>' : '') +
          ((p.log || []).length ? '<div class="log">' + p.log.slice(-4).map(esc).join('<br>') + '</div>' : '') + '</div>';
      }).join('');
    }

    function alEvento(ev) {
      if (ev.t === 'reinicio') { pedidos.clear(); cargar(); return; }
      if (ev.t === 'stock') { const p = productos.find(x => x.id === ev.producto); if (p) { p.stock = ev.stock; pintarProductos(); } return; }
      const p = ev.id && pedidos.get(ev.id) || (ev.pedido && pedidos.get(ev.pedido.id));
      if (!p) { if (ev.t === 'api') { pedidos.set(ev.pedido.id, { ...ev.pedido, log: [] }); pintarPedidos(); } return; }
      p.log = p.log || [];
      if (ev.t === 'flujo') { p.estado = 'procesando'; p.log.push('Consumidor sacó el pedido de la cola → Workflow iniciado'); }
      if (ev.t === 'reintento_cola') p.log.push('⚠️ El consumidor falló, la cola lo reintentará (intento ' + ev.intento + ')');
      if (ev.t === 'paso' && ev.paso === 'stock') { if (ev.ok) { p.estado = 'pago'; p.log.push('Stock reservado (quedan ' + ev.stock + ')'); } }
      if (ev.t === 'paso' && ev.paso === 'pago') p.log.push(ev.ok ? 'Pago aprobado (intento ' + ev.intento + ')' : '⚠️ Pago falló (intento ' + ev.intento + '), el Workflow reintenta…');
      if (ev.t === 'paso' && ev.paso === 'ia') { p.estado = 'despacho'; p.nota = ev.nota; p.log.push('Nota de estilo ' + (ev.ia ? 'generada con IA' : 'de respaldo') + ' · despacho (el flujo duerme 3 s)'); }
      if (ev.t === 'compensacion') p.log.push('↩️ Saga: se devolvió el stock');
      if (ev.t === 'fin' || ev.t === 'dlq') { p.estado = ev.estado; if (ev.nota) p.nota = ev.nota; p.log.push('Fin: ' + (ESTADOS[ev.estado] || [ev.estado])[0]); }
      pintarPedidos();
    }

    async function cargar() {
      const d = await (await fetch('/api/tienda/estado?dispositivo=' + dispositivo)).json();
      productos = d.productos;
      for (const p of d.pedidos) pedidos.set(p.id, { ...(pedidos.get(p.id) || { log: [] }), ...p });
      pintarProductos(); pintarPedidos();
    }
    cargar();
    conectarTablero({ rol: 'cliente', dispositivo }, alEvento, (ok) => { $('conexion').textContent = ok ? '🟢 en vivo' : '🔴 reconectando'; if (ok) cargar(); });
  `);
}

// ---------------------------------------------------------------------------
// Proyector: panel de ventas + diagrama de arquitectura animado
// ---------------------------------------------------------------------------

const DIAGRAMA = `
<svg id="svg" viewBox="0 0 1600 760" preserveAspectRatio="xMidYMid meet">
  <defs>
    <marker id="fl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#5b5f9e"/></marker>
  </defs>
  <g class="aristas">
    <path id="e-cel-api" d="M170,380 L285,380" marker-end="url(#fl)"/>
    <path id="e-api-cola" d="M455,380 L545,380" marker-end="url(#fl)"/>
    <path id="e-cola-cons" d="M715,380 L805,380" marker-end="url(#fl)"/>
    <path id="e-cons-cola" d="M805,410 C760,450 760,450 715,410" marker-end="url(#fl)" class="punteada"/>
    <path id="e-cola-dlq" d="M630,440 L630,575" marker-end="url(#fl)" class="punteada"/>
    <path id="e-cons-flujo" d="M975,380 L1035,380 L1035,155 L1060,155" marker-end="url(#fl)"/>
    <path id="e-stock-d1" d="M1360,155 L1430,155" marker-end="url(#fl)"/>
    <path id="e-ia-ai" d="M1360,395 L1430,395" marker-end="url(#fl)"/>
    <path id="e-conf-d1" d="M1360,635 C1410,635 1400,200 1430,180" marker-end="url(#fl)" class="punteada"/>
    <path id="e-cron-d1" d="M1515,560 L1515,215" marker-end="url(#fl)" class="punteada"/>
    <path id="e-api-tab" d="M370,330 L370,110 L545,110" marker-end="url(#fl)" class="punteada"/>
    <path id="e-tab-pro" d="M715,110 L805,110" marker-end="url(#fl)" class="punteada"/>
  </g>

  <g class="nodo" id="n-cel"><rect x="20" y="320" width="150" height="120" rx="18"/><text x="95" y="370" class="ico">📱</text><text x="95" y="410">Celulares</text><text x="95" y="430" class="mini" id="t-cel">0 pedidos</text></g>
  <g class="nodo api" id="n-api"><rect x="285" y="320" width="170" height="120" rx="18"/><text x="370" y="362" class="ico">⚡</text><text x="370" y="398">Worker API</text><text x="370" y="420" class="mini">edge · responde 202</text><text x="370" y="470" class="mini" id="t-api"></text></g>
  <g class="nodo cola" id="n-cola"><rect x="545" y="320" width="170" height="120" rx="18"/><text x="630" y="362" class="ico">📬</text><text x="630" y="398">Cola "pedidos"</text><text x="630" y="422" class="mini" id="t-cola">0 en cola</text></g>
  <g class="nodo malo" id="n-dlq"><rect x="545" y="575" width="170" height="110" rx="18"/><text x="630" y="615" class="ico">🪦</text><text x="630" y="648">Cola de muertos</text><text x="630" y="670" class="mini" id="t-dlq">0 mensajes</text></g>
  <g class="nodo" id="n-cons"><rect x="805" y="320" width="170" height="120" rx="18"/><text x="890" y="362" class="ico">📦</text><text x="890" y="398">Consumidor</text><text x="890" y="422" class="mini" id="t-cons">lotes de hasta 10</text></g>
  <g class="nodo" id="n-tab"><rect x="545" y="60" width="170" height="100" rx="18"/><text x="630" y="98" class="ico">📡</text><text x="630" y="130">Durable Object</text><text x="630" y="150" class="mini">tablero · WebSocket</text></g>
  <g class="nodo" id="n-pro"><rect x="805" y="60" width="170" height="100" rx="18"/><text x="890" y="98" class="ico">🖥️</text><text x="890" y="130">Proyector</text><text x="890" y="150" class="mini">y celulares</text></g>

  <g class="flujo"><rect x="1040" y="80" width="340" height="650" rx="22"/><text x="1210" y="112" class="tit">🧭 Workflow por pedido</text></g>
  <g class="paso" id="s-stock"><rect x="1060" y="125" width="300" height="60" rx="12"/><text x="1080" y="162" class="izq">1. Reservar stock</text><text x="1345" y="162" class="der" id="c-stock"></text></g>
  <g class="paso" id="s-pago"><rect x="1060" y="245" width="300" height="60" rx="12"/><text x="1080" y="282" class="izq">2. Cobrar pago ↻</text><text x="1345" y="282" class="der" id="c-pago"></text></g>
  <g class="paso" id="s-ia"><rect x="1060" y="365" width="300" height="60" rx="12"/><text x="1080" y="402" class="izq">3. Nota de estilo (IA)</text><text x="1345" y="402" class="der" id="c-ia"></text></g>
  <g class="paso" id="s-sleep"><rect x="1060" y="485" width="300" height="60" rx="12"/><text x="1080" y="522" class="izq">4. Despacho · sleep 💤</text><text x="1345" y="522" class="der" id="c-sleep"></text></g>
  <g class="paso" id="s-conf"><rect x="1060" y="605" width="300" height="60" rx="12"/><text x="1080" y="642" class="izq">5. Confirmar</text><text x="1345" y="642" class="der" id="c-conf"></text></g>
  <path d="M1210,185 L1210,245 M1210,305 L1210,365 M1210,425 L1210,485 M1210,545 L1210,605" class="interna" marker-end="url(#fl)"/>
  <text x="1015" y="285" class="saga" id="t-saga">↩ saga: devolver stock</text>

  <g class="nodo" id="n-d1"><rect x="1430" y="120" width="160" height="95" rx="18"/><text x="1510" y="158" class="ico">🗄️</text><text x="1510" y="195">D1 (SQL)</text></g>
  <g class="nodo" id="n-ai"><rect x="1430" y="350" width="160" height="95" rx="18"/><text x="1510" y="388" class="ico">🤖</text><text x="1510" y="425">Workers AI</text><text x="1510" y="470" class="mini" id="t-ai"></text></g>
  <g class="nodo" id="n-cron"><rect x="1430" y="560" width="160" height="110" rx="18"/><text x="1510" y="598" class="ico">⏰</text><text x="1510" y="632">Cron 1/min</text><text x="1510" y="654" class="mini" id="t-cron">reporte de ventas</text></g>
  <g id="puntos"></g>
</svg>`;

export function paginaTiendaPantalla() {
  return pagina("Tienda Serverless · Proyector", `
    body{overflow:hidden}
    header{display:flex;align-items:center;gap:24px;padding:14px 24px;background:#15172e}
    header h1{font-size:34px}
    header .sub{font-size:17px;opacity:.8;margin-top:4px}
    .grow{flex:1}
    .kpi{text-align:center;min-width:110px}
    .kpi b{display:block;font-size:44px;color:#ffb84d;line-height:1}
    .kpi small{font-size:14px;opacity:.8}
    .qr img{width:120px;height:120px}
    .qr span{font-size:12px;max-width:150px}
    .botones{display:flex;flex-direction:column;gap:8px}
    .botones button{font:inherit;font-weight:800;font-size:16px;padding:10px 14px;border:0;border-radius:10px;background:#ffb84d;color:#111;cursor:pointer}
    .botones button.sec{background:#2a2d55;color:#fff}
    .botones button.caos{background:#ff6b6b}
    #vistaVentas,#vistaArq{position:absolute;top:150px;left:0;right:0;bottom:0;padding:18px 24px}
    #vistaVentas{display:grid;grid-template-columns:1.25fr 1fr;gap:20px}
    #vistaArq{display:none;grid-template-columns:1fr 300px;gap:16px}
    body.arq #vistaVentas{display:none} body.arq #vistaArq{display:grid}
    #catalogo{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;align-content:start}
    .card{background:#1c1e3a;border-radius:16px;padding:14px;display:grid;gap:6px;transition:transform .2s}
    .card.pulso{animation:pulso .6s}
    .card .top{display:flex;align-items:center;gap:10px}
    .card .emo{font-size:44px}
    .card b{font-size:18px}
    .barra{height:12px;background:#2a2d55;border-radius:6px;overflow:hidden}
    .barra i{display:block;height:100%;background:#3ecf8e;transition:width .5s}
    .card.bajo .barra i{background:#ffb84d} .card.cero .barra i{background:#ff6b6b}
    .card .st{font-size:15px;opacity:.85}
    #tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
    .tile{background:#1c1e3a;border-radius:16px;padding:14px 16px;border-left:6px solid var(--c)}
    .tile b{display:block;font-size:42px;line-height:1.1;color:var(--c)}
    .tile span{font-size:16px;opacity:.85}
    #feed{display:grid;gap:8px;align-content:start;overflow:hidden}
    #feed h2{font-size:20px;opacity:.8}
    .fp{background:#1c1e3a;border-radius:12px;padding:10px 14px;display:flex;align-items:center;gap:12px;font-size:17px;animation:entra .4s ease-out}
    .fp .quien{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .estado{font-size:14px;font-weight:800;padding:4px 10px;border-radius:999px;color:#111;white-space:nowrap}
    #svg{width:100%;height:100%}
    .aristas path,.interna{fill:none;stroke:#5b5f9e;stroke-width:3}
    .punteada{stroke-dasharray:8 7}
    .nodo rect{fill:#1c1e3a;stroke:#3a3d6b;stroke-width:3;transition:fill .3s,stroke .3s}
    .nodo text,.paso text,.flujo text{fill:#f4f4f8;font-size:20px;font-weight:700;text-anchor:middle;font-family:system-ui,sans-serif}
    .nodo text.ico{font-size:34px}
    .nodo text.mini{font-size:15px;font-weight:500;fill:#c8c9e6}
    .nodo.brilla rect{fill:#3a2e14;stroke:#ffb84d}
    .nodo.malo rect{stroke:#7a3340}
    .nodo.malo.brilla rect{fill:#4a1820;stroke:#ff6b6b}
    .flujo rect{fill:#15172e;stroke:#7c83ff;stroke-width:3;stroke-dasharray:10 6}
    .flujo text.tit{font-size:22px;fill:#b9bcff}
    .paso rect{fill:#1c1e3a;stroke:#3a3d6b;stroke-width:3;transition:fill .25s,stroke .25s}
    .paso text.izq{text-anchor:start;font-size:19px}
    .paso text.der{text-anchor:end;font-size:16px;fill:#ffb84d}
    .paso.ok rect{fill:#143a2a;stroke:#3ecf8e}
    .paso.mal rect{fill:#4a1820;stroke:#ff6b6b}
    .paso.dormido rect{fill:#13324a;stroke:#4dd0e1}
    .saga{fill:#ff9f43;font-size:17px;font-weight:800;text-anchor:end;opacity:0;transition:opacity .3s}
    .saga.ver{opacity:1}
    #metricas{background:#15172e;border-radius:16px;padding:14px;display:grid;gap:6px;align-content:start;font-size:16px;overflow:auto}
    #metricas h3{font-size:17px;color:#ffb84d;margin-top:6px}
    #metricas div{display:flex;justify-content:space-between;gap:8px}
    #metricas div b{font-variant-numeric:tabular-nums}
    #costo{font-size:30px;font-weight:900;color:#3ecf8e;text-align:center}
    #toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(120px);background:#ffb84d;color:#111;font-weight:800;font-size:20px;padding:14px 22px;border-radius:14px;transition:transform .4s;z-index:9}
    #toast.ver{transform:translateX(-50%)}
    #caosBanner{display:none;background:#ff6b6b;color:#111;font-weight:900;padding:4px 12px;border-radius:999px;font-size:16px}
    body.encaos #caosBanner{display:inline-block}
    @keyframes entra{from{transform:translateX(-20px);opacity:0}to{transform:none;opacity:1}}
    @keyframes pulso{50%{transform:scale(1.05)}}
  `, `<header>
      <div class="grow"><h1>🛍️ Tienda Serverless <span id="caosBanner">MODO CAOS</span></h1>
        <div class="sub">Escanea, compra una prenda y mira tu pedido viajar por la arquitectura.</div></div>
      <div class="kpi"><b id="kPedidos">0</b><small>pedidos</small></div>
      <div class="kpi"><b id="kConf">0</b><small>confirmados</small></div>
      <div class="kpi"><b id="kIngresos">$0</b><small>ventas</small></div>
      <div class="qr" id="qr"></div>
      <div class="botones"><button id="bVista">Ver arquitectura</button><span id="admin" class="botones"></span></div>
    </header>
    <section id="vistaVentas"><div style="display:grid;gap:18px;align-content:start"><div id="catalogo"></div><h2 style="font-size:20px;opacity:.8">Estado de los pedidos en el pipeline</h2><div id="tiles"></div></div><div id="feed"><h2>Últimos pedidos</h2><div id="lista" style="display:grid;gap:8px"></div></div></section>
    <section id="vistaArq">${DIAGRAMA}
      <aside id="metricas">
        <h3>Costo si fuera de pago (aprox.)</h3><div id="costo" style="display:block">$0.000000</div>
        <div style="font-size:13px;opacity:.75;display:block">Sin pedidos no corre nada: escala a cero y cuesta $0.</div>
        <h3>Escalado</h3>
        <div><span>Peticiones a la API</span><b id="mApi">0</b></div>
        <div><span>Instancias del Worker vistas</span><b id="mInst">0</b></div>
        <div><span>Datacenters</span><b id="mColos">-</b></div>
        <div><span>Última actividad</span><b id="mUlt">-</b></div>
        <h3>Cola</h3>
        <div><span>Encolados</span><b id="mEnc">0</b></div>
        <div><span>Lotes procesados</span><b id="mLotes">0</b></div>
        <div><span>Tamaño medio / máx.</span><b id="mTam">0 / 0</b></div>
        <div><span>Reintentos de la cola</span><b id="mRc">0</b></div>
        <div><span>Cola de muertos</span><b id="mDlq">0</b></div>
        <h3>Workflows</h3>
        <div><span>Iniciados</span><b id="mFlujos">0</b></div>
        <div><span>En proceso</span><b id="mVivos">0</b></div>
        <div><span>Reintentos de pago</span><b id="mRp">0</b></div>
        <div><span>Compensaciones (saga)</span><b id="mComp">0</b></div>
        <div><span>Notas con IA</span><b id="mIa">0</b></div>
        <div><span>Reportes del cron</span><b id="mCron">0</b></div>
      </aside>
    </section>
    <div id="toast"></div>`, QR_SCRIPT + COMUN + `
    pintarQR('qr', '/tienda');
    const clave = new URLSearchParams(location.search).get('clave');
    let productos = [], pedidos = new Map(), metricas = null, caos = false, ultimaActividad = 0;
    const pasoDe = new Map(); // id del pedido -> paso del Workflow donde está ahora

    $('bVista').onclick = () => { document.body.classList.toggle('arq'); $('bVista').textContent = document.body.classList.contains('arq') ? 'Ver ventas' : 'Ver arquitectura'; };
    document.addEventListener('keydown', (e) => { if (e.key === 'a' || e.key === 'A') $('bVista').click(); });

    async function admin(accion, extra = {}) {
      const r = await fetch('/api/tienda/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clave, accion, ...extra }) });
      if (!r.ok) alert('Clave incorrecta');
      return r.ok;
    }
    if (clave) {
      $('admin').innerHTML = '<button id="bCaos" class="sec">Modo caos: NO</button><button id="bReset" class="sec">Reiniciar</button>';
      $('bCaos').onclick = () => admin('caos', { valor: !caos });
      $('bReset').onclick = async () => { if (confirm('¿Borrar pedidos y reponer el stock?')) { await admin('reiniciar'); } };
    }
    function pintarCaos() {
      document.body.classList.toggle('encaos', caos);
      if ($('bCaos')) { $('bCaos').textContent = 'Modo caos: ' + (caos ? 'SÍ' : 'NO'); $('bCaos').className = caos ? 'caos' : 'sec'; }
    }

    // ---------- vista de ventas ----------
    function pintarCatalogo() {
      $('catalogo').innerHTML = productos.map(p => {
        const pct = Math.round(100 * p.stock / p.stock_inicial);
        return '<div class="card ' + (p.stock === 0 ? 'cero' : pct <= 34 ? 'bajo' : '') + '" id="card-' + p.id + '"><div class="top"><span class="emo">' + p.emoji + '</span><div><b>' + esc(p.nombre) + '</b><div class="st">$' + p.precio + '</div></div></div>' +
          '<div class="barra"><i style="width:' + pct + '%"></i></div><div class="st">' + (p.stock > 0 ? 'Stock: ' + p.stock + ' / ' + p.stock_inicial : '🚫 AGOTADO') + '</div></div>';
      }).join('');
    }
    function pintarLista() {
      const lista = [...pedidos.values()].sort((a, b) => b.creado - a.creado).slice(0, 11);
      $('lista').innerHTML = lista.map(p => {
        const prod = productos.find(x => x.id === p.producto) || {};
        const [txt, col] = ESTADOS[p.estado] || [p.estado, '#ccc'];
        return '<div class="fp"><span style="font-size:28px">' + (prod.emoji || '') + '</span><span class="quien"><b>' + esc(p.cliente) + '</b> · ' + esc(prod.nombre || '') + ' ' + p.talla + ' ' + p.color + '</span><span class="estado" style="background:' + col + '">' + txt + '</span></div>';
      }).join('');
      const todos = [...pedidos.values()];
      const cuenta = (f) => todos.filter(f).length;
      const tiles = [
        ['En cola', cuenta(p => p.estado === 'en_cola'), '#7c83ff'],
        ['En el Workflow', cuenta(p => ['procesando', 'pago', 'despacho'].includes(p.estado)), '#ffb84d'],
        ['Confirmados', cuenta(p => p.estado === 'confirmado'), '#3ecf8e'],
        ['Agotados', cuenta(p => p.estado === 'agotado'), '#ff6b6b'],
        ['Pago rechazado (saga)', cuenta(p => p.estado === 'pago_rechazado'), '#ff9f43'],
        ['Cola de muertos', cuenta(p => p.estado === 'fallido'), '#c77dff'],
      ];
      $('tiles').innerHTML = tiles.map(([n, v, c]) => '<div class="tile" style="--c:' + c + '"><b>' + v + '</b><span>' + n + '</span></div>').join('');
      const conf = todos.filter(p => p.estado === 'confirmado');
      $('kPedidos').textContent = metricas ? metricas.api : todos.length;
      $('kConf').textContent = metricas ? metricas.confirmados : conf.length;
      $('kIngresos').textContent = '$' + conf.reduce((s, p) => s + p.precio, 0);
    }

    // ---------- vista de arquitectura ----------
    const NS = 'http://www.w3.org/2000/svg';
    function viajar(ruta, color = '#ffb84d', etiqueta = '', ms = 700, alterminar) {
      const path = document.getElementById(ruta);
      if (!path || !document.body.classList.contains('arq')) { alterminar && alterminar(); return; }
      const largo = path.getTotalLength();
      const g = document.createElementNS(NS, 'g');
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', etiqueta ? 16 : 10); c.setAttribute('fill', color);
      c.setAttribute('style', 'filter:drop-shadow(0 0 8px ' + color + ')');
      g.appendChild(c);
      if (etiqueta) { const t = document.createElementNS(NS, 'text'); t.textContent = etiqueta; t.setAttribute('text-anchor', 'middle'); t.setAttribute('dy', '6'); t.setAttribute('style', 'font:800 17px system-ui;fill:#111'); g.appendChild(t); }
      $('puntos').appendChild(g);
      const t0 = performance.now();
      (function cuadro(ahora) {
        const k = Math.min(1, (ahora - t0) / ms);
        const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const pt = path.getPointAtLength(e * largo);
        g.setAttribute('transform', 'translate(' + pt.x + ',' + pt.y + ')');
        if (k < 1) requestAnimationFrame(cuadro); else { g.remove(); alterminar && alterminar(); }
      })(t0);
    }
    function brillar(id, clase = 'brilla', ms = 600) {
      const el = document.getElementById(id); if (!el) return;
      el.classList.remove('ok', 'mal', 'brilla', 'dormido'); void el.getBBox; el.classList.add(clase);
      clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove(clase), ms);
    }
    function moverA(id, paso) { if (paso) pasoDe.set(id, paso); else pasoDe.delete(id); contarPasos(); }
    function contarPasos() {
      const n = { stock: 0, pago: 0, ia: 0, sleep: 0, conf: 0 };
      for (const p of pasoDe.values()) n[p]++;
      for (const k in n) $('c-' + k).textContent = n[k] ? n[k] + ' aquí' : '';
    }

    function pintarMetricas() {
      const m = metricas; if (!m) return;
      $('mApi').textContent = m.api; $('mInst').textContent = m.instancias.length;
      $('mColos').textContent = m.colos.join(', ') || '-';
      $('mEnc').textContent = m.encolados; $('mLotes').textContent = m.lotes;
      $('mTam').textContent = (m.lotes ? (m.mensajesEnLotes / m.lotes).toFixed(1) : 0) + ' / ' + m.loteMax;
      $('mRc').textContent = m.reintentosCola; $('mDlq').textContent = m.dlq;
      $('mFlujos').textContent = m.flujos; $('mVivos').textContent = Math.max(0, m.flujos - (m.terminados - m.dlq));
      $('mRp').textContent = m.reintentosPago; $('mComp').textContent = m.compensaciones;
      $('mIa').textContent = m.ia; $('mCron').textContent = m.cron;
      const enCola = Math.max(0, m.encolados - m.flujos - m.dlq);
      $('t-cola').textContent = enCola + ' en cola'; $('t-dlq').textContent = m.dlq + ' mensajes';
      $('t-cel').textContent = m.api + ' pedidos';
      $('t-api').textContent = m.instancias.length + ' instancia(s) · ' + (m.colos.join(' ') || '');
      // Precios de pago de Cloudflare (aprox.): Workers $0.30/M peticiones, Queues $0.40/M operaciones,
      // Durable Objects $0.15/M peticiones, Workers AI $0.011 por 1.000 neuronas (~5 por nota).
      const invocaciones = m.api + m.lotes + m.pasos + m.cron + m.flujos;
      const costo = invocaciones * 0.30 / 1e6 + (m.encolados * 3 + m.reintentosCola * 2) * 0.40 / 1e6 + (m.pasos + m.api + m.lotes) * 0.15 / 1e6 + m.ia * 5 * 0.011 / 1000;
      $('costo').textContent = '$' + costo.toFixed(6);
    }
    setInterval(() => { $('mUlt').textContent = ultimaActividad ? 'hace ' + Math.round((Date.now() - ultimaActividad) / 1000) + ' s' : '-'; }, 1000);

    function toast(txt) { $('toast').textContent = txt; $('toast').classList.add('ver'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('ver'), 3500); }

    function alEvento(ev) {
      if (ev.metricas) metricas = ev.metricas;
      if (ev.t !== 'caos' && ev.t !== 'reinicio') ultimaActividad = Date.now();
      if (ev.t === 'reinicio') { pedidos.clear(); pasoDe.clear(); contarPasos(); return cargar(); }
      if (ev.t === 'caos') { caos = ev.caos; pintarCaos(); toast(caos ? '🔥 Modo caos: los próximos pedidos tendrán reintentos, cola de muertos y pagos rechazados' : 'Modo caos desactivado'); return; }
      const p = ev.id && pedidos.get(ev.id);
      switch (ev.t) {
        case 'api':
          pedidos.set(ev.pedido.id, ev.pedido);
          brillar('n-cel');
          viajar('e-cel-api', '#ffb84d', '', 600, () => { brillar('n-api'); viajar('e-api-cola', '#ffb84d', '', 600, () => brillar('n-cola')); });
          viajar('e-api-tab', '#7c83ff', '', 900, () => viajar('e-tab-pro', '#7c83ff', '', 500));
          break;
        case 'lote':
          viajar('e-cola-cons', '#7c83ff', String(ev.n), 800, () => brillar('n-cons'));
          $('t-cons').textContent = 'último lote: ' + ev.n + ' msg';
          break;
        case 'reintento_cola':
          viajar('e-cons-cola', '#ff6b6b', '↻', 900, () => brillar('n-cola'));
          break;
        case 'dlq':
          if (p) p.estado = 'fallido';
          viajar('e-cola-dlq', '#ff6b6b', '☠', 900, () => brillar('n-dlq', 'brilla', 1500));
          moverA(ev.id, null);
          break;
        case 'flujo':
          if (p) p.estado = 'procesando';
          viajar('e-cons-flujo', '#3ecf8e', '', 800, () => brillar('s-stock'));
          moverA(ev.id, 'stock');
          break;
        case 'paso':
          if (ev.paso === 'stock') {
            const prod = productos.find(x => x.id === ev.producto);
            if (prod) { prod.stock = ev.stock; pintarCatalogo(); const c = $('card-' + prod.id); c && c.classList.add('pulso'); }
            brillar('s-stock', ev.ok ? 'ok' : 'mal'); viajar('e-stock-d1', '#3ecf8e', '', 500, () => brillar('n-d1'));
            if (ev.ok) { if (p) p.estado = 'pago'; moverA(ev.id, 'pago'); }
          } else if (ev.paso === 'pago') {
            brillar('s-pago', ev.ok ? 'ok' : 'mal', ev.ok ? 600 : 900);
            if (ev.ok) moverA(ev.id, 'ia');
          } else if (ev.paso === 'ia') {
            brillar('s-ia', 'ok'); viajar('e-ia-ai', '#c77dff', '', 500, () => brillar('n-ai'));
            $('t-ai').textContent = ev.ia ? (ev.modelo || '').split('/').pop() : '⚠ respaldo: ver consola';
            if (!ev.ia && ev.error) { console.warn('Nota sin IA:', ev.error); if (!alEvento.avisoIA) { alEvento.avisoIA = 1; toast('⚠ La IA no respondió, se usó una frase de respaldo: ' + ev.error.slice(0, 90)); } }
            if (p) { p.estado = 'despacho'; p.nota = ev.nota; }
            moverA(ev.id, 'sleep'); brillar('s-sleep', 'dormido', 3000);
          }
          break;
        case 'compensacion': {
          const prod = productos.find(x => x.id === ev.producto);
          if (prod && ev.stock != null) { prod.stock = ev.stock; pintarCatalogo(); }
          $('t-saga').classList.add('ver'); setTimeout(() => $('t-saga').classList.remove('ver'), 2500);
          brillar('s-pago', 'mal', 1500);
          break;
        }
        case 'fin':
          if (p) { p.estado = ev.estado; if (ev.nota) p.nota = ev.nota; }
          if (ev.estado === 'confirmado') { brillar('s-conf', 'ok'); viajar('e-conf-d1', '#3ecf8e', '', 700, () => brillar('n-d1')); }
          if (ev.estado === 'agotado') brillar('s-stock', 'mal', 1200);
          moverA(ev.id, null);
          break;
        case 'cron':
          brillar('n-cron', 'brilla', 1500); viajar('e-cron-d1', '#4dd0e1', '', 900, () => brillar('n-d1'));
          toast('⏰ Cron: en el último minuto hubo ' + ev.pedidos + ' pedidos y $' + ev.ingresos + ' en ventas');
          break;
      }
      pintarLista(); pintarMetricas();
    }

    async function cargar() {
      const d = await (await fetch('/api/tienda/estado')).json();
      productos = d.productos; caos = d.caos; metricas = d.metricas;
      pedidos.clear();
      for (const p of d.pedidos) pedidos.set(p.id, p);
      pintarCatalogo(); pintarLista(); pintarMetricas(); pintarCaos();
    }
    cargar();
    conectarTablero({ rol: 'pantalla' }, alEvento, (ok) => { if (ok) cargar(); });
  `);
}
