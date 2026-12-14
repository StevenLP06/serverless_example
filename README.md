# Demos de la exposición Serverless

Un solo Worker de Cloudflare con las tres demos. Todo funciona en el **plan Free** de Cloudflare.

| Demo | Celular del público | Pantalla del proyector |
| --- | --- | --- |
| 1. Muro de imágenes con IA (FaaS + Workers AI + D1) | `/muro` | `/muro/pantalla?clave=TU_CLAVE` |
| 2. Tira y afloja multijugador (Durable Objects + WebSockets) | `/juego` | `/juego/pantalla?clave=TU_CLAVE` |
| 3. Tienda con pipeline de eventos (Queues + Workflows + Cron) | `/tienda` | `/tienda/pantalla?clave=TU_CLAVE` |

La `clave` en la URL de la pantalla habilita los botones de control (vaciar el muro, iniciar y reiniciar la ronda, modo caos y reiniciar la tienda). Sin ella la pantalla solo muestra.

## Publicar en internet (unos 10 minutos)

Necesitan Node.js 20 o superior y una cuenta gratis en https://dash.cloudflare.com/sign-up

```bash
npm install
npx wrangler login                 # abre el navegador para autorizar
npx wrangler d1 create muro-ia     # copia el "database_id" que imprime
npx wrangler queues create pedidos      # cola de la tienda (demo 3)
npx wrangler queues create pedidos-dlq  # cola de mensajes muertos (demo 3)
```

Pega ese `database_id` en `wrangler.jsonc` (reemplaza `REEMPLAZAR_CON_TU_ID`) y sigue:

```bash
npm run db:remoto                  # crea las tablas (se puede repetir sin borrar nada)
npm run deploy                     # publica el Worker
npx wrangler secret put CLAVE_ADMIN   # escribe una clave que solo ustedes conozcan
```

`deploy` imprime la dirección, algo como `https://serverless-demo.<su-subdominio>.workers.dev`. Abran `/` para ver los enlaces de las tres demos.

## Cómo usarlo en la exposición

1. En la laptop del proyector abran la pantalla de la demo con `?clave=...`.
2. La pantalla muestra un QR con la dirección del celular. Si el QR no carga, se ve la dirección en texto; conviene tener además el QR en una diapositiva.
3. **Muro:** cada celular puede crear 2 imágenes (`LIMITE_POR_DISPOSITIVO`). El muro se actualiza cada 2 segundos.
4. **Juego:** esperen a que entren todos (los contadores de jugadores suben), pulsen **Iniciar ronda**, cuenta 3-2-1 y 45 segundos de juego. Gana quien lleve la cuerda a su línea o quien vaya adelante al final. **Reiniciar** deja todo en cero para la revancha.
5. Antes de empezar, pulsen **Vaciar muro** para borrar las imágenes del ensayo.
6. **Tienda:** antes de empezar pulsen **Reiniciar** (borra pedidos, repone stock y apaga el caos). Guion sugerido de unos 4 minutos:
   - (1 min) Todos compran desde el celular. En la vista de ventas se ve el stock bajar y los pedidos cambiar de estado. Las zapatillas tienen solo 3 unidades: se agotan enseguida y los demás pedidos terminan en "Agotado" sin romper nada.
   - (1 min) Pulsen **Ver arquitectura** (o la tecla `A`). Cada pedido es un punto que viaja: API, cola, lote del consumidor, pasos del Workflow, D1 y Workers AI. Señalen que la API respondió 202 en milisegundos y que el resto ocurre después.
   - (1 min) Activen **Modo caos** y pidan una segunda compra. Se ven los reintentos de la cola (punto rojo que vuelve), los reintentos del pago con espera exponencial, a veces un pedido que termina en la cola de muertos y la compensación de la saga ("devolver stock").
   - (1 min) Panel derecho: instancias del Worker y datacenters, tamaño de los lotes, costo aproximado si fuera de pago (fracciones de centavo) y "última actividad": cuando nadie compra no corre nada. Cada minuto el cron muestra un aviso con el reporte de ventas.
   - Cada celular puede hacer hasta 3 pedidos (`PEDIDOS_POR_DISPOSITIVO` en `src/tienda.js`).

## Límites del plan gratis

- **Workers AI:** 10.000 neuronas al día, se reinician a las 00:00 UTC. Cada imagen cuesta unas 58 neuronas (1024x1024, 4 pasos), así que alcanzan unas 170 imágenes al día. El Worker corta en `LIMITE_DIARIO` (150) y a partir de ahí dibuja tarjetas sin IA, para que la demo nunca muestre un error.
- **No gasten la cuota el mismo día:** ensayen el día anterior, o con `MODO_RESPALDO` en `"si"`.
- **Durable Objects:** 100.000 peticiones al día. Una partida de 40 personas usa una fracción mínima.
- **Queues:** 10.000 operaciones al día (cada mensaje usa unas 3: escribir, leer y confirmar). 40 personas con 3 pedidos son unas 400 operaciones, más los reintentos del modo caos.
- **Workflows:** 100 instancias simultáneas y 100.000 ejecuciones al día (compartidas con Workers). Cada pedido es una instancia que dura unos 5 segundos.
- **Cron:** 5 por cuenta; la tienda usa 1. Corre cada minuto aunque nadie compre, pero si no hubo pedidos termina sin escribir nada.
- **Workers AI en la tienda:** la nota de estilo usa un modelo pequeño (`llama-3.2-1b`), unas pocas neuronas por pedido, de la misma cuota diaria del muro. Si falla o no hay cuota, usa frases de respaldo.

