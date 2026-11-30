// Textos del portal, sin interfaz.

/** «Datos cargados a las 08:29», con la fecha delante si no son de hoy. El servidor manda la hora en UTC. */
export function textoEstado(cargado: boolean, cargadoEn: string | null | undefined, ahora = new Date()): string {
  if (!cargado || !cargadoEn) return "Sin cargar todavía";
  const f = new Date(cargadoEn.endsWith("Z") ? cargadoEn : `${cargadoEn}Z`);
  const hora = f.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const dia = f.toDateString() === ahora.toDateString() ? "" : `el ${f.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" })} `;
  return `Datos cargados ${dia}a las ${hora}`;
}

/** «Técnico, Masivo , BO» → las etiquetas, sin vacías ni repetidas. */
export function leerEtiquetas(texto: string): string[] {
  const vistas = new Set<string>();
  return texto.split(",").map(x => x.trim()).filter(x => {
    const k = x.toLocaleLowerCase("es");
    if (!x || vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/** Lo que se pone en el hueco del logo cuando el área no tiene imagen. */
export const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toLocaleUpperCase("es")).join("");
