// Demos de la exposición "Serverless" en un solo Worker de Cloudflare.
//   Demo 1: Muro de imágenes con IA  -> /muro (celular) y /muro/pantalla (proyector)
//   Demo 2: Tira y afloja multijugador -> /juego (celular) y /juego/pantalla (proyector)
//   Demo 3: Tienda con pipeline de eventos -> /tienda (celular) y /tienda/pantalla (proyector)

import { DurableObject } from "cloudflare:workers";
import {
  paginaInicio,
  paginaMuroCelular,
  paginaMuroPantalla,
  paginaJuegoCelular,
  paginaJuegoPantalla,
} from "./paginas.js";
import { paginaTiendaCelular, paginaTiendaPantalla } from "./paginasTienda.js";
import { rutasTienda, consumirCola, cronTienda } from "./tienda.js";
import { chatIA } from "./ia.js";

// La demo 3 exporta su Workflow y su Durable Object desde aquí.
export { ProcesarPedido, Tablero } from "./tienda.js";

const MODELO_IMAGEN = "@cf/black-forest-labs/flux-1-schnell";

// Filtro básico de palabras (la IA de texto hace una segunda revisión).
const PALABRAS_BLOQUEADAS = [
  "desnud", "porno", "sexo", "sexual", "nude", "naked", "sangre", "gore",
  "matar", "muerto", "cadaver", "nazi", "droga", "pistola",
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ruta = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (request.method === "GET") {
        switch (ruta) {
          case "/": return html(paginaInicio());
          case "/muro": return html(paginaMuroCelular());
          case "/muro/pantalla": return html(paginaMuroPantalla());
          case "/juego": return html(paginaJuegoCelular());
          case "/juego/pantalla": return html(paginaJuegoPantalla());
          case "/tienda": return html(paginaTiendaCelular());
          case "/tienda/pantalla": return html(paginaTiendaPantalla());
          case "/api/imagenes": return listarImagenes(url, env);
          case "/juego/ws": {
            // Todos los celulares se conectan al MISMO Durable Object: "partida".
            const id = env.PARTIDA.idFromName("partida");
            return env.PARTIDA.get(id).fetch(request);
          }
        }
        if (ruta.startsWith("/img/")) return verImagen(ruta.slice(5), env);
      }
      if (ruta.startsWith("/tienda/") || ruta.startsWith("/api/tienda/")) {
        const r = await rutasTienda(request, env, ruta, url);
        if (r) return r;
      }
      if (request.method === "POST") {
        if (ruta === "/api/generar") return await generarImagen(request, env);
        if (ruta === "/api/vaciar") return await vaciarMuro(request, env);
      }
      return new Response("No encontrado", { status: 404 });
    } catch (err) {
      console.error(err);
      return json({ error: "Error interno: " + err.message }, 500);
    }
  },

  // Evento "llegó un lote de mensajes a la cola" (demo 3).
  async queue(batch, env) {
    await consumirCola(batch, env);
  },

  // Evento programado (Cron Trigger) cada minuto (demo 3).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(cronTienda(controller, env));
  },
};

// ---------------------------------------------------------------------------
// Demo 1: Muro de imágenes con IA
// ---------------------------------------------------------------------------

