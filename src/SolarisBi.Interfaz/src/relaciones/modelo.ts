// Reglas del módulo de relaciones, sin interfaz: cardinalidad, problemas de estructura y estados con su colorimetría.
import type { AnalisisRelacion, DefinicionModelo, Observada, Relacion } from "../api";

export type Nivel = "ok" | "aviso" | "error" | "neutro";
export type Estado = { nivel: Nivel; texto: string; detalles: string[] };
/** Qué elemento señala un problema: al pulsarlo se selecciona en el diagrama. */
export type Objetivo = { tipo: "tabla"; tabla: string; columna?: string } | { tipo: "relacion"; indice: number };
export type Problema = { nivel: Nivel; titulo: string; texto: string; objetivo?: Objetivo };

const GRAVEDAD: Record<Nivel, number> = { neutro: 0, ok: 1, aviso: 2, error: 3 };
export const peor = (...n: Nivel[]): Nivel => n.reduce((a, b) => (GRAVEDAD[b] > GRAVEDAD[a] ? b : a), "neutro" as Nivel);
export const ETIQUETA_NIVEL: Record<Nivel, string> = { ok: "Correcto", aviso: "Advertencia", error: "Error", neutro: "Sin verificar" };
export const ICONO_NIVEL: Record<Nivel, string> = { ok: "✓", aviso: "!", error: "✕", neutro: "○" };

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const claveRelacion = (r: { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string }) =>
  `${r.desdeTabla}[${r.desdeColumna}]→${r.haciaTabla}[${r.haciaColumna}]`.toLowerCase();
/** La misma pareja de columnas en cualquier sentido. */
export const parColumnas = (r: Relacion) =>
  [`${r.desdeTabla}[${r.desdeColumna}]`, `${r.haciaTabla}[${r.haciaColumna}]`].map(x => x.toLowerCase()).sort().join("|");

// ---------- cardinalidad ----------
/** Lo que se dibuja en cada extremo de la línea: [lado «desde», lado «hacia»]. */
export function extremos(c: string): [string, string] {
  if (c === "uno-uno") return ["1", "1"];
  if (c === "muchos-muchos") return ["∗", "∗"];
  return ["∗", "1"];
}
export const NOMBRE_CARDINALIDAD: Record<string, string> = {
  "muchos-uno": "Muchos a uno (∗:1)", "uno-uno": "Uno a uno (1:1)", "muchos-muchos": "Muchos a muchos (∗:∗)",
};

/** Cómo se lee la cardinalidad observada de A[x] frente a B[y]. */
export function textoObservada(o: Observada, a: string, b: string): string {
  switch (o) {
    case "uno-uno": return `${a} (1) — ${b} (1): uno a uno`;
    case "muchos-uno": return `${b} (1) → ${a} (∗): uno a muchos`;
    case "uno-muchos": return `${a} (1) → ${b} (∗): uno a muchos`;
    case "muchos-muchos": return `${a} (∗) — ${b} (∗): las dos columnas tienen valores repetidos`;
    default: return "No se puede determinar con certeza";
  }
}

/** El análisis visto desde la otra punta (para no volver a pedirlo al invertir la relación). */
export function invertirAnalisis(a: AnalisisRelacion): AnalisisRelacion {
  const obs: Record<Observada, Observada> = { "uno-uno": "uno-uno", "muchos-uno": "uno-muchos", "uno-muchos": "muchos-uno", "muchos-muchos": "muchos-muchos", indeterminada: "indeterminada" };
  return {
    ...a, desde: a.hacia, hacia: a.desde, desdeSinCorrespondencia: a.haciaSinCorrespondencia, haciaSinCorrespondencia: a.desdeSinCorrespondencia,
    admiteMuchosUno: a.admiteUnoMuchos, admiteUnoMuchos: a.admiteMuchosUno, observada: obs[a.observada],
  };
}

/** Las cuatro formas de configurar una relación entre A (desde) y B (hacia), vistas por quien la mira. */
export type OpcionCardinalidad = "muchos-uno" | "uno-muchos" | "uno-uno" | "muchos-muchos";
export const OPCIONES: OpcionCardinalidad[] = ["muchos-uno", "uno-muchos", "uno-uno", "muchos-muchos"];

export function textoOpcion(o: OpcionCardinalidad, a: string, b: string): string {
  return { "muchos-uno": `${a} (∗) → ${b} (1)`, "uno-muchos": `${a} (1) → ${b} (∗)`, "uno-uno": `${a} (1) — ${b} (1)`, "muchos-muchos": `${a} (∗) — ${b} (∗)` }[o];
}

