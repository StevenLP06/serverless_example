// ---------------------------------------------------------------------------
// Demo 3: Tienda de ropa con un pipeline de eventos serverless.
//
//   Celular --POST--> Worker (API, responde 202 al instante)
//                       └─> Cola "pedidos"  (desacopla: la API no espera el proceso)
//                             └─> Consumidor por lotes (queue handler)
//                                   └─> Workflow "ProcesarPedido" (un flujo durable por pedido)
//                                         1. reservar stock      (D1)
//                                         2. cobrar pago         (simulado, con reintentos)
//                                         3. nota de estilo      (Workers AI)
//                                         4. preparar despacho   (step.sleep: duerme sin gastar CPU)
//                                         5. confirmar           (D1)
//                                         si el pago falla del todo: devolver stock (saga)
//   Mensajes que fallan 3 veces en el consumidor -> Cola "pedidos-dlq" (mensajes muertos)
//   Cron cada minuto -> reporte de ventas
//   Durable Object "Tablero" -> avisa por WebSocket a celulares y proyector
// ---------------------------------------------------------------------------

import { DurableObject, WorkflowEntrypoint } from "cloudflare:workers";
import { chatIA } from "./ia.js";

const PEDIDOS_POR_DISPOSITIVO = 3;
const TALLAS = ["S", "M", "L", "XL"];
const COLORES = ["negro", "blanco", "rojo", "azul", "verde", "beige"];

// "Modo caos" (se activa desde el proyector). Cada pedido hecho con el caos
// activo recibe un escenario EN ROTACIÓN, para que con solo 3 o 4 pedidos se
// vean todos los casos (con probabilidades al azar podían salir todos bien):
//   reintento -> el consumidor falla 1 vez (la cola lo reintenta) y el pago falla
//                2 veces (el Workflow reintenta con espera exponencial) y luego sale bien
//   dlq       -> el consumidor falla siempre: tras 3 intentos va a la cola de muertos
//   rechazo   -> el pago falla en los 4 intentos: saga, se devuelve el stock
const ESCENARIOS_CAOS = ["reintento", "dlq", "reintento", "rechazo"];

// Cada isolate (instancia del Worker) genera su propio id la primera vez que
// atiende algo y lo guarda en memoria global. Si el proyector ve varios ids
// distintos, Cloudflare levantó varias instancias. (No se puede generar en el
// ámbito global: el runtime no permite números aleatorios fuera de un handler.)
let instancia = null;
const INSTANCIA_ID = () => (instancia ??= crypto.randomUUID().slice(0, 4));

// ---------------------------------------------------------------------------
// Rutas HTTP de la tienda (las llama el router de index.js)
// ---------------------------------------------------------------------------

export async function rutasTienda(request, env, ruta, url) {
  if (request.method === "GET") {
    if (ruta === "/tienda/ws") return tablero(env).fetch(request);
    if (ruta === "/api/tienda/estado") return estadoTienda(env, url);
    if (ruta === "/api/tienda/probar-ia") return probarIA(env, url);
  }
  if (request.method === "POST") {
    if (ruta === "/api/tienda/pedido") return crearPedido(request, env);
    if (ruta === "/api/tienda/admin") return admin(request, env);
  }
  return null;
}