async function generarImagen(request, env) {
  const inicio = Date.now();
  const datos = await request.json().catch(() => ({}));
  const idea = String(datos.idea || "").trim().slice(0, 200);
  const autor = String(datos.autor || "").trim().slice(0, 30) || "Anónimo";
  const dispositivo = String(datos.dispositivo || "").slice(0, 64);

  if (idea.length < 3) return json({ error: "Escribe una idea un poco más larga." }, 400);
  if (!dispositivo) return json({ error: "Falta el identificador del celular." }, 400);
  if (contienePalabraBloqueada(idea) || contienePalabraBloqueada(autor)) {
    return json({ error: "Esa idea no está permitida. Prueba con otra." }, 400);
  }

  // Límites para no agotar las 10.000 neuronas diarias del plan gratis.
  const limiteDispositivo = Number(env.LIMITE_POR_DISPOSITIVO || 2);
  const limiteDiario = Number(env.LIMITE_DIARIO || 150);
  const inicioDiaUTC = new Date().setUTCHours(0, 0, 0, 0);
  const conteo = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM imagenes WHERE dispositivo = ?1) AS delDispositivo,
       (SELECT COUNT(*) FROM imagenes WHERE creado >= ?2 AND tipo = 'image/jpeg') AS deHoy`
  ).bind(dispositivo, inicioDiaUTC).first();
  if (conteo.delDispositivo >= limiteDispositivo) {
    return json({ error: `Ya creaste ${limiteDispositivo} imágenes. ¡Mira el proyector!` }, 429);
  }

  let bytes, tipo, promptFinal = idea;
  const modoRespaldo = !env.AI || env.MODO_RESPALDO === "si" || conteo.deHoy >= limiteDiario;

  if (modoRespaldo) {
    // Plan B: sin IA (o sin cuota), dibujamos una tarjeta SVG con la idea.
    bytes = new TextEncoder().encode(tarjetaSVG(idea, autor));
    tipo = "image/svg+xml";
  } else {
    if (env.TRADUCIR !== "no") {
      const revision = await revisarYTraducir(env, idea);
      if (revision === "BLOQUEADO") {
        return json({ error: "Esa idea no está permitida. Prueba con otra." }, 400);
      }
      if (revision) promptFinal = revision;
    }
    const resultado = await env.AI.run(MODELO_IMAGEN, {
      prompt: promptFinal,
      steps: 4,
      seed: Math.floor(Math.random() * 1e9),
    });
    bytes = Uint8Array.from(atob(resultado.image), (c) => c.charCodeAt(0));
    tipo = "image/jpeg";
  }

  const fila = await env.DB.prepare(
    `INSERT INTO imagenes (idea, prompt, autor, dispositivo, imagen, tipo, creado)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) RETURNING id`
  ).bind(idea, promptFinal, autor, dispositivo, bytes, tipo, Date.now()).first();

  return json({ id: fila.id, url: `/img/${fila.id}`, ms: Date.now() - inicio, respaldo: modoRespaldo });
}

// Usa un modelo de texto pequeño para traducir la idea al inglés (FLUX entiende
// mejor el inglés) y como segundo filtro de contenido. Si falla, seguimos sin él.
async function revisarYTraducir(env, idea) {
  try {
    const r = await chatIA(env, [
      {
        role: "system",
        content:
          "Eres un filtro para una exposición universitaria. Si el texto pide contenido sexual, " +
          "violento, de odio o que ofenda a una persona real, responde solo: BLOQUEADO. " +
          "Si no, tradúcelo al inglés como una descripción de imagen colorida y responde solo con la traducción.",
      },
      { role: "user", content: idea },
    ], 120);
    const texto = r.texto;
    if (/^BLOQUEADO/i.test(texto)) return "BLOQUEADO";
    return texto.slice(0, 500) || null;
  } catch (e) {
    console.warn("Traducción no disponible:", e.message);
    return null;
  }
}

async function listarImagenes(url, env) {
  const desde = Number(url.searchParams.get("desde") || 0);
  const { results } = await env.DB.prepare(
    `SELECT id, idea, autor, tipo, creado FROM imagenes WHERE id > ?1 ORDER BY id ASC LIMIT 60`
  ).bind(desde).all();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM imagenes`).first();
  return json({ imagenes: results, total: total.n }, 200, { "Cache-Control": "no-store" });
}

async function verImagen(id, env) {
  const fila = await env.DB.prepare(`SELECT imagen, tipo FROM imagenes WHERE id = ?1`)
    .bind(Number(id)).first();
  if (!fila) return new Response("No existe", { status: 404 });
  return new Response(new Uint8Array(fila.imagen), {
    headers: { "Content-Type": fila.tipo, "Cache-Control": "public, max-age=86400" },
  });
}

