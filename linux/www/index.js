/* PROVISIONAL: medición actual desde GET /api/estado cada 2 s (RF-25, RF-30). */
"use strict";

const ESTADOS = ["Sin configurar", "Funcionamiento normal", "Alarma: fuera del perfil configurado",
                 "Restablecimiento en curso"];

function fmt(v, unidad) {
  return v === null || v === undefined ? "—" : v.toFixed(1).replace(".", ",") + " " + unidad;
}

async function actualizar() {
  try {
    const r = await fetch("/api/estado", { cache: "no-store" });
    const e = await r.json();
    if (e.nombre) document.getElementById("nombre").textContent = e.nombre;
    const valida = e.medicion && e.medicion.valida;
    document.getElementById("temp").textContent = valida ? fmt(e.medicion.temp_c, "°C") : "sin datos";
    document.getElementById("hr").textContent = valida ? fmt(e.medicion.hr, "%") : "sin datos";
    document.getElementById("temp").className = valida ? "valor" : "valor sin-datos";
    document.getElementById("hr").className = valida ? "valor" : "valor sin-datos";
    document.getElementById("estado").textContent = ESTADOS[e.estado_sistema] || "";
  } catch (err) {
    document.getElementById("estado").textContent = "Sin conexión con el equipo.";
  }
}

document.addEventListener("DOMContentLoaded", () => {
  actualizar();
  setInterval(actualizar, 2000);
});
