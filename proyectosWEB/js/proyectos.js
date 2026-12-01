const contenedor = document.getElementById("lista-proyectos");
const botonesFiltro = document.querySelectorAll(".filtro-btn");
let proyectosCargados = [];

function obtenerEnlacePrincipal(proyecto) {
  if (proyecto.url_local && proyecto.url_local.trim() !== "") {
    return {
      href: proyecto.url_local.trim(),
      texto: "Ver proyecto",
      origen: "Subcarpeta GitHub",
      disponible: true
    };
  }

  if (proyecto.url_drive && proyecto.url_drive.trim() !== "") {
    return {
      href: proyecto.url_drive.trim(),
      texto: "Abrir en Drive",
      origen: "Google Drive",
      disponible: true
    };
  }

  return {
    href: "",
    texto: "Enlace pendiente",
    origen: "Por publicar",
    disponible: false
  };
}

function renderizarProyectos(filtro = "todos") {
  const filtrados =
    filtro === "todos"
      ? proyectosCargados
      : proyectosCargados.filter((p) => p.categoria === filtro);

  if (filtrados.length === 0) {
    contenedor.innerHTML = "<p>No hay proyectos en esta categoría por ahora.</p>";
    return;
  }

  contenedor.innerHTML = filtrados
    .map((proyecto) => {
      const principal = obtenerEnlacePrincipal(proyecto);

      const enlacePrincipal = principal.disponible
        ? `<a href="${principal.href}" class="btn-principal" target="_blank" rel="noopener noreferrer">${principal.texto}</a>`
        : `<span class="enlace-pendiente">${principal.texto}</span>`;

      const enlaceSecundario =
        principal.origen === "Subcarpeta GitHub" &&
        proyecto.url_drive &&
        proyecto.url_drive.trim() !== ""
          ? `<a href="${proyecto.url_drive.trim()}" class="btn-secundario" target="_blank" rel="noopener noreferrer">Drive</a>`
          : "";

      return `
        <article class="project-card">
          <div>
            <span class="badge-origen">${proyecto.etiquetaCategoria || proyecto.categoria} · ${principal.origen}</span>
            <h3>${proyecto.titulo}</h3>
            ${proyecto.estudiantes ? `<p class="meta-alumnos">${proyecto.estudiantes}</p>` : ""}
            <p class="descripcion">${proyecto.descripcion || ""}</p>
          </div>
          <div class="acciones-proyecto">
            ${enlacePrincipal}
            ${enlaceSecundario}
          </div>
        </article>
      `;
    })
    .join("");
}

botonesFiltro.forEach((btn) => {
  btn.addEventListener("click", () => {
    botonesFiltro.forEach((b) => b.classList.remove("activo"));
    btn.classList.add("activo");
    renderizarProyectos(btn.dataset.filtro);
  });
});

async function cargarProyectos() {
  try {
    const respuesta = await fetch("data/proyectos.json", { cache: "no-store" });
    if (!respuesta.ok) {
      throw new Error(`Error HTTP ${respuesta.status}`);
    }
    proyectosCargados = await respuesta.json();
    renderizarProyectos();
  } catch (error) {
    console.error("No se pudo cargar data/proyectos.json:", error);
    contenedor.innerHTML =
      "<p>No se pudieron cargar los proyectos. Revisa que <code>data/proyectos.json</code> tenga formato JSON válido.</p>";
  }
}

cargarProyectos();