async function vaciarMuro(request, env) {
  const { clave } = await request.json().catch(() => ({}));
  if (!env.CLAVE_ADMIN || clave !== env.CLAVE_ADMIN) return json({ error: "Clave incorrecta" }, 403);
  await env.DB.prepare(`DELETE FROM imagenes`).run();
  return json({ ok: true });
}

function contienePalabraBloqueada(texto) {
  const t = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return PALABRAS_BLOQUEADAS.some((p) => t.includes(p));
}

function tarjetaSVG(idea, autor) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tono = Math.floor(Math.random() * 360);
  const palabras = idea.split(/\s+/);
  const lineas = [];
  let linea = "";
  for (const p of palabras) {
    if ((linea + " " + p).trim().length > 22) { lineas.push(linea.trim()); linea = p; }
    else linea += " " + p;
  }
  lineas.push(linea.trim());
  const textos = lineas.slice(0, 7).map((l, i) =>
    `<text x="256" y="${200 + i * 40 - lineas.length * 14}" font-size="32" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="700">${esc(l)}</text>`
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="hsl(${tono},70%,45%)"/><stop offset="1" stop-color="hsl(${(tono + 60) % 360},70%,30%)"/></linearGradient></defs>
<rect width="512" height="512" fill="url(#g)"/>${textos}
<text x="256" y="470" font-size="20" text-anchor="middle" fill="#ffffffcc" font-family="sans-serif">— ${esc(autor)}</text></svg>`;
}

// ---------------------------------------------------------------------------
// Demo 2: Tira y afloja. Un Durable Object = una instancia con estado,
// creada bajo demanda por Cloudflare, que coordina a todos los jugadores.
// ---------------------------------------------------------------------------

const DURACION_MS = 45_000;       // duración máxima de una ronda
const CUENTA_MS = 3_000;          // cuenta regresiva 3, 2, 1
const META_POR_PERSONA = 25;      // ventaja (toques por persona) para llevar la cuerda al borde
const MAX_TOQUES_POR_SEGUNDO = 20;    // tope por celular (un humano llega a ~12)

export class Partida extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.conexiones = new Map(); // WebSocket -> { rol, equipo }
    this.reiniciar();
  }

  reiniciar() {
    this.estado = "esperando"; // esperando | cuenta | jugando | terminado
    this.toques = { rojo: 0, azul: 0 };
    this.inicioCuenta = 0;
    this.inicioJuego = 0;
    this.ganador = null;
    this.ventana = []; // [timestamp, n] para calcular toques por segundo
    this.picoTps = 0;
    this.detenerReloj();
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Se esperaba un WebSocket", { status: 426 });
    }
    const url = new URL(request.url);
    const rol = url.searchParams.get("rol") === "pantalla" ? "pantalla" : "jugador";
    const esAdmin = rol === "pantalla" && !!this.env.CLAVE_ADMIN &&
      url.searchParams.get("clave") === this.env.CLAVE_ADMIN;

    const [cliente, servidor] = Object.values(new WebSocketPair());
    servidor.accept();

    const info = { rol, esAdmin, equipo: null };
    if (rol === "jugador") {
      const pedido = url.searchParams.get("equipo");
      info.equipo = pedido === "rojo" || pedido === "azul" ? pedido : this.equipoConMenosJugadores();
    }
    this.conexiones.set(servidor, info);
    servidor.send(JSON.stringify({ t: "bienvenida", rol, equipo: info.equipo, esAdmin }));

    servidor.addEventListener("message", (ev) => this.alRecibir(servidor, ev.data));
    const cerrar = () => { this.conexiones.delete(servidor); this.difundir(); };
    servidor.addEventListener("close", cerrar);
    servidor.addEventListener("error", cerrar);

    this.difundir();
    return new Response(null, { status: 101, webSocket: cliente });
  }

  alRecibir(ws, datos) {
    const info = this.conexiones.get(ws);
    if (!info) return;
    let msg;
    try { msg = JSON.parse(datos); } catch { return; }

    if (msg.t === "toques" && info.rol === "jugador" && this.estado === "jugando") {
      // Anti-trampas: cada celular puede sumar como máximo MAX_TOQUES_POR_SEGUNDO.
      const segundo = Math.floor(Date.now() / 1000);
      if (info.segundo !== segundo) { info.segundo = segundo; info.enSegundo = 0; }
      const pedidos = Math.max(0, Math.floor(Number(msg.n) || 0));
      const n = Math.min(pedidos, MAX_TOQUES_POR_SEGUNDO - info.enSegundo);
      if (n <= 0) return;
      info.enSegundo += n;
      this.toques[info.equipo] += n;
      this.ventana.push([Date.now(), n]);
    } else if (msg.t === "iniciar" && info.esAdmin && this.estado !== "cuenta" && this.estado !== "jugando") {
      this.reiniciar();
      this.estado = "cuenta";
      this.inicioCuenta = Date.now();
      this.iniciarReloj();
      this.difundir();
    } else if (msg.t === "reiniciar" && info.esAdmin) {
      this.reiniciar();
      this.difundir();
    }
  }

  equipoConMenosJugadores() {
    const c = this.contarJugadores();
    return c.rojo <= c.azul ? "rojo" : "azul";
  }

  contarJugadores() {
    const c = { rojo: 0, azul: 0 };
    for (const info of this.conexiones.values()) if (info.rol === "jugador") c[info.equipo]++;
    return c;
  }

  // Posición de la cuerda entre -1 (gana rojo) y 1 (gana azul), normalizada por
  // tamaño de equipo para que un equipo con más gente no gane solo por eso.
  posicion() {
    const c = this.contarJugadores();
    const rojo = this.toques.rojo / Math.max(1, c.rojo);
    const azul = this.toques.azul / Math.max(1, c.azul);
    return Math.max(-1, Math.min(1, (azul - rojo) / META_POR_PERSONA));
  }

  iniciarReloj() {
    this.detenerReloj();
    this.reloj = setInterval(() => this.tic(), 100);
  }

  detenerReloj() {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
  }

  tic() {
    const ahora = Date.now();
    if (this.estado === "cuenta" && ahora - this.inicioCuenta >= CUENTA_MS) {
      this.estado = "jugando";
      this.inicioJuego = ahora;
    }
    if (this.estado === "jugando") {
      this.ventana = this.ventana.filter(([ts]) => ahora - ts < 1000);
      const tps = this.ventana.reduce((s, [, n]) => s + n, 0);
      if (tps > this.picoTps) this.picoTps = tps;
      const pos = this.posicion();
      if (Math.abs(pos) >= 1 || ahora - this.inicioJuego >= DURACION_MS) {
        this.estado = "terminado";
        this.ganador = pos > 0 ? "azul" : pos < 0 ? "rojo" : "empate";
        this.detenerReloj();
      }
    }
    this.difundir();
  }

  difundir() {
    const ahora = Date.now();
    const c = this.contarJugadores();
    const tps = this.ventana.filter(([ts]) => ahora - ts < 1000).reduce((s, [, n]) => s + n, 0);
    const mensaje = JSON.stringify({
      t: "estado",
      estado: this.estado,
      cuenta: this.estado === "cuenta" ? Math.ceil((CUENTA_MS - (ahora - this.inicioCuenta)) / 1000) : null,
      restante: this.estado === "jugando" ? Math.max(0, Math.ceil((DURACION_MS - (ahora - this.inicioJuego)) / 1000)) : null,
      jugadores: c,
      toques: this.toques,
      posicion: this.posicion(),
      ganador: this.ganador,
      tps,
      picoTps: this.picoTps,
      pantallas: [...this.conexiones.values()].filter((i) => i.rol === "pantalla").length,
    });
    for (const ws of this.conexiones.keys()) {
      try { ws.send(mensaje); } catch { this.conexiones.delete(ws); }
    }
  }
}

// ---------------------------------------------------------------------------

function html(cuerpo) {
  return new Response(cuerpo, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}
