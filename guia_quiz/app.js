const chatMessages = document.getElementById("chat-messages");
const controls = document.getElementById("controls");
const progressLabel = document.getElementById("progress-label");
const progressFill = document.getElementById("progress-fill");
const archModal = document.getElementById("arch-modal");

const estado = {
  banco: [],
  cola: [],
  indice: 0,
  intentos: 0,
  resultados: new Map() // id -> { bloque, tema, estado: "dominado" | "repasar", pregunta }
};

// --- Utilidades de texto y seguridad ---

function escapeHTML(str) {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Formatea **negritas** y `codigo` en mensajes del tutor sin permitir HTML arbitrario
function formatearTextoTutor(texto) {
  const seguro = escapeHTML(texto);
  return seguro
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n/g, "<br>");
}

function normalizar(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function scrollAlFinal() {
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// --- Renderizado de burbujas ---

function agregarMensaje({ autor = "tutor", tipo = "", etiqueta = "", html = "", esquema = "" }) {
  const div = document.createElement("div");
  div.className = `msg ${autor} ${tipo}`.trim();

  let contenido = "";
  if (etiqueta) {
    contenido += `<span class="msg-tag">${escapeHTML(etiqueta)}</span><br>`;
  }
  contenido += html;
  if (esquema) {
    contenido += `<div class="tree-box">${escapeHTML(esquema)}</div>`;
  }

  div.innerHTML = contenido;
  chatMessages.appendChild(div);
  scrollAlFinal();
  return div;
}

function mostrarEscribiendo(ms = 360) {
  return new Promise((resolve) => {
    const burbuja = document.createElement("div");
    burbuja.className = "msg tutor typing";
    burbuja.innerHTML = "<span></span><span></span><span></span>";
    chatMessages.appendChild(burbuja);
    scrollAlFinal();

    setTimeout(() => {
      burbuja.remove();
      resolve();
    }, ms);
  });
}

function actualizarProgreso() {
  const total = estado.cola.length;
  if (total === 0) {
    progressLabel.textContent = "Inicio";
    progressFill.style.width = "0%";
    return;
  }
  const actual = Math.min(estado.indice + 1, total);
  progressLabel.textContent = `Reto ${actual} de ${total}`;
  progressFill.style.width = `${(estado.indice / total) * 100}%`;
}

// --- Flujo principal ---

async function iniciarApp() {
  try {
    const respuesta = await fetch("./dialogo.json");
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    estado.banco = await respuesta.json();
    mostrarBienvenida();
  } catch (error) {
    agregarMensaje({
      autor: "tutor",
      tipo: "hint",
      etiqueta: "Aviso técnico",
      html: formatearTextoTutor(
        "No se pudo cargar `dialogo.json`. Si abriste `index.html` con doble clic desde tu computadora (`file://`), el navegador bloquea `fetch()` por seguridad.\n\n**Solución:** súbelo a GitHub Pages o ábrelo con un servidor local (por ejemplo, Live Server o `python3 -m http.server`)."
      )
    });
  }
}

async function mostrarBienvenida() {
  chatMessages.innerHTML = "";
  controls.innerHTML = "";
  estado.cola = [];
  estado.indice = 0;
  estado.resultados.clear();
  actualizarProgreso();

  await mostrarEscribiendo(280);
  agregarMensaje({
    autor: "tutor",
    etiqueta: "Bienvenida",
    html: formatearTextoTutor(
      "Hola. Vamos a repasar los temas del quiz conectando lo que ocurre en tu computadora con cómo funciona internet.\n\nSi te equivocas, **no pasa nada**: primero te daré una pista para que lo deduzcas tú mismo. ¿Cómo prefieres empezar?"
    )
  });

  controls.innerHTML = `
    <div class="options-grid">
      <button class="btn-primary" data-modo="completo">
        Recorrido completo (3 niveles · ${estado.banco.length} retos)
      </button>
      <div class="btn-row">
        <button class="btn-secondary" data-modo="base" style="flex:1">
          Niveles 1 y 2: Conceptos base
        </button>
        <button class="btn-secondary" data-modo="conexion" style="flex:1">
          Nivel 3: Casos integradores
        </button>
      </div>
    </div>
  `;

  controls.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => seleccionarModo(btn.dataset.modo, btn.textContent.trim()));
  });
}

async function seleccionarModo(modo, etiquetaBoton) {
  agregarMensaje({ autor: "student", html: escapeHTML(etiquetaBoton) });
  controls.innerHTML = "";

  if (modo === "completo") {
    estado.cola = [...estado.banco];
  } else if (modo === "base") {
    estado.cola = estado.banco.filter((p) => p.nivel <= 2);
  } else if (modo === "conexion") {
    estado.cola = estado.banco.filter((p) => p.nivel === 3);
  }

  estado.indice = 0;
  estado.resultados.clear();
  lanzarPreguntaActual();
}

