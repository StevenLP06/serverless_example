// Páginas de la demo 3: tienda de ropa con pipeline de eventos.
// Marca ficticia: LOTE (un "lote" de ropa limitada y, a la vez, el lote de
// mensajes que procesa el consumidor de la cola).
import { pagina, QR_SCRIPT } from "./paginas.js";

// Fuentes de Google sin bloquear el render: si tardan (o no hay internet) la
// página se pinta al instante con las fuentes del sistema y luego se cambian.
const FUENTES = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Big+Shoulders:opsz,wght@72,800;72,900&display=swap" media="print" onload="this.media='all'">`;

// Paleta y tipos compartidos por el celular y el proyector.
const TOKENS = `
  :root{
    color-scheme:dark;
    --niebla:#0E1030;--papel:#191C45;--tinta:#4446F5;--tinta2:#2E30C4;--acento:#9496FF;--grafito:#EEF0FA;--gris:#A6ABCB;
    --linea:#343970;--oscuro:#1A1B24;--kraft:#D9BC8C;--kraft2:#B8965E;--bermellon:#E0452B;--rojo-claro:#FF8F7A;--senal:#FFD23F;
    --fd:'Big Shoulders','Arial Narrow','Roboto Condensed',Impact,sans-serif;
    --fb:'Atkinson Hyperlegible',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
  }
  body{background:var(--niebla);color:var(--grafito);font-family:var(--fb);line-height:1.45;-webkit-tap-highlight-color:transparent;-webkit-font-smoothing:antialiased}
  button{font:inherit;color:inherit;cursor:pointer}
  :focus-visible{outline:3px solid var(--tinta);outline-offset:3px}
  .estado{display:inline-flex;align-items:center;gap:7px;font-weight:700;border-radius:999px;background:var(--niebla);color:var(--grafito);white-space:nowrap}
  .estado::before{content:'';width:9px;height:9px;border-radius:50%;background:var(--c,#9aa0b5);flex:none}
  @media (prefers-reduced-motion:reduce){
    *,*::before,*::after{animation-duration:.01ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:.01ms!important;transition-delay:0s!important;scroll-behavior:auto!important}
  }
`;