## Plan B sin internet

El juego y la tienda funcionan completos en la laptop (la tienda usa notas de respaldo en vez de IA), y el muro funciona sin IA (dibuja tarjetas con la idea):

```bash
npm run db:local
npm run dev:sin-internet
```

En local el cron no se dispara solo. Para mostrarlo abran `http://localhost:8787/__scheduled?cron=*+*+*+*+*` en otra pestaña.

Conecten la laptop y los celulares al mismo hotspot y abran `http://IP-DE-LA-LAPTOP:8787/juego` en los celulares y `http://localhost:8787/juego/pantalla?clave=...` en la laptop. Para la clave local creen un archivo `.dev.vars` con `CLAVE_ADMIN=loquesea`.

## Dónde está cada concepto en el código (para explicarlo)

- `src/index.js`, `export default { fetch }`: la **función** serverless. Se ejecuta por cada petición HTTP (un evento) y no guarda nada en memoria.
- `generarImagen()`: llama a `env.AI.run(...)`. La GPU es de Cloudflare y se paga por uso.
- `revisarYTraducir()`: un modelo de texto traduce la idea al inglés y filtra contenido inapropiado. Si falla, se usa la idea original.
- `class Partida extends DurableObject`: serverless **con estado**. Cloudflare crea una sola instancia llamada `partida`, que recibe todos los WebSockets y lleva el marcador.
- `MAX_TOQUES_POR_SEGUNDO`: anti-trampas, máximo 20 toques por segundo por celular.

**Demo 3, en `src/tienda.js`:**

- `crearPedido()`: la API valida, guarda en D1, hace `env.COLA_PEDIDOS.send()` y responde **202 Accepted** sin esperar el proceso (desacoplamiento asíncrono). El límite por celular va dentro del mismo `INSERT`, así que no se puede saltar con compras simultáneas.
- `consumirCola()`: el handler `queue()` recibe **lotes** de hasta 10 mensajes. Por cada uno crea un Workflow con el id del pedido, así que un mensaje repetido no crea un segundo flujo (**idempotencia**). En modo caos hace `msg.retry()`; tras 3 intentos la cola manda el mensaje a `pedidos-dlq` (**cola de mensajes muertos**).
- `class ProcesarPedido extends WorkflowEntrypoint`: **ejecución durable**. Cada `step.do` guarda su resultado; si un paso falla se reintenta solo ese paso, con espera exponencial (`retries` en "cobrar pago").
- Reservar stock: `UPDATE ... WHERE stock > 0`, una sola sentencia atómica, nunca vende de más aunque lleguen 40 pedidos a la vez.
- `catch` alrededor del pago: patrón **saga**. Si el pago falla del todo, un paso compensatorio devuelve el stock.
- `step.sleep("preparar despacho")`: el flujo duerme sin que ninguna función esté corriendo ni cobrando.
- `cronTienda()`: el handler `scheduled()` (**Cron Trigger**), otro tipo de evento además de HTTP y colas.
- `class Tablero extends DurableObject`: reparte los eventos por WebSocket con la API de **hibernación** (si no hay mensajes, el objeto se duerme).
- `INSTANCIA_ID()`: cada isolate genera su propio id. Si el proyector muestra varias instancias, Cloudflare escaló horizontalmente.

## Ajustes en `wrangler.jsonc`

| Variable | Valor por defecto | Qué hace |
| --- | --- | --- |
| `LIMITE_DIARIO` | `150` | Imágenes con IA por día antes de pasar a tarjetas |
| `LIMITE_POR_DISPOSITIVO` | `2` | Imágenes por celular |
| `TRADUCIR` | `si` | Traduce y filtra la idea con un modelo de texto |
| `MODO_RESPALDO` | `no` | `si` = no usa IA (muro y notas de la tienda) |

La duración de la ronda (`DURACION_MS`) y la dificultad (`META_POR_PERSONA`) están al inicio de la sección del juego en `src/index.js`.

Las probabilidades del modo caos (`CAOS_FALLA_CONSUMIDOR`, `CAOS_FALLA_PAGO`), el stock inicial (`schema.sql`, tabla `productos`) y los reintentos del pago están en `src/tienda.js` y `schema.sql`. Los tamaños de lote y reintentos de la cola están en `wrangler.jsonc`, sección `queues`.