// 1) La API: valida, guarda, encola y responde 202 sin esperar el proceso.
async function crearPedido(request, env) {
  const inicio = Date.now();
  const d = await request.json().catch(() => ({}));
  const producto = String(d.producto || "");
  const talla = TALLAS.includes(d.talla) ? d.talla : null;
  const color = COLORES.includes(d.color) ? d.color : null;
  const cliente = String(d.cliente || "").trim().slice(0, 24) || "Anónimo";
  const dispositivo = String(d.dispositivo || "").slice(0, 64);
  if (!talla || !color || !dispositivo) return json({ error: "Elige talla y color." }, 400);

  const prod = await env.DB.prepare(`SELECT id, nombre, precio FROM productos WHERE id = ?1`).bind(producto).first();
  if (!prod) return json({ error: "Esa prenda no existe." }, 400);

  const id = "p" + Date.now().toString(36) + crypto.randomUUID().slice(0, 6);
  const colo = request.cf?.colo || "local";
  const ahora = Date.now();
  // El límite por celular va dentro del mismo INSERT: aunque lleguen 3 compras
  // a la vez (a distintas instancias del Worker), D1 las serializa y no se pasa.
  const insertado = await env.DB.prepare(
    `INSERT INTO pedidos (id, producto, talla, color, cliente, dispositivo, precio, estado, colo, creado, actualizado)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'en_cola', ?8, ?9, ?9
      WHERE (SELECT COUNT(*) FROM pedidos WHERE dispositivo = ?6) < ?10`
  ).bind(id, prod.id, talla, color, cliente, dispositivo, prod.precio, colo, ahora, PEDIDOS_POR_DISPOSITIVO).run();
  if (!insertado.meta.changes) {
    return json({ error: `Máximo ${PEDIDOS_POR_DISPOSITIVO} pedidos por celular. ¡Mira el proyector!` }, 429);
  }

  let escenario = null;
  if (await leerCaos(env)) {
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM pedidos`).first();
    escenario = ESCENARIOS_CAOS[(n.n - 1) % ESCENARIOS_CAOS.length];
  }

  // Encolar: a partir de aquí el pedido se procesa de forma asíncrona.
  await env.COLA_PEDIDOS.send({ id, escenario });

  const pedido = { id, producto: prod.id, nombre: prod.nombre, talla, color, cliente, precio: prod.precio, estado: "en_cola", creado: ahora };
  await publicar(env, { t: "api", pedido, dispositivo, colo, instancia: INSTANCIA_ID(), ms: Date.now() - inicio });
  return json({ ok: true, pedido, colo, instancia: INSTANCIA_ID() }, 202);
}

async function estadoTienda(env, url) {
  const dispositivo = url.searchParams.get("dispositivo");
  const productos = (await env.DB.prepare(`SELECT * FROM productos ORDER BY orden`).all()).results;
  const filas = dispositivo
    ? await env.DB.prepare(`SELECT * FROM pedidos WHERE dispositivo = ?1 ORDER BY creado DESC`).bind(dispositivo).all()
    : await env.DB.prepare(`SELECT * FROM pedidos ORDER BY creado DESC LIMIT 40`).all();
  const totales = await env.DB.prepare(
    `SELECT COUNT(*) AS pedidos,
            SUM(CASE WHEN estado = 'confirmado' THEN 1 ELSE 0 END) AS confirmados,
            COALESCE(SUM(CASE WHEN estado = 'confirmado' THEN precio ELSE 0 END), 0) AS ingresos
       FROM pedidos`
  ).first();
  const caos = await leerCaos(env);
  const metricas = dispositivo ? null : await tablero(env).metricas();
  return json({ productos, pedidos: filas.results, totales, caos, metricas }, 200, { "Cache-Control": "no-store" });
}

// Diagnóstico: /api/tienda/probar-ia?clave=... dice qué modelo respondió o por qué falló.
async function probarIA(env, url) {
  if (!env.CLAVE_ADMIN || url.searchParams.get("clave") !== env.CLAVE_ADMIN) return json({ error: "Clave incorrecta" }, 403);
  const inicio = Date.now();
  // ?situacion=confirmado|pago_rechazado|agotado|fallido
  const situacion = url.searchParams.get("situacion") || "confirmado";
  const r = await mensajeCliente(env, situacion, { cliente: "Prueba", producto: "polera", nombre: "Polera oversize", color: "negro", talla: "M" });
  return json({ ...r, ms: Date.now() - inicio });
}

async function admin(request, env) {
  const d = await request.json().catch(() => ({}));
  if (!env.CLAVE_ADMIN || d.clave !== env.CLAVE_ADMIN) return json({ error: "Clave incorrecta" }, 403);
  if (d.accion === "caos") {
    const valor = d.valor ? "si" : "no";
    await env.DB.prepare(`INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('caos', ?1)`).bind(valor).run();
    await publicar(env, { t: "caos", caos: valor === "si" });
    return json({ ok: true, caos: valor === "si" });
  }
  if (d.accion === "reiniciar") {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM pedidos`),
      env.DB.prepare(`DELETE FROM reportes`),
      env.DB.prepare(`UPDATE productos SET stock = stock_inicial`),
      env.DB.prepare(`INSERT OR REPLACE INTO ajustes (clave, valor) VALUES ('caos', 'no')`),
    ]);
    await tablero(env).reiniciar();
    return json({ ok: true });
  }
  return json({ error: "Acción desconocida" }, 400);
}

// ---------------------------------------------------------------------------
// 2) Consumidor de la cola: Cloudflare lo invoca con LOTES de mensajes.
// ---------------------------------------------------------------------------

