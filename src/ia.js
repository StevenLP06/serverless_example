// Llamada a un modelo de texto de Workers AI, compartida por el muro y la tienda.
//
// Cloudflare retira modelos con frecuencia (en 2026 retiró llama-3.1-8b-instruct
// y llama-3.2-1b-instruct; ahora responden 410 Gone). Por eso:
//   - el modelo se puede cambiar con la variable MODELO_TEXTO en wrangler.jsonc,
//   - si el primero falla se prueba el siguiente de la lista,
//   - se aceptan los dos formatos de respuesta ({ response } y estilo OpenAI { choices }).

const MODELOS_POR_DEFECTO = ["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash"];

// temperatura: más alta = respuestas más variadas (0 = siempre casi igual).
export async function chatIA(env, messages, maxTokens = 120, temperatura) {
  const modelos = env.MODELO_TEXTO ? [env.MODELO_TEXTO, ...MODELOS_POR_DEFECTO] : MODELOS_POR_DEFECTO;
  const errores = [];
  // Se deja margen de tokens por si el modelo "razona" antes de responder.
  const presupuesto = maxTokens * 4;
  const extra = temperatura != null ? { temperature: temperatura } : {};
  const variantes = [
    // 1) Pidiendo que no razone (parámetro de la plantilla de chat).
    { messages, max_completion_tokens: presupuesto, chat_template_kwargs: { enable_thinking: false }, ...extra },
    // 2) Solo lo mínimo, por si el modelo no acepta los parámetros anteriores.
    { messages, max_tokens: presupuesto },
  ];
  for (const modelo of [...new Set(modelos)]) {
    for (const opciones of variantes) {
      try {
        const texto = extraerTexto(await env.AI.run(modelo, opciones));
        if (texto) return { texto, modelo };
        errores.push(modelo + ": respuesta vacía");
      } catch (e) {
        const msg = String(e.message || e);
        errores.push(modelo + ": " + msg.slice(0, 120));
        // Modelo retirado o inexistente: no tiene sentido la segunda variante.
        if (/410|5028|gone|no such model|not found/i.test(msg)) break;
      }
    }
  }
  throw new Error(errores.join(" | "));
}

function extraerTexto(r) {
  let t = "";
  if (typeof r === "string") t = r;
  else if (typeof r?.response === "string") t = r.response;
  else if (r?.choices?.[0]?.message?.content) t = r.choices[0].message.content;
  else if (r?.choices?.[0]?.text) t = r.choices[0].text;
  // Algunos modelos de razonamiento incluyen su "pensamiento" entre etiquetas.
  t = String(t).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  return t.replace(/^["“]|["”]$/g, "").trim();
}