async function lanzarPreguntaActual() {
  if (estado.indice >= estado.cola.length) {
    mostrarResumenFinal();
    return;
  }

  estado.intentos = 0;
  actualizarProgreso();
  const item = estado.cola[estado.indice];

  await mostrarEscribiendo();
  agregarMensaje({
    autor: "tutor",
    etiqueta: `Nivel ${item.nivel} · ${item.bloque}`,
    html: formatearTextoTutor(item.pregunta),
    esquema: item.esquema || ""
  });

  if (item.tipo === "abierta") {
    renderizarControlAbierto(item);
  } else {
    renderizarOpciones(item);
  }
}

// --- Preguntas de opción múltiple (Niveles 1 y 2) ---

function renderizarOpciones(item) {
  controls.innerHTML = "";
  const grid = document.createElement("div");
  grid.className = "options-grid";

  item.opciones.forEach((op, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-option";
    btn.innerHTML = formatearTextoTutor(op.texto);
    btn.addEventListener("click", () => evaluarOpcion(item, op, btn, grid));
    grid.appendChild(btn);
  });

  controls.appendChild(grid);
}

async function evaluarOpcion(item, opcion, botonElegido, grid) {
  estado.intentos += 1;
  agregarMensaje({ autor: "student", html: formatearTextoTutor(opcion.texto) });

  if (opcion.correcta) {
    // Bloquear botones y registrar resultado
    grid.querySelectorAll("button").forEach((b) => (b.disabled = true));
    const dominado = estado.intentos === 1;
    estado.resultados.set(item.id, {
      bloque: item.bloque,
      tema: item.tema,
      estado: dominado ? "dominado" : "repasar",
      item
    });

    await mostrarEscribiendo(300);
    agregarMensaje({
      autor: "tutor",
      tipo: "success",
      etiqueta: dominado ? "¡Excelente a la primera!" : "¡Ahora sí lo conectaste!",
      html: formatearTextoTutor(item.explicacion)
    });

    mostrarBotonContinuar();
  } else {
    botonElegido.disabled = true;

    if (estado.intentos === 1) {
      await mostrarEscribiendo(300);
      agregarMensaje({
        autor: "tutor",
        tipo: "hint",
        etiqueta: "Pista · Inténtalo de nuevo",
        html: formatearTextoTutor(item.pista)
      });
    } else {
      grid.querySelectorAll("button").forEach((b) => (b.disabled = true));
      estado.resultados.set(item.id, {
        bloque: item.bloque,
        tema: item.tema,
        estado: "repasar",
        item
      });

      const correcta = item.opciones.find((o) => o.correcta);
      await mostrarEscribiendo(300);
      agregarMensaje({
        autor: "tutor",
        tipo: "hint",
        etiqueta: "Revisemos juntos",
        html: formatearTextoTutor(
          `La respuesta correcta era: **${correcta.texto}**.\n\n${item.explicacion}`
        )
      });

      mostrarBotonContinuar();
    }
  }
}

// --- Preguntas abiertas de conexión (Nivel 3) ---

