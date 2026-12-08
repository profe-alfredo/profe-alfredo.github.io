const chatMessages = document.getElementById("chat-messages");
const controls = document.getElementById("controls");
const progressLabel = document.getElementById("progress-label");
const progressFill = document.getElementById("progress-fill");
const archModal = document.getElementById("arch-modal");

const estado = {
  banco: [],
  cola: [],
  modoEtiqueta: "",
  indice: 0,
  intentos: 0,
  inicioSesion: null,
  resultados: new Map(), // id -> { bloque, tema, estado: "dominado" | "repasar", item }
  respuestasAbiertas: new Map() // id -> { tema, texto, encontrados, faltantes }
};

// --- Utilidades de texto y seguridad ---

function escapeHTML(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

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

function generarFolio(semilla) {
  let hash = 2166136261;
  for (let i = 0; i < semilla.length; i++) {
    hash ^= semilla.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const codigo = (hash >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
  return `TK-${codigo}`;
}

function formatearDuracion(inicioMs) {
  if (!inicioMs) return "—";
  const segundos = Math.max(1, Math.round((Date.now() - inicioMs) / 1000));
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return min > 0 ? `${min} min ${seg} s` : `${seg} s`;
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

function mostrarEscribiendo(ms = 340) {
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
        "No se pudo cargar `dialogo.json`. Si abriste `index.html` con doble clic desde tu computadora (`file://`), el navegador bloquea `fetch()` por seguridad.\n\n**Solución:** súbelo a GitHub Pages o ábrelo con un servidor local (`python3 -m http.server`)."
      )
    });
  }
}