/** Aplica una opción: «uno a muchos» se guarda como muchos-uno con los lados cambiados (el lado «muchos» va siempre en «desde»). */
export function conOpcion(r: Relacion, o: OpcionCardinalidad): Relacion {
  if (o === "uno-muchos") return { ...r, desdeTabla: r.haciaTabla, desdeColumna: r.haciaColumna, haciaTabla: r.desdeTabla, haciaColumna: r.desdeColumna, cardinalidad: "muchos-uno" };
  return { ...r, cardinalidad: o };
}

/** ¿La contradicen los datos? El análisis debe estar orientado como la relación (A = desde, B = hacia). */
export function compatibilidad(o: OpcionCardinalidad, an: AnalisisRelacion | null, a: string, b: string): { permitida: boolean; motivo?: string } {
  if (!an || an.certeza === "ninguna") return { permitida: true, motivo: "Sin datos para comprobarla." };
  if (!an.tiposCompatibles) return { permitida: false, motivo: "Los tipos de dato de las dos columnas no son compatibles." };
  const rep = (p: AnalisisRelacion["desde"]) => (p ? `${p.valoresRepetidos.toLocaleString("es-ES")} valores repetidos` : "valores repetidos");
  switch (o) {
    case "muchos-uno": return an.admiteMuchosUno ? { permitida: true } : { permitida: false, motivo: `${b} tiene ${rep(an.hacia)}: no puede ser el lado «uno».` };
    case "uno-muchos": return an.admiteUnoMuchos ? { permitida: true } : { permitida: false, motivo: `${a} tiene ${rep(an.desde)}: no puede ser el lado «uno».` };
    case "uno-uno": return an.admiteUnoUno ? { permitida: true }
      : { permitida: false, motivo: `Para uno a uno las dos columnas deben ser únicas; ${!an.admiteUnoMuchos ? a : b} tiene valores repetidos.` };
    default: return { permitida: true, motivo: "Se guarda, pero las consultas no la usan para filtrar (duplicaría los totales)." };
  }
}

export const opcionDe = (r: Relacion): OpcionCardinalidad =>
  r.cardinalidad === "uno-uno" || r.cardinalidad === "muchos-muchos" ? r.cardinalidad : "muchos-uno";

/** La relación configurada frente a lo que dicen los datos completos. */
export function validarConfigurada(r: Relacion, an: AnalisisRelacion | null): Estado {
  const a = `«${r.desdeTabla}[${r.desdeColumna}]»`, b = `«${r.haciaTabla}[${r.haciaColumna}]»`;
  if (!an) return { nivel: "neutro", texto: "Sin analizar", detalles: [] };
  if (an.certeza === "ninguna") return { nivel: an.tiposCompatibles ? "neutro" : "error", texto: an.tiposCompatibles ? "No se puede determinar con certeza" : "Tipos incompatibles", detalles: an.mensajes };
  const c = compatibilidad(opcionDe(r), an, a, b);
  if (!c.permitida) {
    const alternativa = an.recomendada
      ? ` Configuración compatible: ${textoOpcion(an.recomendada.desdeTabla === r.desdeTabla ? (an.recomendada.cardinalidad as OpcionCardinalidad) : "uno-muchos", r.desdeTabla, r.haciaTabla)}.`
      : "";
    return { nivel: "error", texto: "Cardinalidad incompatible", detalles: [`${c.motivo}${alternativa}`, ...an.mensajes] };
  }
  if (r.cardinalidad === "muchos-muchos") return { nivel: "aviso", texto: "Muchos a muchos: no filtra", detalles: [c.motivo ?? "", ...an.mensajes.filter(m => !m.startsWith("Cardinalidad incompatible"))] };
  return { nivel: an.nivel === "error" ? "aviso" : an.nivel, texto: an.nivel === "ok" ? "Cardinalidad correcta" : "Correcta, con avisos", detalles: an.mensajes };
}