export async function consumirCola(batch, env) {
  if (batch.queue.endsWith("-dlq")) return consumirMensajesMuertos(batch, env);

  const ids = batch.messages.map((m) => m.body.id);
  await publicar(env, { t: "lote", ids, n: ids.length, instancia: INSTANCIA_ID() });

  for (const msg of batch.messages) {
    const { id, escenario } = msg.body;
    const falla = escenario === "dlq" || (escenario === "reintento" && msg.attempts === 1);
    if (falla) {
      // Fallo simulado: devolvemos el mensaje a la cola. Tras 3 intentos va a la DLQ.
      await publicar(env, { t: "reintento_cola", id, intento: msg.attempts });
      msg.retry({ delaySeconds: 2 });
      continue;
    }
    try {
      // El id del Workflow es el id del pedido: si la cola entrega el mismo
      // mensaje dos veces, no se crea un segundo flujo (idempotencia).
      await env.FLUJO_PEDIDO.create({ id, params: { id, escenario } });
      await actualizarEstado(env, id, "procesando");
      await publicar(env, { t: "flujo", id, estado: "procesando" });
    } catch (e) {
      if (!/already exists|duplicate/i.test(e.message)) {
        console.error("No se pudo crear el flujo", id, e);
        msg.retry({ delaySeconds: 2 });
        continue;
      }
    }
    msg.ack();
  }
}

async function consumirMensajesMuertos(batch, env) {
  for (const msg of batch.messages) {
    const { id } = msg.body;
    const pedido = await env.DB.prepare(
      `SELECT p.producto, p.cliente, p.talla, p.color, pr.nombre FROM pedidos p JOIN productos pr ON pr.id = p.producto WHERE p.id = ?1`
    ).bind(id).first();
    const msj = pedido ? await mensajeCliente(env, "fallido", pedido) : { nota: null };
    await actualizarEstado(env, id, "fallido", msj.nota);
    await publicar(env, { t: "dlq", id, estado: "fallido", nota: msj.nota });
    msg.ack();
  }
}

// ---------------------------------------------------------------------------
// 3) Workflow: un flujo durable por pedido. Cada step.do guarda su resultado;
//    si algo falla, se reintenta solo ese paso, no todo el pedido.
// ---------------------------------------------------------------------------

export class ProcesarPedido extends WorkflowEntrypoint {
  async run(event, step) {
    const { id, escenario } = event.payload;
    const env = this.env;

    const reserva = await step.do("reservar stock", async () => {
      const pedido = await env.DB.prepare(
        `SELECT p.*, pr.nombre FROM pedidos p JOIN productos pr ON pr.id = p.producto WHERE p.id = ?1`
      ).bind(id).first();
      if (!pedido) return { ok: false, motivo: "no existe" };
      // UPDATE condicional y atómico: nunca vende más de lo que hay.
      const fila = await env.DB.prepare(
        `UPDATE productos SET stock = stock - 1 WHERE id = ?1 AND stock > 0 RETURNING stock`
      ).bind(pedido.producto).first();
      const ok = !!fila;
      await publicar(env, { t: "paso", id, paso: "stock", ok, producto: pedido.producto, stock: fila?.stock ?? 0 });
      return { ok, producto: pedido.producto, nombre: pedido.nombre, talla: pedido.talla, color: pedido.color, cliente: pedido.cliente };
    });

    if (!reserva.ok) {
      await step.do("marcar agotado", async () => {
        const msg = await mensajeCliente(env, "agotado", reserva);
        await actualizarEstado(env, id, "agotado", msg.nota);
        await publicar(env, { t: "fin", id, estado: "agotado", nota: msg.nota });
      });
      return { estado: "agotado" };
    }

    try {
      await step.do(
        "cobrar pago",
        { retries: { limit: 3, delay: "1 second", backoff: "exponential" }, timeout: "15 seconds" },
        async () => {
          const r = await env.DB.prepare(
            `UPDATE pedidos SET intentos_pago = intentos_pago + 1, estado = 'pago', actualizado = ?2 WHERE id = ?1 RETURNING intentos_pago`
          ).bind(id, Date.now()).first();
          const intento = r?.intentos_pago ?? 1;
          await esperar(400 + Math.random() * 500); // latencia de la "pasarela"
          const falla = escenario === "rechazo" || (escenario === "reintento" && intento <= 2);
          if (falla) {
            await publicar(env, { t: "paso", id, paso: "pago", ok: false, intento });
            throw new Error("La pasarela de pago no respondió");
          }
          await publicar(env, { t: "paso", id, paso: "pago", ok: true, intento });
          return { aprobado: true, intento };
        }
      );
    } catch (e) {
      // Saga: el pago falló definitivamente -> acción compensatoria.
      await step.do("devolver stock", async () => {
        const fila = await env.DB.prepare(
          `UPDATE productos SET stock = stock + 1 WHERE id = ?1 RETURNING stock`
        ).bind(reserva.producto).first();
        await actualizarEstado(env, id, "pago_rechazado");
        await publicar(env, { t: "compensacion", id, producto: reserva.producto, stock: fila?.stock });
      });
      // Paso aparte: si la IA falla, no se repite la compensación.
      await step.do("mensaje de pago rechazado", async () => {
        const msg = await mensajeCliente(env, "pago_rechazado", reserva);
        await actualizarEstado(env, id, "pago_rechazado", msg.nota);
        await publicar(env, { t: "fin", id, estado: "pago_rechazado", nota: msg.nota });
      });
      return { estado: "pago_rechazado" };
    }

    const nota = await step.do("nota de estilo con IA", { retries: { limit: 1, delay: "1 second" } }, async () => {
      const texto = await mensajeCliente(env, "confirmado", reserva);
      await env.DB.prepare(`UPDATE pedidos SET nota = ?2, estado = 'despacho', actualizado = ?3 WHERE id = ?1`)
        .bind(id, texto.nota, Date.now()).run();
      await publicar(env, { t: "paso", id, paso: "ia", ok: true, nota: texto.nota, ia: texto.ia, modelo: texto.modelo, error: texto.error });
      return texto.nota;
    });

    // El flujo "duerme": no hay ninguna función ejecutándose ni cobrando mientras espera.
    await step.sleep("preparar despacho", "3 seconds");

    await step.do("confirmar", async () => {
      await actualizarEstado(env, id, "confirmado");
      await publicar(env, { t: "fin", id, estado: "confirmado", nota });
    });
    return { estado: "confirmado" };
  }
}