async function mostrarBienvenida() {
  chatMessages.innerHTML = "";
  controls.innerHTML = "";
  estado.cola = [];
  estado.modoEtiqueta = "";
  estado.indice = 0;
  estado.inicioSesion = null;
  estado.resultados.clear();
  estado.respuestasAbiertas.clear();
  actualizarProgreso();

  await mostrarEscribiendo(260);
  agregarMensaje({
    autor: "tutor",
    etiqueta: "Bienvenida",
    html: formatearTextoTutor(
      "Hola. Vamos a repasar los temas del quiz conectando lo que ocurre en tu computadora con cómo funciona internet.\n\nSi te equivocas, **no pasa nada**: primero te daré una pista para que lo deduzcas tú mismo. Al terminar podrás generar tu **ticket de salida** para entregarlo en Classroom. ¿Cómo prefieres empezar?"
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
    estado.modoEtiqueta = "Recorrido completo (Niveles 1–3)";
  } else if (modo === "base") {
    estado.cola = estado.banco.filter((p) => p.nivel <= 2);
    estado.modoEtiqueta = "Conceptos base (Niveles 1–2)";
  } else if (modo === "conexion") {
    estado.cola = estado.banco.filter((p) => p.nivel === 3);
    estado.modoEtiqueta = "Casos integradores (Nivel 3)";
  }

  estado.indice = 0;
  estado.inicioSesion = Date.now();
  estado.resultados.clear();
  estado.respuestasAbiertas.clear();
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

  item.opciones.forEach((op) => {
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
    grid.querySelectorAll("button").forEach((b) => (b.disabled = true));
    const dominado = estado.intentos === 1;
    estado.resultados.set(item.id, {
      bloque: item.bloque,
      tema: item.tema,
      estado: dominado ? "dominado" : "repasar",
      item
    });

    await mostrarEscribiendo(280);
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
      await mostrarEscribiendo(280);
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
      await mostrarEscribiendo(280);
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
    await mostrarEscribiendo(240);
    agregarMensaje({
      autor: "tutor",
      tipo: "hint",
      etiqueta: "Pista para conectar ideas",
      html: formatearTextoTutor(item.pista)
    });
  });

  form.addEventListener("submit", (e) => {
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

  // Guardar evidencia de la respuesta abierta para el ticket de salida
  estado.respuestasAbiertas.set(item.id, {
    tema: item.tema,
    texto,
    encontrados,
    faltantes
  });

  const badgesHTML = `
    <div class="concept-list">
      ${encontrados.map((c) => `<span class="concept-pill ok">✓ ${escapeHTML(c)}</span>`).join("")}
      ${faltantes.map((c) => `<span class="concept-pill miss">○ Falta: ${escapeHTML(c)}</span>`).join("")}
    </div>
  `;

  if (faltantes.length === 0) {
    estado.resultados.set(item.id, {
      bloque: item.bloque,
      tema: item.tema,
      estado: estado.intentos === 1 ? "dominado" : "repasar",
      item
    });

    await mostrarEscribiendo(320);
    agregarMensaje({
      autor: "tutor",
      tipo: "success",
      etiqueta: "¡Conexión completa!",
      html: `${formatearTextoTutor(item.explicacion)}${badgesHTML}`
    });
    mostrarBotonContinuar();
    return;
  }

  if (estado.intentos === 1) {
    await mostrarEscribiendo(320);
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

  const casiCompleto = faltantes.length === 1 && encontrados.length >= 2;
  estado.resultados.set(item.id, {
    bloque: item.bloque,
    tema: item.tema,
    estado: casiCompleto ? "dominado" : "repasar",
    item
  });

  await mostrarEscribiendo(320);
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

// --- Diagnóstico final y Ticket de Salida ---

function obtenerMetricas() {
  const lista = Array.from(estado.resultados.values());
  const dominados = lista.filter((r) => r.estado === "dominado");
  const porRepasar = lista.filter((r) => r.estado === "repasar");
  const total = lista.length;
  const porcentaje = total > 0 ? Math.round((dominados.length / total) * 100) : 0;
  return { lista, dominados, porRepasar, total, porcentaje };
}

async function mostrarResumenFinal() {
  progressLabel.textContent = "Completado";
  progressFill.style.width = "100%";
  controls.innerHTML = "";

  const { dominados, porRepasar } = obtenerMetricas();

  await mostrarEscribiendo(360);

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

  renderizarAccionesCierre(porRepasar, true);
}

function renderizarAccionesCierre(porRepasar, permitirGenerarTicket) {
  const btnTicket = permitirGenerarTicket
    ? `<button id="btn-ticket" class="btn-success" type="button">Generar ticket de salida (Classroom)</button>`
    : "";

  const btnRepasar =
    porRepasar.length > 0
      ? `<button id="btn-weak" class="btn-primary" type="button">Repasar mis ${porRepasar.length} puntos pendientes</button>`
      : "";

  controls.innerHTML = `
    <div class="btn-row">
      ${btnTicket}
      ${btnRepasar}
      <button id="btn-restart" class="btn-secondary" type="button">Volver al menú inicial</button>
    </div>
  `;

  if (permitirGenerarTicket) {
    document.getElementById("btn-ticket").addEventListener("click", mostrarFormularioTicket);
  }

  if (porRepasar.length > 0) {
    document.getElementById("btn-weak").addEventListener("click", () => iniciarRepasoPendientes(porRepasar));
  }

  document.getElementById("btn-restart").addEventListener("click", mostrarBienvenida);
}

function iniciarRepasoPendientes(porRepasar) {
  agregarMensaje({ autor: "student", html: "Quiero repasar mis puntos pendientes" });
  estado.cola = porRepasar.map((r) => r.item);
  estado.modoEtiqueta = "Repaso focalizado de pendientes";
  estado.indice = 0;
  estado.inicioSesion = Date.now();
  estado.resultados.clear();
  estado.respuestasAbiertas.clear();
  lanzarPreguntaActual();
}

async function mostrarFormularioTicket() {
  agregarMensaje({ autor: "student", html: "Quiero generar mi ticket de salida" });
  await mostrarEscribiendo(240);

  agregarMensaje({
    autor: "tutor",
    etiqueta: "Ticket de salida",
    html: formatearTextoTutor(
      "Completa tus datos y una **reflexión corta** para emitir tu comprobante de repaso. Podrás copiarlo, descargarlo en `.txt` o guardarlo en **PDF** para subirlo a Google Classroom."
    )
  });

  controls.innerHTML = `
    <form id="ticket-form" class="ticket-form">
      <div class="ticket-form-row">
        <input id="tk-nombre" type="text" placeholder="Nombre completo (Apellido y Nombre)" required />
        <input id="tk-grupo" type="text" placeholder="Grupo (ej. 3°A)" required />
      </div>
      <textarea id="tk-reflexion" placeholder="Reflexión de salida: ¿Qué concepto te quedó más claro hoy o cuál necesitas repasar antes del quiz?" required></textarea>
      <div class="btn-row">
        <button type="submit" class="btn-success">Emitir ticket de salida</button>
        <button type="button" id="tk-cancelar" class="btn-secondary">Cancelar</button>
      </div>
    </form>
  `;

  const inputNombre = document.getElementById("tk-nombre");
  inputNombre.focus();

  document.getElementById("tk-cancelar").addEventListener("click", () => {
    const { porRepasar } = obtenerMetricas();
    renderizarAccionesCierre(porRepasar, true);
  });

  document.getElementById("ticket-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const nombre = inputNombre.value.trim();
    const grupo = document.getElementById("tk-grupo").value.trim();
    const reflexion = document.getElementById("tk-reflexion").value.trim();
    if (!nombre || !grupo || reflexion.length < 10) {
      document.getElementById("tk-reflexion").placeholder =
        "Escribe una reflexión breve de al menos una oración completa...";
      return;
    }
    emitirTicket({ nombre, grupo, reflexion });
  });
}

function construirDatosTicket({ nombre, grupo, reflexion }) {
  const { dominados, porRepasar, total, porcentaje } = obtenerMetricas();
  const fecha = new Date().toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short"
  });
  const duracion = formatearDuracion(estado.inicioSesion);
  const abiertas = Array.from(estado.respuestasAbiertas.values());
  const semilla = `${nombre}|${grupo}|${estado.modoEtiqueta}|${dominados.length}/${total}|${fecha}|${reflexion}`;
  const folio = generarFolio(semilla);

  return {
    folio,
    nombre,
    grupo,
    reflexion,
    fecha,
    duracion,
    modo: estado.modoEtiqueta,
    dominados,
    porRepasar,
    total,
    porcentaje,
    abiertas
  };
}

function construirHTMLTicket(t) {
  const bloquePendientes =
    t.porRepasar.length > 0
      ? `<ul class="summary-list">${t.porRepasar
          .map((r) => `<li><strong>${escapeHTML(r.bloque)}:</strong> ${escapeHTML(r.tema)}</li>`)
          .join("")}</ul>`
      : `<p>Ninguno: completó todos los retos sin necesidad de pistas.</p>`;

  const bloqueAbiertas =
    t.abiertas.length > 0
      ? `<div class="ticket-section">
           <h4>Evidencia de conexión de conceptos (Nivel 3)</h4>
           ${t.abiertas
             .map(
               (a) => `
                 <div class="ticket-quote">
                   <strong>${escapeHTML(a.tema)}:</strong><br>
                   ${escapeHTML(a.texto)}
                 </div>
               `
             )
             .join("")}
         </div>`
      : "";

  return `
    <div class="ticket-card">
      <div class="ticket-top">
        <div>
          <h3>Ticket de Salida · Repaso Archivos y Web</h3>
          <span class="subtitle">${escapeHTML(t.modo)}</span>
        </div>
        <span class="ticket-folio">${escapeHTML(t.folio)}</span>
      </div>

      <div class="ticket-meta">
        <div><strong>Estudiante:</strong> ${escapeHTML(t.nombre)}</div>
        <div><strong>Grupo:</strong> ${escapeHTML(t.grupo)}</div>
        <div><strong>Fecha:</strong> ${escapeHTML(t.fecha)}</div>
        <div><strong>Tiempo:</strong> ${escapeHTML(t.duracion)}</div>
        <div><strong>Dominados a la primera:</strong> ${t.dominados.length} de ${t.total} (${t.porcentaje}%)</div>
        <div><strong>Resueltos con apoyo:</strong> ${t.porRepasar.length}</div>
      </div>

      <div class="ticket-section">
        <h4>Reflexión personal del estudiante</h4>
        <div class="ticket-quote">${escapeHTML(t.reflexion)}</div>
      </div>

      <div class="ticket-section">
        <h4>Temas recomendados para repasar antes del quiz</h4>
        ${bloquePendientes}
      </div>

      ${bloqueAbiertas}
    </div>
  `;
}

function construirTextoTicket(t) {
  const lineas = [
    "==========================================",
    "   TICKET DE SALIDA · REPASO ARCHIVOS Y WEB",
    "==========================================",
    `Folio: ${t.folio}`,
    `Estudiante: ${t.nombre}`,
    `Grupo: ${t.grupo}`,
    `Fecha: ${t.fecha}`,
    `Modalidad: ${t.modo}`,
    `Tiempo de repaso: ${t.duracion}`,
    `Desempeño: ${t.dominados.length}/${t.total} dominados a la primera (${t.porcentaje}%)`,
    `Resueltos con pista/apoyo: ${t.porRepasar.length}`,
    "",
    "--- REFLEXIÓN DEL ESTUDIANTE ---",
    t.reflexion,
    "",
    "--- TEMAS POR REPASAR ANTES DEL QUIZ ---",
    ...(t.porRepasar.length > 0
      ? t.porRepasar.map((r) => `- ${r.bloque}: ${r.tema}`)
      : ["- Ninguno (dominio completo en la sesión)."])
  ];

  if (t.abiertas.length > 0) {
    lineas.push("", "--- RESPUESTAS DE CONEXIÓN (NIVEL 3) ---");
    t.abiertas.forEach((a, i) => {
      lineas.push(`${i + 1}. ${a.tema}`);
      lineas.push(`   Respuesta: ${a.texto}`);
      lineas.push(`   Conceptos logrados: ${a.encontrados.join(", ") || "Ninguno"}`);
    });
  }

  lineas.push("==========================================");
  return lineas.join("\n");
}

function emitirTicket(datosAlumno) {
  const ticket = construirDatosTicket(datosAlumno);
  const htmlTicket = construirHTMLTicket(ticket);
  const textoPlano = construirTextoTicket(ticket);

  // Mostrar tarjeta del ticket dentro del chat
  agregarMensaje({
    autor: "tutor",
    tipo: "ticket-bubble",
    html: htmlTicket
  });

  // Preparar hoja oculta para impresión / Guardar como PDF
  let hojaImpresion = document.getElementById("ticket-impresion");
  if (!hojaImpresion) {
    hojaImpresion = document.createElement("section");
    hojaImpresion.id = "ticket-impresion";
    hojaImpresion.className = "print-only";
    document.body.appendChild(hojaImpresion);
  }
  hojaImpresion.innerHTML = `<div class="print-ticket-sheet">${htmlTicket}</div>`;

  // Controles de entrega para Classroom
  const btnRepasar =
    ticket.porRepasar.length > 0
      ? `<button id="btn-weak-after" class="btn-secondary" type="button">Repasar mis ${ticket.porRepasar.length} pendientes</button>`
      : "";

  controls.innerHTML = `
    <div class="btn-row">
      <button id="btn-copy-tk" class="btn-primary" type="button">Copiar texto (Classroom)</button>
      <button id="btn-dl-tk" class="btn-success" type="button">Descargar .txt</button>
      <button id="btn-pdf-tk" class="btn-secondary" type="button">Guardar en PDF / Imprimir</button>
    </div>
    <div class="btn-row">
      ${btnRepasar}
      <button id="btn-restart-after" class="btn-secondary" type="button">Volver al menú inicial</button>
    </div>
  `;

  document.getElementById("btn-copy-tk").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(textoPlano);
    } catch {
      const temp = document.createElement("textarea");
      temp.value = textoPlano;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      temp.remove();
    }
    btn.textContent = "¡Copiado al portapapeles!";
    setTimeout(() => (btn.textContent = "Copiar texto (Classroom)"), 2200);
  });

  document.getElementById("btn-dl-tk").addEventListener("click", () => {
    const slug = normalizar(ticket.nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "estudiante";
    const blob = new Blob([textoPlano], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `ticket-salida-${slug}-${ticket.folio}.txt`;
    enlace.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("btn-pdf-tk").addEventListener("click", () => window.print());

  if (ticket.porRepasar.length > 0) {
    document.getElementById("btn-weak-after").addEventListener("click", () => {
      iniciarRepasoPendientes(ticket.porRepasar);
    });
  }

  document.getElementById("btn-restart-after").addEventListener("click", mostrarBienvenida);
}

// --- Modal de arquitectura ---
document.getElementById("btn-arch").addEventListener("click", () => archModal.showModal());
document.getElementById("btn-close-modal").addEventListener("click", () => archModal.close());
archModal.addEventListener("click", (e) => {
  if (e.target === archModal) archModal.close();
});

iniciarApp();