// ---------- estructura del modelo ----------
/** Relaciones duplicadas, consigo misma, ambiguas (varias activas o ciclos) y conflictos de dirección. Solo mira la definición. */
export function problemasEstructurales(def: DefinicionModelo): Problema[] {
  const res: Problema[] = [];
  const existe = (t: string) => def.tablas.some(x => igual(x.nombre, t));
  const vistos = new Map<string, number>();
  def.relaciones.forEach((r, i) => {
    const nombre = `${r.desdeTabla}[${r.desdeColumna}] → ${r.haciaTabla}[${r.haciaColumna}]`;
    if (!existe(r.desdeTabla) || !existe(r.haciaTabla))
      res.push({ nivel: "error", titulo: "Tabla inexistente", texto: `${nombre} usa una tabla que no está en el modelo.`, objetivo: { tipo: "relacion", indice: i } });
    if (igual(r.desdeTabla, r.haciaTabla))
      res.push({ nivel: "error", titulo: "Relación consigo misma", texto: `${nombre}: una tabla no puede relacionarse consigo misma; duplica la tabla o usa una unificación.`, objetivo: { tipo: "relacion", indice: i } });
    const par = parColumnas(r);
    if (vistos.has(par)) res.push({ nivel: "error", titulo: "Relación duplicada", texto: `${nombre} repite la relación n.º ${vistos.get(par)! + 1}. Elimina una de las dos.`, objetivo: { tipo: "relacion", indice: i } });
    else vistos.set(par, i);
  });

  // Caminos activos: con más de un camino entre dos tablas, el filtro no sabe cuál seguir.
  const activas = def.relaciones.map((r, i) => ({ r, i })).filter(x => x.r.activa && x.r.cardinalidad !== "muchos-muchos" && !igual(x.r.desdeTabla, x.r.haciaTabla));
  const pares = new Map<string, number[]>();
  for (const { r, i } of activas) {
    const k = [r.desdeTabla.toLowerCase(), r.haciaTabla.toLowerCase()].sort().join("|");
    pares.set(k, [...(pares.get(k) ?? []), i]);
  }
  for (const lista of pares.values())
    if (lista.length > 1) {
      const r = def.relaciones[lista[0]];
      res.push({ nivel: "aviso", titulo: "Relación ambigua", texto: `Hay ${lista.length} relaciones activas entre «${r.desdeTabla}» y «${r.haciaTabla}»: deja solo una activa y desactiva las demás.`, objetivo: { tipo: "relacion", indice: lista[1] } });
    }
  const vecinos = new Map<string, { a: string; i: number }[]>();
  const camino = (de: string, a: string): number[] | null => {
    const previo = new Map<string, { t: string; i: number }>([[de, { t: "", i: -1 }]]);
    const cola = [de];
    while (cola.length) {
      const t = cola.shift()!;
      if (t === a) break;
      for (const v of vecinos.get(t) ?? []) if (!previo.has(v.a)) { previo.set(v.a, { t, i: v.i }); cola.push(v.a); }
    }
    if (!previo.has(a)) return null;
    const usadas: number[] = [];
    for (let t = a; t !== de; t = previo.get(t)!.t) usadas.push(previo.get(t)!.i);
    return usadas;
  };
  const yaAvisadas = new Set<string>([...pares.entries()].filter(e => e[1].length > 1).map(e => e[0]));
  for (const { r, i } of activas) {
    const d = r.desdeTabla.toLowerCase(), h = r.haciaTabla.toLowerCase();
    const otro = camino(d, h);
    if (otro && !yaAvisadas.has([d, h].sort().join("|"))) {
      const ciclo = [...otro, i];
      const doble = ciclo.some(j => def.relaciones[j].direccion === "doble");
      res.push({
        nivel: doble ? "error" : "aviso", titulo: doble ? "Conflicto de dirección del filtro" : "Relación circular",
        texto: `«${r.desdeTabla}» y «${r.haciaTabla}» ya estaban unidas por otro camino activo (${ciclo.length} relaciones forman un ciclo): el filtro puede llegar por rutas distintas.` +
          (doble ? " Con dirección doble en el ciclo, los filtros se contradicen: pon esas relaciones en dirección simple o desactiva una." : " Desactiva una de las relaciones del ciclo."),
        objetivo: { tipo: "relacion", indice: i },
      });
    }
    vecinos.set(d, [...(vecinos.get(d) ?? []), { a: h, i }]);
    vecinos.set(h, [...(vecinos.get(h) ?? []), { a: d, i }]);
  }
  return res;
}

/** Problemas de una relación concreta (los que la señalan). */
export const problemasDe = (problemas: Problema[], indice: number) =>
  problemas.filter(p => p.objetivo?.tipo === "relacion" && p.objetivo.indice === indice);

/** «Tabla[Columna]» citados en un mensaje del servidor, para señalar la columna en el diagrama. */
export function referenciasEn(texto: string): { tabla: string; columna?: string }[] {
  const res: { tabla: string; columna?: string }[] = [];
  for (const m of texto.matchAll(/«([^»[\]]+)(?:\[([^\]»]+)\])?»/g)) res.push(m[2] ? { tabla: m[1], columna: m[2] } : { tabla: m[1] });
  return res;
}