function renderizarControlAbierto(item) {
  controls.innerHTML = `
    <form class="open-form" id="open-form">
      <textarea id="open-input" placeholder="Explica con tus propias palabras cómo se conectan los conceptos..." required></textarea>
      <div class="btn-row">
        <button type="submit" class="btn-primary">Enviar explicación</button>
        <button type="button" id="btn-pista" class="btn-secondary">Necesito una pista</button>
      </div>
      <span class="helper-note">Consejo: menciona las causas técnicas (extensiones, rutas, servidor, dominio, IP, etc.).</span>
    </form>
  `;

  const form = document.getElementById("open-form");
  const textarea = document.getElementById("open-input");
  const btnPista = document.getElementById("btn-pista");

  textarea.focus();
  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  btnPista.addEventListener("click", async () => {
    btnPista.disabled = true;
    await mostrarEscribiendo(250);
    agregarMensaje({
      autor: "tutor",
      tipo: "hint",
      etiqueta: "Pista para conectar ideas",
      html: formatearTextoTutor(item.pista)
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = textarea.value.trim();
    if (texto.length < 15) {
      textarea.placeholder = "Escribe una explicación un poco más completa (al menos una oración)...";
      textarea.focus();
      return;
    }
    textarea.value = "";
    evaluarRespuestaAbierta(item, texto);
  });
}

async function evaluarRespuestaAbierta(item, texto) {
  estado.intentos += 1;
  agregarMensaje({ autor: "student", html: escapeHTML(texto) });

  const norm = normalizar(texto);
  const encontrados = [];
  const faltantes = [];

  item.conceptosClave.forEach((concepto) => {
    const presente = concepto.palabras.some((p) => norm.includes(normalizar(p)));
    if (presente) encontrados.push(concepto.etiqueta);
    else faltantes.push(concepto.etiqueta);
  });

  const badgesHTML = `
    <div class="concept-list">
      ${encontrados.map((c) => `<span class="concept-pill ok">✓ ${escapeHTML(c)}</span>`).join("")}
      ${faltantes.map((c) => `<span class="concept-pill miss">○ Falta: ${escapeHTML(c)}</span>`).join("")}
    </div>
  `;

  // Si conectó todos los conceptos clave
  if (faltantes.length === 0) {
    estado.resultados.set(item.id, {
      bloque: item.bloque,
      tema: item.tema,
      estado: estado.intentos === 1 ? "dominado" : "repasar",
      item
    });

    await mostrarEscribiendo(350);
    agregarMensaje({
      autor: "tutor",
      tipo: "success",
      etiqueta: "¡Conexión completa!",
      html: `${formatearTextoTutor(item.explicacion)}${badgesHTML}`
    });
    mostrarBotonContinuar();
    return;
  }

  // Primer intento incompleto: andamiaje
  if (estado.intentos === 1) {
    await mostrarEscribiendo(350);
    const feedback =
      encontrados.length > 0
        ? "Vas muy bien con lo que ya mencionaste. Completa tu respuesta integrando los conceptos marcados en rojo:"
        : "Todavía faltan los conceptos técnicos clave del problema. Usa la pista e inténtalo de nuevo:";

    agregarMensaje({
      autor: "tutor",
      tipo: "hint",
      etiqueta: "Ajusta tu explicación",
      html: `${formatearTextoTutor(feedback)}${badgesHTML}<p>${formatearTextoTutor(item.pista)}</p>`
    });
    return;
  }

  // Segundo intento: mostrar explicación modelo y marcar según desempeño
  const casiCompleto = faltantes.length === 1 && encontrados.length >= 2;
  estado.resultados.set(item.id, {
    bloque: item.bloque,
    tema: item.tema,
    estado: casiCompleto ? "dominado" : "repasar",
    item
  });

  await mostrarEscribiendo(350);
  agregarMensaje({
    autor: "tutor",
    tipo: casiCompleto ? "success" : "hint",
    etiqueta: "Explicación integradora",
    html: `${formatearTextoTutor(item.explicacion)}${badgesHTML}`
  });
  mostrarBotonContinuar();
}

function mostrarBotonContinuar() {
  const esUltimo = estado.indice === estado.cola.length - 1;
  controls.innerHTML = `
    <button id="btn-next" class="btn-primary" type="button">
      ${esUltimo ? "Ver mi diagnóstico final" : "Siguiente reto →"}
    </button>
  `;
  document.getElementById("btn-next").addEventListener("click", () => {
    estado.indice += 1;
    lanzarPreguntaActual();
  });
}

// --- Diagnóstico final ---

async function mostrarResumenFinal() {
  progressLabel.textContent = "Completado";
  progressFill.style.width = "100%";
  controls.innerHTML = "";

  const lista = Array.from(estado.resultados.values());
  const dominados = lista.filter((r) => r.estado === "dominado");
  const porRepasar = lista.filter((r) => r.estado === "repasar");

  await mostrarEscribiendo(400);

  const htmlResumen = `
    <div class="summary-card">
      <p>Terminaste esta sesión de estudio. Aquí tienes tu mapa de preparación antes del quiz:</p>
      <div class="summary-stats">
        <div class="stat-box">
          <strong>${dominados.length}</strong>
          <span>Dominados a la primera</span>
        </div>
        <div class="stat-box">
          <strong>${porRepasar.length}</strong>
          <span>Conviene repasar</span>
        </div>
      </div>
      ${
        porRepasar.length > 0
          ? `<p><strong>Temas sugeridos para repasar:</strong></p>
             <ul class="summary-list">
               ${porRepasar.map((r) => `<li><strong>${escapeHTML(r.bloque)}:</strong> ${escapeHTML(r.tema)}</li>`).join("")}
             </ul>`
          : `<p><strong>¡Dominio total!</strong> Respondiste y conectaste todos los temas sin necesidad de pistas.</p>`
      }
    </div>
  `;

  agregarMensaje({
    autor: "tutor",
    etiqueta: "Diagnóstico de estudio",
    html: htmlResumen
  });

  const btnRepasar =
    porRepasar.length > 0
      ? `<button id="btn-weak" class="btn-primary" type="button">Repasar solo mis ${porRepasar.length} puntos pendientes</button>`
      : "";

  controls.innerHTML = `
    <div class="btn-row">
      ${btnRepasar}
      <button id="btn-restart" class="btn-secondary" type="button">Volver al menú inicial</button>
    </div>
  `;

  if (porRepasar.length > 0) {
    document.getElementById("btn-weak").addEventListener("click", () => {
      agregarMensaje({ autor: "student", html: "Quiero repasar mis puntos pendientes" });
      estado.cola = porRepasar.map((r) => r.item);
      estado.indice = 0;
      estado.resultados.clear();
      lanzarPreguntaActual();
    });
  }

  document.getElementById("btn-restart").addEventListener("click", mostrarBienvenida);
}

// --- Modal de arquitectura ---
document.getElementById("btn-arch").addEventListener("click", () => archModal.showModal());
document.getElementById("btn-close-modal").addEventListener("click", () => archModal.close());
archModal.addEventListener("click", (e) => {
  if (e.target === archModal) archModal.close();
});

iniciarApp();