const COMUN = `
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COLOR_CSS = { negro: '#222', blanco: '#f4f4f4', rojo: '#d7263d', azul: '#1b6fd8', verde: '#2a9d5c', beige: '#d8c3a0' };
  const ESTADOS = {
    en_cola: ['En cola', '#8A8FF0'], procesando: ['Reservando stock', '#E0B000'], pago: ['Cobrando', '#E0B000'],
    despacho: ['Preparando despacho', '#4FC3D6'], confirmado: ['Confirmado', '#7476FF'], agotado: ['Agotado', '#E0452B'],
    pago_rechazado: ['Pago rechazado', '#E0452B'], fallido: ['Falló (DLQ)', '#E0452B'],
  };
  const reanimar = (el, clase) => { el.classList.remove(clase); void el.offsetWidth; el.classList.add(clase); };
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
  return pagina("Tienda Serverless", TOKENS + `
    body{font-size:16px}
    main{max-width:560px;margin:0 auto;padding:0 18px 72px;display:grid;gap:28px}

    /* Barra superior */
    .barra{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;background:var(--niebla);border-bottom:1px solid var(--linea)}
    .marca{display:flex;align-items:baseline;gap:10px;font-family:var(--fd);font-weight:900;font-size:30px;line-height:1;color:var(--acento);letter-spacing:.02em}
    .marca small{font-family:var(--fb);font-weight:700;font-size:13px;letter-spacing:0;color:var(--gris)}
    #conexion{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--gris)}
    #conexion::before{content:'';width:8px;height:8px;border-radius:50%;background:var(--linea)}
    #conexion.on{color:var(--acento)}
    #conexion.on::before{background:var(--acento);animation:late 2s ease-in-out infinite}
    #conexion.off{color:var(--bermellon)}
    #conexion.off::before{background:var(--bermellon)}

    /* Portada */
    .hero{padding-top:24px;display:grid;gap:12px}
    .hero h1{font-family:var(--fd);font-weight:900;font-size:clamp(46px,13.5vw,84px);line-height:.88;text-transform:uppercase;color:var(--acento);letter-spacing:-.005em}
    .hero h1 span{display:block;white-space:nowrap}
    .hero h1 span+span{color:var(--grafito)}
    .hero p{font-size:16px;color:var(--gris);max-width:36ch}

    /* Catálogo: etiquetas colgantes */
    #productos{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}
    .prod{position:relative;display:flex;flex-direction:column;border:0;background:none;padding:26px 0 0;text-align:left;transform-origin:50% 0;transform:rotate(var(--r));
      transition:transform .4s cubic-bezier(.3,1.5,.5,1);animation:colgar .75s cubic-bezier(.25,1.35,.5,1) backwards;animation-delay:calc(var(--i) * 85ms + 150ms)}
    .prod::before{content:'';position:absolute;z-index:2;left:50%;top:0;width:2px;height:44px;margin-left:-1px;background:var(--grafito);opacity:.6;border-radius:1px}
    .prod .cuerpo{position:relative;display:grid;gap:2px;flex:1;align-content:start;padding:30px 14px 14px;background:var(--kraft);color:var(--oscuro);
      clip-path:polygon(24% 0,76% 0,100% 13%,100% 100%,0 100%,0 13%);transition:background .25s,color .25s,transform .15s}
    .prod .ojal{position:absolute;top:12px;left:50%;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--niebla);box-shadow:inset 0 1px 2px rgba(0,0,0,.35)}
    .prod .emo{display:block;text-align:center;font-size:52px;line-height:1;margin:2px 0 10px}
    .prod .nom{font-weight:700;font-size:15px;line-height:1.2;min-height:2.4em}
    .prod .pie{display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-top:4px}
    .prod .precio{font-family:var(--fd);font-weight:900;font-size:30px;line-height:1}
    .prod .stock{font-size:13px;color:#5E4A24}
    .prod.pocas .stock{color:#A32A14;font-weight:700}
    .prod .stock.cambia{animation:salto .5s cubic-bezier(.3,1.6,.5,1)}
    .prod:active .cuerpo{transform:scale(.97)}
    .prod.sel{transform:rotate(0deg) translateY(-6px)}
    .prod.sel .cuerpo{background:var(--tinta);color:#fff}
    .prod.sel .stock{color:#fff;opacity:.85}
    .prod.sel::before{opacity:.85}
    .prod:focus-visible{outline:none}
    .prod:focus-visible .cuerpo{box-shadow:inset 0 0 0 3px var(--tinta)}
    .prod.sel:focus-visible .cuerpo{box-shadow:inset 0 0 0 3px #fff}
    .prod .cinta{display:none;position:absolute;z-index:3;left:-8%;right:-8%;top:52%;padding:3px 0;background:var(--bermellon);color:#fff;text-align:center;
      font-family:var(--fd);font-weight:900;font-size:22px;letter-spacing:.04em;text-transform:uppercase;transform:rotate(-11deg)}
    .prod.agotado{cursor:default}
    .prod.agotado .cuerpo{background:#2A2E5C;color:var(--gris)}
    .prod.agotado .emo{filter:grayscale(1);opacity:.45}
    .prod.agotado .stock{color:var(--gris)}
    .prod.agotado .cinta{display:block;animation:cinta .5s cubic-bezier(.3,1.5,.5,1) backwards}

    /* Panel de compra: etiqueta de lavado cosida */
    #compra{display:none;position:relative;gap:18px;padding:24px 20px 20px;background:var(--papel);border-radius:6px;box-shadow:0 1px 0 var(--linea),0 22px 44px -28px rgba(0,0,0,.8)}
    #compra::before{content:'';position:absolute;inset:7px;border:1.5px dashed rgba(148,150,255,.35);border-radius:3px;pointer-events:none}
    #compra.abierto{display:grid;animation:abre .5s cubic-bezier(.2,.9,.3,1) backwards}
    #compra.cambio #elegido{animation:cambia .4s cubic-bezier(.2,.9,.3,1)}
    #elegido{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:14px}
    #elegido .emo{font-size:44px;line-height:1}
    #elegido .nom{display:block;font-family:var(--fd);font-weight:900;font-size:28px;line-height:.95;text-transform:uppercase}
    #elegido .precio{font-size:15px;color:var(--gris)}
    .grupo{display:grid;gap:8px}
    .etq{display:flex;justify-content:space-between;align-items:baseline;font-size:14px;color:var(--gris)}
    .etq b{color:var(--grafito);font-size:14px}
    .seg{position:relative;display:grid;grid-template-columns:repeat(4,1fr);padding:4px;background:var(--niebla);border-radius:10px}
    .seg .ind{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px) / 4);border-radius:7px;background:var(--tinta);
      transform:translateX(calc(var(--idx,1) * 100%));transition:transform .38s cubic-bezier(.3,1.35,.5,1)}
    .chip{position:relative;z-index:1;border:0;background:none;padding:10px 0;font-family:var(--fd);font-weight:900;font-size:22px;line-height:1;transition:color .2s}
    .chip.sel{color:#fff}
    .fila{display:flex;gap:12px;flex-wrap:wrap}
    .sw{width:40px;height:40px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.28);transition:transform .25s cubic-bezier(.3,1.6,.5,1),box-shadow .2s}
    .sw.sel{transform:scale(1.1);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.28),0 0 0 3px var(--papel),0 0 0 5.5px var(--acento)}
    input{width:100%;font:inherit;font-size:17px;padding:12px 14px;border-radius:10px;border:1.5px solid var(--linea);background:var(--niebla);color:var(--grafito);transition:border-color .2s}
    input::placeholder{color:#7C82AA}
    input:focus{outline:none;border-color:var(--acento)}

    #comprar{position:relative;overflow:hidden;height:62px;border:0;border-radius:10px;background:var(--tinta);color:#fff;box-shadow:0 4px 0 var(--tinta2);
      font-family:var(--fd);font-weight:900;font-size:27px;letter-spacing:.03em;text-transform:uppercase;transition:transform .12s,box-shadow .12s,background .3s}
    #comprar:active{transform:translateY(3px);box-shadow:0 1px 0 var(--tinta2)}
    #comprar:disabled{cursor:progress}
    #comprar .l{position:absolute;z-index:1;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;transition:transform .4s cubic-bezier(.3,1.25,.4,1),opacity .25s}
    #comprar .l-env,#comprar .l-ok{transform:translateY(100%);opacity:0}
    #comprar.enviando .l-base,#comprar.listo .l-base{transform:translateY(-100%);opacity:0}
    #comprar.enviando .l-env,#comprar.listo .l-ok{transform:none;opacity:1}
    #comprar.listo{background:#fff;color:var(--oscuro);box-shadow:0 4px 0 #9496C8}
    #comprar.enviando::after{content:'';position:absolute;top:0;bottom:0;left:-40px;right:0;background:repeating-linear-gradient(-45deg,rgba(255,255,255,.16) 0 12px,transparent 12px 24px);animation:rayas .7s linear infinite}
    #comprar.error{animation:sacude .45s}
    #aviso{font-size:14px;line-height:1.4;color:var(--gris)}
    #aviso:empty{display:none}
    #aviso.ok{color:var(--acento)}
    #aviso.mal{color:var(--rojo-claro);background:rgba(224,69,43,.14);padding:10px 12px;border-radius:6px;border-left:4px solid var(--bermellon);animation:aparece .3s ease-out}

    /* Mis pedidos: tickets */
    #titMis{font-family:var(--fd);font-weight:900;font-size:40px;line-height:.9;text-transform:uppercase;color:var(--acento);margin-bottom:-12px}
    #mis{display:grid;gap:16px}
    .pedido{position:relative;display:grid;gap:16px;padding:22px 16px 16px;background:var(--papel);border-radius:0 0 6px 6px;box-shadow:0 20px 40px -26px rgba(0,0,0,.85)}
    .pedido::before{content:'';position:absolute;left:0;right:0;top:-5px;height:6px;background:radial-gradient(circle at 6px 6px,transparent 4px,var(--papel) 4.5px) 0 0/12px 6px repeat-x}
    .pedido.nuevo{animation:imprime .7s cubic-bezier(.2,.9,.3,1) backwards}
    .cab{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px}
    .cab>div{flex:1 1 150px;min-width:0}
    .pemo{display:grid;place-items:center;width:48px;height:48px;border-radius:8px;background:var(--niebla);font-size:30px}
    .pnom{display:block;font-size:16px;line-height:1.2}
    .pdet{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--gris)}
    .pdot{width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
    .pedido .estado{font-size:13px;padding:5px 11px 5px 9px;margin-left:auto}
    .pedido.vivo .estado::before{animation:late 1.2s ease-in-out infinite}

    .linea{position:relative}
    .linea ol{position:relative;list-style:none;display:grid;grid-template-columns:repeat(5,1fr)}
    .linea li{display:grid;justify-items:center;align-content:start;gap:7px;text-align:center;font-size:11.5px;line-height:1.15;color:var(--gris);padding:0 2px}
    .linea li i{position:relative;z-index:1;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--papel);border:2px solid var(--linea);transition:background .3s,border-color .3s}
    .linea li.ok{color:var(--grafito)}
    .linea li.ok i{background:var(--tinta);border-color:var(--tinta);animation:pop .5s cubic-bezier(.3,1.7,.5,1) backwards;animation-delay:calc(var(--k) * 70ms + 260ms)}
    .linea li.ok i::after{content:'';width:5px;height:9px;margin-top:-2px;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
    .linea li.act{color:var(--acento);font-weight:700}
    .linea li.act i{border-color:var(--acento)}
    .linea li.act i::before{content:'';position:absolute;inset:-6px;border-radius:50%;border:2px solid var(--acento);animation:onda 1.4s ease-out infinite}
    .linea li.mal{color:var(--rojo-claro);font-weight:700}
    .linea li.mal i{background:var(--bermellon);border-color:var(--bermellon);animation:pop .5s cubic-bezier(.3,1.7,.5,1) .3s backwards}
    .linea li.mal i::before,.linea li.mal i::after{content:'';position:absolute;width:10px;height:2px;background:#fff;border-radius:1px;transform:rotate(45deg)}
    .linea li.mal i::after{transform:rotate(-45deg)}
    .pista{position:absolute;left:10%;right:10%;top:9px;height:2px;background:var(--linea)}
    .relleno{position:absolute;inset:0;background:var(--tinta);transform-origin:0 50%;transform:scaleX(calc(var(--alc,0) / 4));transition:transform .9s cubic-bezier(.55,0,.2,1)}
    .viaje{position:absolute;top:-1px;bottom:-1px;left:0;width:25%;overflow:hidden;opacity:0;transform:translateX(calc(var(--alc,0) * 100%));transition:transform .9s cubic-bezier(.55,0,.2,1),opacity .3s}
    .viaje::before{content:'';position:absolute;top:0;bottom:0;left:0;width:45%;background:linear-gradient(90deg,transparent,var(--acento),transparent);animation:recorre 1.1s linear infinite}
    .pedido.vivo .viaje{opacity:1}
    .pedido.mal .viaje{opacity:1;background:repeating-linear-gradient(90deg,var(--bermellon) 0 5px,transparent 5px 9px)}
    .pedido.mal .viaje::before{display:none}
    .pedido.tropiezo .viaje::before{background:linear-gradient(90deg,transparent,var(--bermellon),transparent)}
    .pedido.tropiezo .linea li.act i{animation:sacude .45s}
    .pedido.tropiezo .linea li.act i::before{border-color:var(--bermellon)}

    .nota{font-size:15px;line-height:1.45;background:var(--niebla);padding:11px 13px;border-radius:2px 14px 14px 14px;animation:aparece .45s cubic-bezier(.2,.9,.3,1)}
    .pedido.mal .nota{background:rgba(224,69,43,.14)}
    .log{list-style:none;display:grid;gap:3px;padding-top:12px;border-top:1px dashed var(--linea);font-size:12.5px;line-height:1.35;color:var(--gris)}
    .pedido [hidden]{display:none}
    .pedido.hecho,.pedido.mal{padding-bottom:64px}
    .sello{position:absolute;right:14px;bottom:14px;padding:3px 10px 1px;border:3px solid currentColor;border-radius:6px;color:var(--acento);opacity:.92;pointer-events:none;
      font-family:var(--fd);font-weight:900;font-size:24px;letter-spacing:.04em;text-transform:uppercase;transform:rotate(-8deg);background:rgba(25,28,69,.85)}
    .pedido.mal .sello{color:var(--rojo-claro)}
    .pedido.sellar .sello{animation:sella .55s cubic-bezier(.3,1.5,.5,1) backwards}
    .pedido.sellar.hecho{animation:golpe .5s ease-out}

    @keyframes colgar{from{opacity:0;transform:translateY(-34px) rotate(calc(var(--r) * -6))}55%{opacity:1}}
    @keyframes cinta{from{opacity:0;transform:rotate(-11deg) scaleX(.2)}}
    @keyframes salto{40%{transform:translateY(-5px)}}
    @keyframes abre{from{opacity:0;transform:translateY(16px) scale(.98)}}
    @keyframes cambia{from{opacity:.2;transform:translateX(-12px)}}
    @keyframes rayas{to{transform:translateX(34px)}}
    @keyframes sacude{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
    @keyframes aparece{from{opacity:0;transform:translateY(6px)}}
    @keyframes imprime{from{opacity:0;transform:translateY(-18px);clip-path:inset(0 0 100% 0)}to{clip-path:inset(-10px 0 0 0)}}
    @keyframes pop{from{transform:scale(.3)}}
    @keyframes onda{from{transform:scale(.7);opacity:1}to{transform:scale(1.5);opacity:0}}
    @keyframes recorre{from{transform:translateX(-100%)}to{transform:translateX(230%)}}
    @keyframes late{50%{opacity:.3}}
    @keyframes sella{from{opacity:0;transform:rotate(-22deg) scale(2.4)}70%{opacity:.95}}
    @keyframes golpe{30%{transform:translateY(2px) scale(.995)}}
  `, FUENTES + `<header class="barra"><span class="marca">LOTE<small>Drop 06</small></span><span id="conexion">Conectando</span></header>
  <main>
    <section class="hero">
      <h1><span>Seis prendas.</span><span>Stock contado.</span></h1>
      <p>Elige una, define talla y color y sigue tu pedido mientras pasa por la cola y el flujo de la tienda. También lo verás en la pantalla grande.</p>
    </section>
    <section id="productos" aria-label="Catálogo"></section>
    <section id="compra" aria-label="Tu selección">
      <div id="elegido"></div>
      <div class="grupo"><div class="etq"><span>Talla</span><b id="nomTalla"></b></div><div class="seg" id="tallas" role="radiogroup" aria-label="Talla"></div></div>
      <div class="grupo"><div class="etq"><span>Color</span><b id="nomColor"></b></div><div class="fila" id="colores" role="radiogroup" aria-label="Color"></div></div>
      <label class="grupo"><span class="etq"><span>Nombre para el pedido</span></span><input id="cliente" maxlength="24" placeholder="Opcional, sale en la pantalla" autocomplete="given-name"></label>
      <button id="comprar" type="button"><span class="l l-base">Comprar <span id="precioBtn"></span></span><span class="l l-env">Enviando</span><span class="l l-ok">✓ Pedido en cola</span></button>
      <div id="aviso" role="status" aria-live="polite"></div>
    </section>
    <h2 id="titMis" style="display:none">Mis pedidos</h2>
    <section id="mis" aria-live="polite"></section>
  </main>`, COMUN + `
    let dispositivo = localStorage.getItem('dispositivo');
    if (!dispositivo) { dispositivo = crypto.randomUUID(); localStorage.setItem('dispositivo', dispositivo); }
    $('cliente').value = localStorage.getItem('autor') || '';
    let productos = [], pedidos = new Map(), sel = { producto: null, talla: 'M', color: 'negro' };
    const TALLAS = ['S', 'M', 'L', 'XL'];
    const PASOS = ['Recibido', 'En cola', 'Stock reservado', 'Pago aprobado', 'Confirmado'];
    // Hasta qué paso llegó cada estado y, si terminó mal, en cuál falló (el siguiente).
    const ALCANCE = { en_cola: 1, procesando: 1, pago: 2, despacho: 3, confirmado: 4, agotado: 1, pago_rechazado: 2, fallido: 1 };
    const FALLO = { agotado: 'Agotado', pago_rechazado: 'Pago rechazado', fallido: 'No procesado' };
    const SELLO = { confirmado: 'Confirmado', agotado: 'Agotado', pago_rechazado: 'Rechazado', fallido: 'Sin procesar' };
    const reducir = matchMedia('(prefers-reduced-motion: reduce)');
    const suave = () => (reducir.matches ? 'auto' : 'smooth');
    const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

    // ---------- catálogo (se crea una vez y luego solo se actualiza) ----------
    function pintarProductos() {
      const cont = $('productos');
      const mismos = cont.children.length === productos.length && productos.every((p, i) => cont.children[i].dataset.id === p.id);
      if (!mismos) {
        cont.innerHTML = productos.map((p, i) =>
          '<button type="button" class="prod" data-id="' + esc(p.id) + '" style="--i:' + i + ';--r:' + (i % 2 ? 1.6 : -1.3) + 'deg">' +
          '<span class="cuerpo"><span class="ojal"></span><span class="emo" aria-hidden="true">' + esc(p.emoji) + '</span><span class="nom">' + esc(p.nombre) + '</span>' +
          '<span class="pie"><span class="precio">$' + p.precio + '</span><span class="stock"></span></span></span>' +
          '<span class="cinta" aria-hidden="true">Agotado</span></button>').join('');
        cont.querySelectorAll('.prod').forEach(el => el.onclick = () => elegir(el.dataset.id));
      }
      productos.forEach((p, i) => {
        const el = cont.children[i], agot = p.stock <= 0, elegido = sel.producto === p.id;
        el.classList.toggle('agotado', agot); el.disabled = agot;
        el.classList.toggle('pocas', !agot && p.stock <= 3);
        el.classList.toggle('sel', elegido); el.setAttribute('aria-pressed', elegido);
        const st = el.querySelector('.stock');
        const txt = agot ? 'Sin stock' : p.stock === 1 ? 'Queda 1' : 'Quedan ' + p.stock;
        if (st.textContent !== txt) { const antes = st.textContent; st.textContent = txt; if (antes) reanimar(st, 'cambia'); }
      });
    }
    function elegir(id) {
      const p = productos.find(x => x.id === id);
      if (!p) return;
      const yaAbierto = $('compra').classList.contains('abierto');
      sel.producto = id;
      $('elegido').innerHTML = '<span class="emo" aria-hidden="true">' + esc(p.emoji) + '</span><span><span class="nom">' + esc(p.nombre) + '</span><span class="precio">$' + p.precio + '</span></span>';
      $('precioBtn').textContent = '$' + p.precio;
      $('compra').classList.add('abierto');
      if (yaAbierto) reanimar($('compra'), 'cambio');
      pintarProductos();
      $('compra').scrollIntoView({ behavior: suave(), block: 'center' });
    }

    // ---------- talla y color ----------
    $('tallas').innerHTML = '<span class="ind" aria-hidden="true"></span>' + TALLAS.map(t => '<button type="button" class="chip" role="radio" data-t="' + t + '">' + t + '</button>').join('');
    $('colores').innerHTML = Object.entries(COLOR_CSS).map(([c, v]) => '<button type="button" class="sw" role="radio" title="' + c + '" aria-label="' + c + '" data-c="' + c + '" style="background:' + v + '"></button>').join('');
    function marcarOpciones() {
      document.querySelectorAll('#tallas .chip').forEach(b => { const s = b.dataset.t === sel.talla; b.classList.toggle('sel', s); b.setAttribute('aria-checked', s); });
      document.querySelectorAll('#colores .sw').forEach(b => { const s = b.dataset.c === sel.color; b.classList.toggle('sel', s); b.setAttribute('aria-checked', s); });
      $('tallas').style.setProperty('--idx', TALLAS.indexOf(sel.talla));
      $('nomTalla').textContent = sel.talla;
      $('nomColor').textContent = mayus(sel.color);
    }
    document.querySelectorAll('#tallas .chip').forEach(b => b.onclick = () => { sel.talla = b.dataset.t; marcarOpciones(); });
    document.querySelectorAll('#colores .sw').forEach(b => b.onclick = () => { sel.color = b.dataset.c; marcarOpciones(); });
    marcarOpciones();

    // ---------- comprar ----------
    function aviso(txt, tipo) { const a = $('aviso'); a.textContent = txt; a.className = tipo || ''; }
    $('comprar').onclick = async () => {
      if (!sel.producto) return;
      const b = $('comprar');
      localStorage.setItem('autor', $('cliente').value.trim());
      b.disabled = true; b.classList.remove('listo', 'error'); b.classList.add('enviando');
      aviso('Enviando tu pedido…');
      const t0 = performance.now();
      try {
        const r = await fetch('/api/tienda/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...sel, cliente: $('cliente').value.trim(), dispositivo }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'No se pudo enviar el pedido. Revisa tu conexión e inténtalo otra vez.');
        const ms = Math.round(performance.now() - t0);
        aviso('La API respondió 202 en ' + ms + ' ms (datacenter ' + d.colo + '). El resto ocurre en segundo plano: míralo en tu ticket.', 'ok');
        const p = pedidos.get(d.pedido.id) || { ...d.pedido, log: [] };
        p.log.push('API → 202 Aceptado en ' + ms + ' ms · encolado');
        pedidos.set(p.id, p); pintarPedidos();
        b.classList.add('listo'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('listo'), 1700);
        setTimeout(() => { const c = $('ped-' + p.id); c && c.scrollIntoView({ behavior: suave(), block: 'nearest' }); }, 400);
      } catch (e) {
        aviso(e.message === 'Failed to fetch' ? 'Sin conexión con la tienda. Revisa tu internet e inténtalo otra vez.' : e.message, 'mal');
        reanimar(b, 'error');
      }
      finally { b.classList.remove('enviando'); b.disabled = false; }
    };

    // ---------- tickets de pedido (uno por pedido, se actualizan en su sitio) ----------
    function crearTarjeta(p) {
      const el = document.createElement('article');
      el.className = 'pedido nuevo'; el.id = 'ped-' + p.id;
      el.innerHTML = '<div class="cab"><span class="pemo" aria-hidden="true"></span><div><b class="pnom"></b><span class="pdet"><i class="pdot"></i><span></span></span></div><span class="estado"></span></div>' +
        '<div class="linea"><div class="pista"><span class="relleno"></span><span class="viaje"></span></div><ol>' +
        PASOS.map((n, i) => '<li style="--k:' + i + '"><i></i><span>' + n + '</span></li>').join('') + '</ol></div>' +
        '<p class="nota" hidden></p><ul class="log" hidden></ul><span class="sello" hidden></span>';
      el.addEventListener('animationend', (e) => { if (e.target === el) el.classList.remove('nuevo'); });
      return el;
    }
    function actualizarTarjeta(el, p) {
      const prod = productos.find(x => x.id === p.producto) || {};
      const [txt, col] = ESTADOS[p.estado] || [p.estado, '#9aa0b5'];
      const fallo = FALLO[p.estado], hecho = p.estado === 'confirmado', alc = ALCANCE[p.estado] ?? 0;
      el.querySelector('.pemo').textContent = prod.emoji || '';
      el.querySelector('.pnom').textContent = prod.nombre || p.producto;
      el.querySelector('.pdot').style.background = COLOR_CSS[p.color] || '#ccc';
      el.querySelector('.pdet span').textContent = 'Talla ' + p.talla + ', ' + p.color;
      const est = el.querySelector('.estado'); est.textContent = txt; est.style.setProperty('--c', col);
      el.classList.toggle('mal', !!fallo); el.classList.toggle('hecho', hecho); el.classList.toggle('vivo', !fallo && !hecho);
      el.style.setProperty('--alc', alc);
      el.querySelectorAll('.linea li').forEach((li, i) => {
        const c = i <= alc ? 'ok' : i === alc + 1 ? (fallo ? 'mal' : 'act') : '';
        if (li.className !== c) li.className = c;
        li.lastChild.textContent = c === 'mal' ? fallo : PASOS[i];
      });
      const nota = el.querySelector('.nota');
      nota.hidden = !p.nota; if (nota.textContent !== (p.nota || '')) nota.textContent = p.nota || '';
      const log = el.querySelector('.log');
      const html = (p.log || []).slice(-4).map(l => '<li>' + esc(l) + '</li>').join('');
      if (log._h !== html) { log.innerHTML = html; log._h = html; }
      log.hidden = !html;
      const sello = el.querySelector('.sello'), s = SELLO[p.estado];
      sello.hidden = !s; if (s) sello.textContent = s;
      if (p._fx) {
        const fx = p._fx; p._fx = null;
        reanimar(el, fx); clearTimeout(el['_' + fx]); el['_' + fx] = setTimeout(() => el.classList.remove(fx), 1200);
      }
    }
    function pintarPedidos() {
      const lista = [...pedidos.values()].sort((a, b) => b.creado - a.creado);
      $('titMis').style.display = lista.length ? 'block' : 'none';
      const cont = $('mis');
      const ids = new Set(lista.map(p => 'ped-' + p.id));
      [...cont.children].forEach(el => { if (!ids.has(el.id)) el.remove(); });
      lista.forEach((p, i) => {
        let el = document.getElementById('ped-' + p.id), nuevo = false;
        if (!el) { el = crearTarjeta(p); nuevo = true; }
        if (cont.children[i] !== el) cont.insertBefore(el, cont.children[i] || null);
        if (nuevo) void el.offsetWidth; // pinta la línea vacía para que luego avance con transición
        actualizarTarjeta(el, p);
      });
    }

    function alEvento(ev) {
      if (ev.t === 'reinicio') { pedidos.clear(); cargar(); return; }
      if (ev.t === 'stock') { const p = productos.find(x => x.id === ev.producto); if (p) { p.stock = ev.stock; pintarProductos(); } return; }
      const p = ev.id && pedidos.get(ev.id) || (ev.pedido && pedidos.get(ev.pedido.id));
      if (!p) { if (ev.t === 'api') { pedidos.set(ev.pedido.id, { ...ev.pedido, log: [] }); pintarPedidos(); } return; }
      p.log = p.log || [];
      if (ev.t === 'flujo') { p.estado = 'procesando'; p.log.push('Consumidor sacó el pedido de la cola → Workflow iniciado'); }
      if (ev.t === 'reintento_cola') { p.log.push('⚠️ El consumidor falló, la cola lo reintentará (intento ' + ev.intento + ')'); p._fx = 'tropiezo'; }
      if (ev.t === 'paso' && ev.paso === 'stock') { if (ev.ok) { p.estado = 'pago'; p.log.push('Stock reservado (quedan ' + ev.stock + ')'); } }
      if (ev.t === 'paso' && ev.paso === 'pago') { p.log.push(ev.ok ? 'Pago aprobado (intento ' + ev.intento + ')' : '⚠️ Pago falló (intento ' + ev.intento + '), el Workflow reintenta…'); if (!ev.ok) p._fx = 'tropiezo'; }
      if (ev.t === 'paso' && ev.paso === 'ia') { p.estado = 'despacho'; p.nota = ev.nota; p.log.push('Nota de estilo ' + (ev.ia ? 'generada con IA' : 'de respaldo') + ' · despacho (el flujo duerme 3 s)'); }
      if (ev.t === 'compensacion') p.log.push('↩️ Saga: se devolvió el stock');
      if (ev.t === 'fin' || ev.t === 'dlq') { p.estado = ev.estado; if (ev.nota) p.nota = ev.nota; p.log.push('Fin: ' + (ESTADOS[ev.estado] || [ev.estado])[0]); p._fx = 'sellar'; }
      pintarPedidos();
    }

    async function cargar() {
      const d = await (await fetch('/api/tienda/estado?dispositivo=' + dispositivo)).json();
      productos = d.productos;
      for (const p of d.pedidos) pedidos.set(p.id, { ...(pedidos.get(p.id) || { log: [] }), ...p });
      pintarProductos(); pintarPedidos();
    }
    cargar();
    conectarTablero({ rol: 'cliente', dispositivo }, alEvento, (ok) => {
      const c = $('conexion'); c.textContent = ok ? 'En vivo' : 'Reconectando'; c.className = ok ? 'on' : 'off';
      if (ok) cargar();
    });
  `);
}

// ---------------------------------------------------------------------------
// Proyector: panel de ventas + diagrama de arquitectura animado
// ---------------------------------------------------------------------------

const DIAGRAMA = `
<svg id="svg" viewBox="0 0 1600 760" preserveAspectRatio="xMidYMid meet">
  <defs>
    <marker id="fl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#6A70A8"/></marker>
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

  <g class="nodo" id="n-cel"><rect x="20" y="320" width="150" height="120" rx="14"/><text x="95" y="370" class="ico">📱</text><text x="95" y="410">Celulares</text><text x="95" y="430" class="mini" id="t-cel">0 pedidos</text></g>
  <g class="nodo api" id="n-api"><rect x="285" y="320" width="170" height="120" rx="14"/><text x="370" y="362" class="ico">⚡</text><text x="370" y="398">Worker API</text><text x="370" y="420" class="mini">edge · responde 202</text><text x="370" y="470" class="mini" id="t-api"></text></g>
  <g class="nodo cola" id="n-cola"><rect x="545" y="320" width="170" height="120" rx="14"/><text x="630" y="362" class="ico">📬</text><text x="630" y="398">Cola "pedidos"</text><text x="630" y="422" class="mini" id="t-cola">0 en cola</text></g>
  <g class="nodo malo" id="n-dlq"><rect x="545" y="575" width="170" height="110" rx="14"/><text x="630" y="615" class="ico">🪦</text><text x="630" y="648">Cola de muertos</text><text x="630" y="670" class="mini" id="t-dlq">0 mensajes</text></g>
  <g class="nodo" id="n-cons"><rect x="805" y="320" width="170" height="120" rx="14"/><text x="890" y="362" class="ico">📦</text><text x="890" y="398">Consumidor</text><text x="890" y="422" class="mini" id="t-cons">lotes de hasta 10</text></g>
  <g class="nodo" id="n-tab"><rect x="545" y="60" width="170" height="100" rx="14"/><text x="630" y="98" class="ico">📡</text><text x="630" y="130">Durable Object</text><text x="630" y="150" class="mini">tablero · WebSocket</text></g>
  <g class="nodo" id="n-pro"><rect x="805" y="60" width="170" height="100" rx="14"/><text x="890" y="98" class="ico">🖥️</text><text x="890" y="130">Proyector</text><text x="890" y="150" class="mini">y celulares</text></g>

  <g class="flujo"><rect x="1040" y="80" width="340" height="650" rx="18"/><text x="1210" y="114" class="tit">Workflow por pedido</text></g>
  <g class="paso" id="s-stock"><rect x="1060" y="125" width="300" height="60" rx="10"/><text x="1080" y="162" class="izq">1. Reservar stock</text><text x="1345" y="162" class="der" id="c-stock"></text></g>
  <g class="paso" id="s-pago"><rect x="1060" y="245" width="300" height="60" rx="10"/><text x="1080" y="282" class="izq">2. Cobrar pago ↻</text><text x="1345" y="282" class="der" id="c-pago"></text></g>
  <g class="paso" id="s-ia"><rect x="1060" y="365" width="300" height="60" rx="10"/><text x="1080" y="402" class="izq">3. Nota de estilo (IA)</text><text x="1345" y="402" class="der" id="c-ia"></text></g>
  <g class="paso" id="s-sleep"><rect x="1060" y="485" width="300" height="60" rx="10"/><text x="1080" y="522" class="izq">4. Despacho · sleep 💤</text><text x="1345" y="522" class="der" id="c-sleep"></text></g>
  <g class="paso" id="s-conf"><rect x="1060" y="605" width="300" height="60" rx="10"/><text x="1080" y="642" class="izq">5. Confirmar</text><text x="1345" y="642" class="der" id="c-conf"></text></g>
  <path d="M1210,185 L1210,245 M1210,305 L1210,365 M1210,425 L1210,485 M1210,545 L1210,605" class="interna" marker-end="url(#fl)"/>
  <text x="1015" y="285" class="saga" id="t-saga">↩ saga: devolver stock</text>

  <g class="nodo" id="n-d1"><rect x="1430" y="120" width="160" height="95" rx="14"/><text x="1510" y="158" class="ico">🗄️</text><text x="1510" y="195">D1 (SQL)</text></g>
  <g class="nodo" id="n-ai"><rect x="1430" y="350" width="160" height="95" rx="14"/><text x="1510" y="388" class="ico">🤖</text><text x="1510" y="425">Workers AI</text><text x="1510" y="470" class="mini" id="t-ai"></text></g>
  <g class="nodo" id="n-cron"><rect x="1430" y="560" width="160" height="110" rx="14"/><text x="1510" y="598" class="ico">⏰</text><text x="1510" y="632">Cron 1/min</text><text x="1510" y="654" class="mini" id="t-cron">reporte de ventas</text></g>
  <g id="puntos"></g>
</svg>`;

export function paginaTiendaPantalla() {
  return pagina("Tienda Serverless · Proyector", TOKENS + `
    body{overflow:hidden;font-size:18px}

    /* Cabecera: banda de tinta (se vuelve bermellón en modo caos) */
    header{position:relative;height:160px;display:flex;align-items:center;gap:30px;padding:0 30px;background:var(--tinta);color:#fff;transition:background .4s}
    body.encaos header{background:var(--bermellon)}
    .logo{font-family:var(--fd);font-weight:900;font-size:104px;line-height:.78;letter-spacing:.01em}
    .logo small{display:block;font-family:var(--fb);font-weight:700;font-size:16px;letter-spacing:0;opacity:.85;margin-top:10px}
    .grow{flex:1;min-width:0}
    header h1{font-family:var(--fd);font-weight:900;font-size:44px;line-height:.95;text-transform:uppercase;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
    header .sub{font-size:19px;opacity:.92;margin-top:8px;max-width:46ch;line-height:1.3}
    #caosBanner{display:none;font-family:var(--fb);font-size:17px;font-weight:700;text-transform:none;background:var(--senal);color:var(--oscuro);padding:5px 14px;border-radius:999px;animation:late 1.2s ease-in-out infinite}
    body.encaos #caosBanner{display:inline-block}
    .kpi{min-width:118px;padding-left:16px;border-left:2px solid rgba(255,255,255,.3)}
    .kpi b{display:block;font-family:var(--fd);font-weight:900;font-size:68px;line-height:.88;font-variant-numeric:tabular-nums}
    .kpi b.salta{animation:salto .55s cubic-bezier(.3,1.6,.5,1)}
    .kpi small{font-size:16px;opacity:.88}
    .qr{padding:8px;border-radius:8px}
    .qr img{width:112px;height:112px}
    .qr span{font-size:11px;max-width:140px}
    .botones{display:flex;flex-direction:column;gap:8px}
    .botones button{font-weight:700;font-size:16px;padding:10px 16px;border:0;border-radius:8px;background:#fff;color:var(--tinta);transition:transform .12s}
    .botones button:active{transform:scale(.96)}
    .botones button.sec{background:transparent;color:#fff;box-shadow:inset 0 0 0 2px rgba(255,255,255,.55)}
    .botones button.caos{background:var(--senal);color:var(--oscuro)}

    #vistaVentas,#vistaArq{position:absolute;top:160px;left:0;right:0;bottom:0;padding:24px 30px}
    #vistaVentas{display:grid;grid-template-columns:1.3fr 1fr;gap:28px}
    #vistaArq{display:none;grid-template-columns:1fr 320px;gap:20px}
    body.arq #vistaVentas{display:none} body.arq #vistaArq{display:grid}
    .col{display:grid;gap:20px;align-content:start;min-height:0}
    .tit{font-family:var(--fd);font-weight:900;font-size:34px;line-height:1;text-transform:uppercase;color:var(--acento)}

    /* Catálogo: etiquetas con barra de stock */
    #catalogo{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;align-content:start}
    .card{position:relative;display:grid;gap:8px;padding:26px 16px 14px;background:var(--kraft);color:var(--oscuro);clip-path:polygon(16% 0,84% 0,100% 16%,100% 100%,0 100%,0 16%)}
    .card::before{content:'';position:absolute;top:9px;left:50%;width:11px;height:11px;margin-left:-5.5px;border-radius:50%;background:var(--niebla)}
    .card.pulso{animation:pulso .6s cubic-bezier(.3,1.5,.5,1)}
    .card .top{display:flex;align-items:center;gap:12px}
    .card .emo{font-size:44px;line-height:1}
    .card b{display:block;font-size:19px;line-height:1.15}
    .card .precio{font-family:var(--fd);font-weight:900;font-size:28px;line-height:1}
    .barra{height:10px;background:rgba(26,27,36,.15);border-radius:5px;overflow:hidden}
    .barra i{display:block;height:100%;background:var(--tinta);border-radius:5px}
    .card.bajo .barra i{background:#C24A12}
    .card .st{font-size:16px;color:#4A3A1C}
    .card.cero{background:#2A2E5C;color:var(--grafito)}
    .card.cero .emo{filter:grayscale(1);opacity:.45}
    .card.cero .st{color:var(--rojo-claro);font-weight:700}

    #tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
    .tile{background:var(--papel);border-radius:6px;padding:14px 18px;box-shadow:inset 6px 0 0 var(--c)}
    .tile b{display:block;font-family:var(--fd);font-weight:900;font-size:56px;line-height:1;font-variant-numeric:tabular-nums}
    .tile span{font-size:17px;color:var(--gris)}

    /* Feed: rollo de tickets */
    #feed{position:relative;display:grid;grid-template-rows:auto 1fr;gap:12px;align-content:start;overflow:hidden;background:var(--papel);padding:22px 22px 10px;border-radius:0 0 6px 6px;min-height:0}
    #feed::before{content:'';position:absolute;left:0;right:0;top:0;height:6px;background:radial-gradient(circle at 7px 0,var(--niebla) 4.5px,transparent 5px) 0 0/14px 6px repeat-x}
    #lista{display:grid;align-content:start}
    .fp{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:14px;padding:10px 0;border-bottom:1px dashed var(--linea);font-size:19px}
    .fp.nuevo{animation:entra .5s cubic-bezier(.2,.9,.3,1) backwards}
    .fp .emo{font-size:30px;line-height:1}
    .fp .quien{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .fp .quien span{color:var(--gris)}
    .fp .estado{font-size:16px;padding:5px 13px 5px 10px}
    /* Tickets fallidos: se despliegan para explicar por qué fallaron */
    .fp.falla{cursor:pointer;border-radius:6px;transition:background .2s}
    .fp.falla:hover,.fp.falla.abierto{background:rgba(224,69,43,.08)}
    .fp .porque{display:inline-grid;place-items:center;width:22px;height:22px;margin-left:2px;border-radius:50%;background:var(--bermellon);color:#fff;font-size:14px;font-weight:900;transition:transform .25s}
    .fp.abierto .porque{transform:rotate(180deg)}
    .explica{grid-column:1/-1;display:grid;gap:8px;margin:4px 0 2px;padding:14px 16px 14px 18px;border-radius:6px;background:var(--niebla);
      box-shadow:inset 5px 0 0 var(--c);font-size:16px;line-height:1.4;animation:despliega .35s cubic-bezier(.2,.9,.3,1)}
    .explica h4{font-family:var(--fd);font-weight:900;font-size:22px;line-height:1;text-transform:uppercase;color:var(--c)}
    .explica ol{display:grid;gap:4px;padding-left:22px;color:var(--grafito)}
    .explica ol li::marker{color:var(--c);font-weight:700}
    .explica .concepto{font-size:15px;color:var(--gris)}
    .explica .concepto b{color:var(--senal)}
    .explica code{font-size:14px;padding:1px 6px;border-radius:4px;background:var(--papel);color:var(--acento)}
    @keyframes despliega{from{opacity:0;transform:translateY(-8px)}}
    .vacio{color:var(--gris);font-size:19px;padding:12px 0}

    /* Diagrama */
    .lienzo{background:var(--papel);border-radius:6px;min-height:0;display:grid}
    #svg{width:100%;height:100%}
    .aristas path,.interna{fill:none;stroke:#565C96;stroke-width:3}
    .punteada{stroke-dasharray:8 7}
    .nodo rect{fill:#22264F;stroke:#7C82BE;stroke-width:2.5;transition:fill .3s,stroke .3s}
    .nodo text,.paso text,.flujo text{fill:var(--grafito);font-size:20px;font-weight:700;text-anchor:middle;font-family:var(--fb)}
    .nodo text{transition:fill .3s}
    .nodo text.ico{font-size:34px}
    .nodo text.mini{font-size:15px;font-weight:400;fill:var(--gris)}
    .nodo.brilla rect{fill:var(--senal);stroke:var(--senal)}
    .nodo.brilla text,.paso.brilla text{fill:var(--oscuro)}
    .nodo.malo rect{stroke:var(--bermellon);stroke-dasharray:7 5}
    .nodo.malo.brilla rect{fill:var(--bermellon);stroke-dasharray:none}
    .nodo.malo.brilla text{fill:#fff}
    .flujo rect{fill:rgba(68,70,245,.12);stroke:var(--acento);stroke-width:2.5;stroke-dasharray:10 6}
    .flujo text.tit{font-family:var(--fd);font-weight:900;font-size:30px;fill:var(--acento);text-transform:uppercase}
    .paso rect{fill:#22264F;stroke:#464B85;stroke-width:2.5;transition:fill .25s,stroke .25s}
    .paso text{transition:fill .25s}
    .paso text.izq{text-anchor:start;font-size:19px}
    .paso text.der{text-anchor:end;font-size:16px;fill:var(--acento)}
    .paso.brilla rect{fill:var(--senal);stroke:var(--senal)}
    .paso.ok rect{fill:var(--tinta);stroke:var(--tinta)}
    .paso.ok text{fill:#fff}
    .paso.mal rect{fill:var(--bermellon);stroke:var(--bermellon)}
    .paso.mal text{fill:#fff}
    .paso.dormido rect{fill:rgba(47,164,184,.28);stroke:#4FC3D6}
    .saga{fill:var(--rojo-claro);font-size:18px;font-weight:700;text-anchor:end;font-family:var(--fb);opacity:0;transition:opacity .3s}
    .saga.ver{opacity:1}

    #metricas{background:var(--papel);border-radius:6px;padding:18px;display:grid;gap:6px;align-content:start;font-size:16px;overflow:auto}
    #metricas h3{font-family:var(--fd);font-weight:900;font-size:24px;line-height:1;text-transform:uppercase;color:var(--acento);margin-top:10px}
    #metricas h3:first-child{margin-top:0}
    #metricas div{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px dotted var(--linea)}
    #metricas div b{font-variant-numeric:tabular-nums}
    #metricas #costo{display:block;border:0;font-family:var(--fd);font-weight:900;font-size:46px;line-height:1;color:var(--acento);font-variant-numeric:tabular-nums}
    #metricas .nota{display:block;border:0;font-size:14px;color:var(--gris)}

    #toast{position:fixed;left:50%;bottom:28px;z-index:9;max-width:80vw;transform:translateX(-50%) translateY(140px);background:#F7F8FB;color:var(--oscuro);font-weight:700;font-size:21px;
      padding:16px 24px;border-radius:8px;box-shadow:inset 6px 0 0 var(--senal),0 20px 40px -16px rgba(0,0,0,.8);transition:transform .45s cubic-bezier(.3,1.3,.5,1)}
    #toast.ver{transform:translateX(-50%)}

    @keyframes entra{from{transform:translateX(-24px);opacity:0}}
    @keyframes pulso{40%{transform:scale(1.05) rotate(-1deg)}}
    @keyframes salto{40%{transform:translateY(-8px)}}
    @keyframes late{50%{opacity:.55}}
  `, FUENTES + `<header>
      <div class="logo">LOTE<small>Drop 06</small></div>
      <div class="grow"><h1>Tienda serverless <span id="caosBanner">Modo caos activo</span></h1>
        <div class="sub">Escanea, compra una prenda y mira tu pedido viajar por la arquitectura.</div></div>
      <div class="kpi"><b id="kPedidos">0</b><small>pedidos</small></div>
      <div class="kpi"><b id="kConf">0</b><small>confirmados</small></div>
      <div class="kpi"><b id="kIngresos">$0</b><small>ventas</small></div>
      <div class="qr" id="qr"></div>
      <div class="botones"><button id="bVista">Ver arquitectura</button><span id="admin" class="botones"></span></div>
    </header>
    <section id="vistaVentas">
      <div class="col"><div id="catalogo"></div><h2 class="tit">Pedidos en el pipeline</h2><div id="tiles"></div></div>
      <div id="feed"><h2 class="tit">Últimos pedidos</h2><div id="lista"></div></div>
    </section>
    <section id="vistaArq"><div class="lienzo">${DIAGRAMA}</div>
      <aside id="metricas">
        <h3>Costo si fuera de pago</h3><div id="costo">$0.000000</div>
        <div class="nota">Aproximado. Sin pedidos no corre nada: escala a cero y cuesta $0.</div>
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
    <div id="toast" role="status"></div>`, QR_SCRIPT + COMUN + `
    pintarQR('qr', '/tienda');
    const clave = new URLSearchParams(location.search).get('clave');
    let productos = [], pedidos = new Map(), metricas = null, caos = false, ultimaActividad = 0;
    const pasoDe = new Map(); // id del pedido -> paso del Workflow donde está ahora
    const vistos = new Set(); let listaLista = false; // para animar solo los pedidos nuevos del feed
    const C = { tinta: '#4446F5', grafito: '#C9CEDB', mal: '#E0452B', ia: '#7A3BE0', datos: '#1F8FA3' };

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
    function poner(id, valor) { const el = $(id), v = String(valor); if (el.textContent !== v) { el.textContent = v; reanimar(el, 'salta'); } }

    // ---------- vista de ventas ----------
    function pintarCatalogo() {
      $('catalogo').innerHTML = productos.map(p => {
        const pct = Math.round(100 * p.stock / p.stock_inicial);
        return '<div class="card ' + (p.stock === 0 ? 'cero' : pct <= 34 ? 'bajo' : '') + '" id="card-' + p.id + '"><div class="top"><span class="emo">' + p.emoji + '</span><div><b>' + esc(p.nombre) + '</b><span class="precio">$' + p.precio + '</span></div></div>' +
          '<div class="barra"><i style="width:' + pct + '%"></i></div><div class="st">' + (p.stock > 0 ? 'Stock ' + p.stock + ' de ' + p.stock_inicial : 'Agotado') + '</div></div>';
      }).join('');
    }
    // ---------- explicación de los pedidos fallidos ----------
    // Cada estado de fallo cuenta qué pasó en el pipeline y qué concepto serverless lo resolvió.
    // Los números (intentos) vienen de D1 (intentos_pago) o de los eventos en vivo del tablero.
    const INTENTOS_COLA = 3;  // 1 entrega + max_retries: 2 (wrangler.jsonc)
    const INTENTOS_PAGO = 4;  // 1 intento + retries.limit: 3 del paso "cobrar pago"
    const POR_QUE = {
      fallido: (p) => ({
        titulo: 'Terminó en la cola de muertos',
        pasos: [
          'La API respondió 202 y dejó el mensaje en la cola <code>pedidos</code>.',
          'El consumidor falló al procesarlo ' + (p._cola ? (p._cola >= INTENTOS_COLA ? p._cola : p._cola + ' de ' + INTENTOS_COLA) : INTENTOS_COLA) + ' veces (fallo simulado del modo caos); la cola lo reintentó cada vez.',
          'Al agotar <code>max_retries</code>, Cloudflare Queues lo movió a <code>pedidos-dlq</code> y otro consumidor lo marcó como fallido.',
          'Nunca se creó el Workflow: no se reservó stock ni se cobró nada.',
        ],
        concepto: '<b>Cola de mensajes muertos (DLQ):</b> un mensaje que siempre falla se aparta para revisarlo después, sin bloquear ni perder los demás pedidos.',
      }),
      pago_rechazado: (p) => ({
        titulo: 'Pago rechazado: se aplicó la saga',
        pasos: [
          'El Workflow reservó stock en D1 (paso 1 completado y guardado).',
          'El paso «cobrar pago» falló ' + (p.intentos_pago || INTENTOS_PAGO) + ' veces: la pasarela no respondió y Workflows lo reintentó solo a ese paso, con espera exponencial (1 s, 2 s, 4 s).',
          'Agotados los reintentos, el flujo ejecutó la acción compensatoria «devolver stock»: la prenda volvió al catálogo.',
          'Resultado consistente: sin cobro y sin stock perdido.',
        ],
        concepto: '<b>Saga / compensación:</b> sin transacciones entre servicios, cada paso tiene su «deshacer». Y con <b>ejecución durable</b> los pasos ya hechos no se repiten.',
      }),
      agotado: (p, prod) => ({
        titulo: 'Sin stock al reservar',
        pasos: [
          'El pedido pasó por la cola y su Workflow arrancó normalmente.',
          'En el paso «reservar stock», el <code>UPDATE ... WHERE stock &gt; 0</code> de D1 no modificó ninguna fila: ' + (prod && prod.nombre ? esc(prod.nombre) : 'la prenda') + ' ya no tenía unidades.',
          'El flujo terminó ahí, sin intentar cobrar.',
        ],
        concepto: '<b>Actualización atómica en D1:</b> aunque muchas instancias del Worker compren a la vez, nunca se vende más de lo que hay.',
      }),
    };
    let abiertoId = null;
    function explicacion(p, prod) {
      const e = POR_QUE[p.estado](p, prod);
      const col = (ESTADOS[p.estado] || [, '#E0452B'])[1];
      return '<div class="explica" style="--c:' + col + '"><h4>' + e.titulo + '</h4><ol>' + e.pasos.map(x => '<li>' + x + '</li>').join('') + '</ol><div class="concepto">' + e.concepto + '</div></div>';
    }
    function alternar(id) { abiertoId = abiertoId === id ? null : id; pintarLista(); }
    $('lista').addEventListener('click', (e) => { const fp = e.target.closest('.fp.falla'); if (fp) alternar(fp.dataset.id); });
    $('lista').addEventListener('keydown', (e) => {
      const fp = e.target.closest('.fp.falla');
      if (fp && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); alternar(fp.dataset.id); const el = $('lista').querySelector('[data-id="' + fp.dataset.id + '"]'); el && el.focus(); }
    });

    function pintarLista() {
      const lista = [...pedidos.values()].sort((a, b) => b.creado - a.creado).slice(0, 11);
      $('lista').innerHTML = lista.length ? lista.map(p => {
        const prod = productos.find(x => x.id === p.producto) || {};
        const [txt, col] = ESTADOS[p.estado] || [p.estado, '#9aa0b5'];
        const nuevo = listaLista && !vistos.has(p.id); vistos.add(p.id);
        const falla = !!POR_QUE[p.estado], abierto = falla && abiertoId === p.id;
        const attrs = falla ? ' data-id="' + p.id + '" role="button" tabindex="0" aria-expanded="' + abierto + '" title="¿Por qué falló?"' : '';
        return '<div class="fp' + (nuevo ? ' nuevo' : '') + (falla ? ' falla' : '') + (abierto ? ' abierto' : '') + '"' + attrs + '><span class="emo">' + (prod.emoji || '') + '</span><span class="quien"><b>' + esc(p.cliente) + '</b> <span>' + esc(prod.nombre || '') + ', ' + p.talla + ', ' + p.color + '</span></span><span class="estado" style="--c:' + col + '">' + txt + (falla ? '<span class="porque" aria-hidden="true">?</span>' : '') + '</span>' +
          (abierto ? explicacion(p, prod) : '') + '</div>';
      }).join('') : '<div class="vacio">Todavía no hay pedidos. Escanea el código de arriba y haz el primero.</div>';
      const todos = [...pedidos.values()];
      const cuenta = (f) => todos.filter(f).length;
      const tiles = [
        ['En cola', cuenta(p => p.estado === 'en_cola'), '#8A8FF0'],
        ['En el Workflow', cuenta(p => ['procesando', 'pago', 'despacho'].includes(p.estado)), '#E0B000'],
        ['Confirmados', cuenta(p => p.estado === 'confirmado'), '#7476FF'],
        ['Agotados', cuenta(p => p.estado === 'agotado'), '#E0452B'],
        ['Pago rechazado (saga)', cuenta(p => p.estado === 'pago_rechazado'), '#F08A24'],
        ['Cola de muertos', cuenta(p => p.estado === 'fallido'), '#C9CEDB'],
      ];
      $('tiles').innerHTML = tiles.map(([n, v, c]) => '<div class="tile" style="--c:' + c + '"><b>' + v + '</b><span>' + n + '</span></div>').join('');
      const conf = todos.filter(p => p.estado === 'confirmado');
      poner('kPedidos', metricas ? metricas.api : todos.length);
      poner('kConf', metricas ? metricas.confirmados : conf.length);
      poner('kIngresos', '$' + conf.reduce((s, p) => s + p.precio, 0));
    }

    // ---------- vista de arquitectura ----------
    const NS = 'http://www.w3.org/2000/svg';
    function viajar(ruta, color = C.tinta, etiqueta = '', ms = 700, alterminar) {
      const path = document.getElementById(ruta);
      if (!path || !document.body.classList.contains('arq')) { alterminar && alterminar(); return; }
      const largo = path.getTotalLength();
      const g = document.createElementNS(NS, 'g');
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', etiqueta ? 16 : 10); c.setAttribute('fill', color);
      c.setAttribute('stroke', '#fff'); c.setAttribute('stroke-width', '3');
      g.appendChild(c);
      if (etiqueta) { const t = document.createElementNS(NS, 'text'); t.textContent = etiqueta; t.setAttribute('text-anchor', 'middle'); t.setAttribute('dy', '6'); t.setAttribute('style', 'font:700 17px var(--fb);fill:#fff'); g.appendChild(t); }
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
      if (ev.t === 'reinicio') { pedidos.clear(); pasoDe.clear(); abiertoId = null; contarPasos(); return cargar(); }
      if (ev.t === 'caos') { caos = ev.caos; pintarCaos(); toast(caos ? '🔥 Modo caos: los próximos pedidos tendrán reintentos, cola de muertos y pagos rechazados' : 'Modo caos desactivado'); return; }
      const p = ev.id && pedidos.get(ev.id);
      switch (ev.t) {
        case 'api':
          pedidos.set(ev.pedido.id, ev.pedido);
          brillar('n-cel');
          viajar('e-cel-api', C.tinta, '', 600, () => { brillar('n-api'); viajar('e-api-cola', C.tinta, '', 600, () => brillar('n-cola')); });
          viajar('e-api-tab', C.grafito, '', 900, () => viajar('e-tab-pro', C.grafito, '', 500));
          break;
        case 'lote':
          viajar('e-cola-cons', C.tinta, String(ev.n), 800, () => brillar('n-cons'));
          $('t-cons').textContent = 'último lote: ' + ev.n + ' msg';
          break;
        case 'reintento_cola':
          if (p) p._cola = ev.intento;
          viajar('e-cons-cola', C.mal, '↻', 900, () => brillar('n-cola'));
          break;
        case 'dlq':
          if (p) { p.estado = 'fallido'; p._cola = Math.max(p._cola || 0, INTENTOS_COLA); }
          abiertoId = ev.id; // se despliega solo para que el público vea por qué falló
          viajar('e-cola-dlq', C.mal, '☠', 900, () => brillar('n-dlq', 'brilla', 1500));
          moverA(ev.id, null);
          break;
        case 'flujo':
          if (p) p.estado = 'procesando';
          viajar('e-cons-flujo', C.tinta, '', 800, () => brillar('s-stock'));
          moverA(ev.id, 'stock');
          break;
        case 'paso':
          if (ev.paso === 'stock') {
            const prod = productos.find(x => x.id === ev.producto);
            if (prod) { prod.stock = ev.stock; pintarCatalogo(); const c = $('card-' + prod.id); c && c.classList.add('pulso'); }
            brillar('s-stock', ev.ok ? 'ok' : 'mal'); viajar('e-stock-d1', C.datos, '', 500, () => brillar('n-d1'));
            if (ev.ok) { if (p) p.estado = 'pago'; moverA(ev.id, 'pago'); }
          } else if (ev.paso === 'pago') {
            brillar('s-pago', ev.ok ? 'ok' : 'mal', ev.ok ? 600 : 900);
            if (p && ev.intento) p.intentos_pago = ev.intento;
            if (ev.ok) moverA(ev.id, 'ia');
          } else if (ev.paso === 'ia') {
            brillar('s-ia', 'ok'); viajar('e-ia-ai', C.ia, '', 500, () => brillar('n-ai'));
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
          if (ev.estado === 'confirmado') { brillar('s-conf', 'ok'); viajar('e-conf-d1', C.datos, '', 700, () => brillar('n-d1')); }
          if (ev.estado === 'agotado') brillar('s-stock', 'mal', 1200);
          if (POR_QUE[ev.estado]) abiertoId = ev.id;
          moverA(ev.id, null);
          break;
        case 'cron':
          brillar('n-cron', 'brilla', 1500); viajar('e-cron-d1', C.datos, '', 900, () => brillar('n-d1'));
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
      listaLista = true;
    }
    cargar();
    conectarTablero({ rol: 'pantalla' }, alEvento, (ok) => { if (ok) cargar(); });
  `);
}