// Mensaje para el cliente según cómo terminó su pedido. Para que no salga
// siempre lo mismo: cada situación tiene sus instrucciones, en los pedidos
// confirmados se sortea un "enfoque", se le pasa a la IA el catálogo real
// (para que recomiende prendas que sí existen) y se usa temperatura alta.
const al = (lista) => lista[Math.floor(Math.random() * lista.length)];

const ENFOQUES_CONFIRMADO = {
  combinar: (r, otros) => `Sugiere cómo combinar su ${r.nombre} ${r.color} con alguna prenda de nuestro catálogo (${otros}).`,
  ocasion: (r) => `Sugiere una ocasión o plan concreto y original para estrenar su ${r.nombre} ${r.color}.`,
  explorar: (r, otros) => `Agradécele la compra de su ${r.nombre} e invítale a seguir explorando el catálogo, mencionando una de estas prendas: ${otros}.`,
  cuidado: (r) => `Dale un tip breve para cuidar su ${r.nombre} ${r.color} y que le dure más.`,
  celebrar: (r) => `Felicítale con entusiasmo por su nuevo ${r.nombre} ${r.color} talla ${r.talla}, con un toque de humor.`,
};

async function mensajeCliente(env, situacion, r) {
  // Prendas con stock, sin la que compró: sirven para recomendar algo real.
  let otros = [];
  try {
    otros = (await env.DB.prepare(`SELECT nombre FROM productos WHERE id != ?1 AND stock > 0 ORDER BY RANDOM() LIMIT 3`)
      .bind(r.producto || "").all()).results.map((p) => p.nombre);
  } catch {}
  const lista = otros.join(", ") || "jeans, gorras y zapatillas";
  const otro = otros[0] || "nuestra Gorra clásica";

  let tarea, enfoque, respaldo;
  if (situacion === "confirmado") {
    enfoque = al(Object.keys(ENFOQUES_CONFIRMADO));
    tarea = `Su pedido fue confirmado y ya se está preparando el despacho. ` + ENFOQUES_CONFIRMADO[enfoque](r, lista);
    respaldo = [
      `Tu ${r.nombre} ${r.color} combina perfecto con ${otro}. ¡Pruébalo!`,
      `¡Listo! Tu ${r.nombre} ${r.color} ya va en camino. ¿Le echas un ojo a ${otro}?`,
      `Tip: lava tu ${r.nombre} al revés y en frío para que el ${r.color} dure más.`,
    ];
  } else if (situacion === "pago_rechazado") {
    tarea = `Su pago fue rechazado después de varios intentos y no se le cobró nada; la prenda (${r.nombre} ${r.color}) volvió al stock. Discúlpate con empatía e invítale a intentarlo otra vez.`;
    respaldo = [
      `No pudimos procesar tu pago y no se te cobró nada. Tu ${r.nombre} te sigue esperando, ¡inténtalo otra vez!`,
      `Uy, el pago no pasó. Tranquilidad: no hubo cargo y puedes volver a intentarlo cuando quieras.`,
    ];
  } else if (situacion === "agotado") {
    tarea = `Quería ${r.nombre} pero se agotó justo antes de reservarlo; no se le cobró nada. Discúlpate y recomiéndale una alternativa de: ${lista}.`;
    respaldo = [
      `¡Se agotó tu ${r.nombre}! No se te cobró nada. ¿Qué tal ${otro} como alternativa?`,
      `Llegaste justo tarde: ${r.nombre} voló. Mientras reponemos, mira ${otro}.`,
    ];
  } else {
    // "fallido": el pedido terminó en la cola de mensajes muertos (error técnico).
    tarea = `Su pedido de ${r.nombre} no se pudo procesar por un problema técnico nuestro y no se le cobró nada. Discúlpate, sin culparle, e invítale a hacer el pedido de nuevo.`;
    respaldo = [
      `Tuvimos un problema técnico con tu pedido de ${r.nombre}. No se te cobró nada; ¿lo intentas de nuevo?`,
      `Perdón, algo falló de nuestro lado. Tu dinero está a salvo y puedes volver a pedir tu ${r.nombre}.`,
    ];
  }

  const nota = al(respaldo);
  if (!env.AI) return { nota, ia: false, enfoque, error: "sin binding AI (modo local)" };
  if (env.MODO_RESPALDO === "si") return { nota, ia: false, enfoque, error: "MODO_RESPALDO=si" };
  try {
    const res = await chatIA(env, [
      { role: "system", content: "Eres el asistente de una tienda de ropa juvenil, cercano y con buen humor. Hablas de tú al cliente. Responde en español con UNA o DOS frases cortas (máximo 25 palabras en total), sin comillas, sin emojis y sin saludar con 'Hola'. Varía el inicio de tus frases." },
      { role: "user", content: `Cliente: ${r.cliente || "cliente"}. ${tarea}` },
    ], 90, 0.9);
    return { nota: res.texto.slice(0, 200), ia: true, modelo: res.modelo, enfoque };
  } catch (e) {
    console.warn("IA no disponible:", e.message);
    return { nota, ia: false, enfoque, error: e.message.slice(0, 300) };
  }
}

// ---------------------------------------------------------------------------
// 4) Cron: cada minuto resume las ventas. Si no hubo pedidos, no escribe nada.
// ---------------------------------------------------------------------------

export async function cronTienda(controller, env) {
  const hasta = Date.now();
  const desde = hasta - 60_000;
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS pedidos,
            COALESCE(SUM(CASE WHEN estado = 'confirmado' THEN precio ELSE 0 END), 0) AS ingresos
       FROM pedidos WHERE creado >= ?1 AND creado < ?2`
  ).bind(desde, hasta).first();
  if (!r.pedidos) return;
  await env.DB.prepare(`INSERT OR REPLACE INTO reportes (minuto, pedidos, ingresos, creado) VALUES (?1, ?2, ?3, ?4)`)
    .bind(Math.floor(hasta / 60_000), r.pedidos, r.ingresos, hasta).run();
  await publicar(env, { t: "cron", pedidos: r.pedidos, ingresos: r.ingresos });
}

// ---------------------------------------------------------------------------
// 5) Tablero: Durable Object que reparte los eventos por WebSocket.
//    Usa la API de hibernación: si nadie envía nada, el objeto se duerme y no
//    consume, pero las conexiones siguen abiertas.
// ---------------------------------------------------------------------------

const METRICAS_INICIALES = {
  api: 0, encolados: 0, lotes: 0, mensajesEnLotes: 0, loteMax: 0, reintentosCola: 0, dlq: 0,
  flujos: 0, pasos: 0, reintentosPago: 0, compensaciones: 0, ia: 0, confirmados: 0, agotados: 0,
  rechazados: 0, cron: 0, terminados: 0, instancias: [], colos: [],
};

export class Tablero extends DurableObject {
  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Se esperaba un WebSocket", { status: 426 });
    const url = new URL(request.url);
    const rol = url.searchParams.get("rol") === "pantalla" ? "pantalla" : "cliente";
    const etiqueta = rol === "pantalla" ? "pantalla" : "d:" + String(url.searchParams.get("dispositivo") || "").slice(0, 64);
    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor, [etiqueta]);
    return new Response(null, { status: 101, webSocket: cliente });
  }

  webSocketMessage(ws, msg) { if (msg === "ping") ws.send("pong"); }
  webSocketClose(ws, code) { try { ws.close(code, "fin"); } catch {} }

  async metricas() {
    return (await this.ctx.storage.get("metricas")) || structuredClone(METRICAS_INICIALES);
  }

  async reiniciar() {
    await this.ctx.storage.put("metricas", structuredClone(METRICAS_INICIALES));
    this.enviar({ t: "reinicio" }, null);
  }

  async publicar(ev) {
    const m = await this.metricas();
    switch (ev.t) {
      case "api":
        m.api++; m.encolados++;
        if (ev.instancia && !m.instancias.includes(ev.instancia)) m.instancias.push(ev.instancia);
        if (ev.colo && !m.colos.includes(ev.colo)) m.colos.push(ev.colo);
        break;
      case "lote": m.lotes++; m.mensajesEnLotes += ev.n; m.loteMax = Math.max(m.loteMax, ev.n); break;
      case "reintento_cola": m.reintentosCola++; break;
      case "dlq": m.dlq++; m.terminados++; break;
      case "flujo": m.flujos++; break;
      case "paso":
        m.pasos++;
        if (ev.paso === "pago" && !ev.ok) m.reintentosPago++;
        if (ev.paso === "ia" && ev.ia) m.ia++;
        break;
      case "compensacion": m.compensaciones++; break;
      case "fin":
        m.terminados++;
        if (ev.estado === "confirmado") m.confirmados++;
        if (ev.estado === "agotado") m.agotados++;
        if (ev.estado === "pago_rechazado") m.rechazados++;
        break;
      case "cron": m.cron++; break;
    }
    await this.ctx.storage.put("metricas", m);
    ev.ts = Date.now();
    ev.metricas = m;
    this.enviar(ev, ev.dispositivo);
  }

  enviar(ev, dispositivo) {
    const texto = JSON.stringify(ev);
    const destinos = this.ctx.getWebSockets("pantalla");
    // A los celulares solo les llegan sus propios pedidos (y los cambios de stock / reinicio).
    if (ev.t === "reinicio" || ev.t === "caos") destinos.push(...this.ctx.getWebSockets().filter((w) => !destinos.includes(w)));
    else if (ev.dueno) destinos.push(...this.ctx.getWebSockets("d:" + ev.dueno));
    if (ev.stock !== undefined && ev.producto) {
      const aviso = JSON.stringify({ t: "stock", producto: ev.producto, stock: ev.stock });
      for (const ws of this.ctx.getWebSockets()) if (!this.ctx.getTags(ws).includes("pantalla")) try { ws.send(aviso); } catch {}
    }
    for (const ws of destinos) try { ws.send(texto); } catch {}
  }
}

// ---------------------------------------------------------------------------

function tablero(env) {
  return env.TABLERO.get(env.TABLERO.idFromName("tienda"));
}

// Publica un evento en el tablero. Si el tablero falla, el pedido sigue igual.
async function publicar(env, ev) {
  try {
    if (!ev.dueno && ev.id) ev.dueno = await duenoDe(env, ev.id);
    if (ev.t === "api") ev.dueno = ev.dispositivo;
    await tablero(env).publicar(ev);
  } catch (e) {
    console.warn("Tablero no disponible:", e.message);
  }
}

async function duenoDe(env, id) {
  const r = await env.DB.prepare(`SELECT dispositivo FROM pedidos WHERE id = ?1`).bind(id).first();
  return r?.dispositivo;
}

async function actualizarEstado(env, id, estado, nota) {
  if (nota != null) {
    await env.DB.prepare(`UPDATE pedidos SET estado = ?2, nota = ?3, actualizado = ?4 WHERE id = ?1`).bind(id, estado, nota, Date.now()).run();
  } else {
    await env.DB.prepare(`UPDATE pedidos SET estado = ?2, actualizado = ?3 WHERE id = ?1`).bind(id, estado, Date.now()).run();
  }
}

async function leerCaos(env) {
  const r = await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave = 'caos'`).first();
  return r?.valor === "si";
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}
