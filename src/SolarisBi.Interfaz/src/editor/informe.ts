// El informe: páginas con sus visuales. Es lo único que se guarda; lo pulsado y lo filtrado vive solo mientras se mira.
import { NOMBRES, opcionesPorDefecto, type FiltroVisual, type TipoVisual, type Visual } from "../visuales/tipos";
import { formatoPorDefecto, leerFormato, type FormatoHoja } from "./hoja";
import { cajaInicial, compactar, fluir, leerCaja, primerHueco, TAMANOS, type Caja, type Cajas } from "./rejilla";

/** Una página: su hoja (tamaño, orientación y filtros) y sus visuales. */
export type Pagina = { id: string; nombre: string; formato: FormatoHoja; visuales: Visual[] };
export type Informe = { paginas: Pagina[] };

let contador = 0;
export const nuevoId = (letra: string) => `${letra}${Date.now().toString(36)}-${++contador}`;

/** Una página nueva copia la hoja de la que se indique (así todas las del informe salen iguales). */
export const paginaNueva = (nombre: string, formato: FormatoHoja = formatoPorDefecto()): Pagina =>
  ({ id: nuevoId("p"), nombre, formato: { ...formato }, visuales: [] });

export function visualNuevo(tipo: TipoVisual): Visual {
  const opciones = opcionesPorDefecto();
  if (tipo === "tabla") { opciones.calorColumnas = true; opciones.limite = 500; }
  return { id: nuevoId("v"), tipo, titulo: "", caja: cajaInicial(tipo), categorias: [], serie: "", valores: [], lineas: [], opciones };
}

/** Los filtros están en su panel; todo lo demás ocupa sitio en el lienzo. */
export const enLienzo = (v: Visual) => v.tipo !== "segmentacion";
export const cajasDe = (visuales: Visual[]): Cajas => Object.fromEntries(visuales.filter(enLienzo).map(v => [v.id, v.caja]));
export const ponerCajas = (visuales: Visual[], cajas: Cajas) => visuales.map(v => (cajas[v.id] ? { ...v, caja: cajas[v.id] } : v));

/** Añade un visual en el primer hueco libre, con el tamaño que tenga. */
export function colocar(visuales: Visual[], nuevo: Visual): Visual[] {
  if (!enLienzo(nuevo)) return [...visuales, nuevo];
  const caja = primerHueco(Object.values(cajasDe(visuales)), nuevo.caja.w, nuevo.caja.h);
  return [...visuales, { ...nuevo, caja }];
}

/** Cambia la caja de un visual y recoloca a los que estorben (en colocación libre, nadie se mueve). */
export const cambiarCaja = (visuales: Visual[], id: string, caja: Caja, libre = false) =>
  ponerCajas(visuales, libre ? { ...cajasDe(visuales), [id]: caja } : compactar({ ...cajasDe(visuales), [id]: caja }, id));

/** Grupos: un id nuevo para los seleccionados, o quitarlo. */
export const agrupar = (visuales: Visual[], ids: string[]): Visual[] => {
  const grupo = nuevoId("g");
  return visuales.map(v => (ids.includes(v.id) ? { ...v, grupo } : v));
};
export const desagrupar = (visuales: Visual[], ids: string[]): Visual[] =>
  visuales.map(v => (ids.includes(v.id) ? (({ grupo: _, ...resto }) => resto)(v) : v));
/** Los compañeros de grupo de un visual (él incluido). */
export const grupoDe = (visuales: Visual[], id: string): string[] => {
  const g = visuales.find(v => v.id === id)?.grupo;
  return g ? visuales.filter(v => v.grupo === g).map(v => v.id) : [id];
};

/** «Organizar»: todos seguidos, en el orden en que se ven y sin cambiar sus tamaños. */
export function organizar(visuales: Visual[]): Visual[] {
  const orden = visuales.filter(enLienzo).sort((a, b) => a.caja.y - b.caja.y || a.caja.x - b.caja.x);
  return ponerCajas(visuales, fluir(orden.map(v => ({ id: v.id, w: v.caja.w, h: v.caja.h }))));
}

/** Al cambiar de tipo, un tamaño que nadie ha tocado pasa a ser el inicial del tipo nuevo; uno personalizado se respeta. */
export function cajaAlCambiarTipo(v: Visual, tipo: TipoVisual): Caja {
  const antes = TAMANOS[v.tipo], despues = TAMANOS[tipo];
  const intacto = v.caja.w === antes.w && v.caja.h === antes.h;
  const w = intacto ? despues.w : Math.max(despues.minW, v.caja.w);
  const h = intacto ? despues.h : Math.max(despues.minH, v.caja.h);
  return { x: Math.min(v.caja.x, 60 - w), y: v.caja.y, w, h };
}

const texto = (x: unknown, porDefecto = "") => (typeof x === "string" ? x : porDefecto);
const textos = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {});

const filtrosLeidos = (x: unknown): FiltroVisual[] => (Array.isArray(x) ? x : []).map(objeto)
  .map(f => ({ campo: texto(f.campo), operador: texto(f.operador, "en"), valores: textos(f.valores) }));
const coloresLeidos = (x: unknown) => Object.fromEntries(Object.entries(objeto(x))
  .filter((e): e is [string, number] => typeof e[1] === "number" && Number.isInteger(e[1]) && e[1] >= 0 && e[1] < 12));
const notasLeidas = (x: unknown) => Object.fromEntries(Object.entries(objeto(x))
  .filter((e): e is [string, string] => typeof e[1] === "string").map(([k, t]) => [k, t.slice(0, 40)]));

/** Un visual leído todavía puede no tener caja: los informes anteriores solo guardaban «media fila» o «fila completa». */
type Leido = Omit<Visual, "caja"> & { caja: Caja | null; anchoAntiguo: unknown };

/** Completa un visual leído: las opciones que no existían cuando se guardó toman su valor por defecto. */
function leerVisual(x: unknown): Leido | null {
  const v = objeto(x);
  const tipo = texto(v.tipo) as TipoVisual;
  if (!(tipo in NOMBRES)) return null;
  const base = opcionesPorDefecto();
  const guardadas = objeto(v.opciones);
  const opciones = { ...base } as Record<string, unknown>;
  for (const [k, porDefecto] of Object.entries(base)) {
    const g = guardadas[k];
    // Solo se acepta lo guardado si es del mismo tipo de dato que el valor por defecto.
    if (g !== undefined && typeof g === typeof porDefecto && Array.isArray(g) === Array.isArray(porDefecto) && g !== null) opciones[k] = g;
  }
  opciones.filtros = filtrosLeidos(opciones.filtros);
  opciones.colores = coloresLeidos(opciones.colores);
  opciones.notas = notasLeidas(opciones.notas);
  opciones.selectorCampos = textos(opciones.selectorCampos);
  opciones.selectorMedidas = textos(opciones.selectorMedidas);
  if (!Number.isInteger(opciones.tono) || (opciones.tono as number) < -1 || (opciones.tono as number) > 11) opciones.tono = -1;
  return {
    id: texto(v.id) || nuevoId("v"), tipo, titulo: texto(v.titulo), caja: leerCaja(v.caja), anchoAntiguo: v.ancho,
    categorias: textos(v.categorias), serie: texto(v.serie),
    // En la dispersión las posiciones vacías importan (X, Y, tamaño): no se filtran.
    valores: textos(v.valores), lineas: textos(v.lineas), opciones: opciones as Visual["opciones"],
    ...(texto(v.grupo) ? { grupo: texto(v.grupo).slice(0, 60) } : {}),
  };
}

/**
 * Da sitio a los visuales de una página. Si ninguno tiene caja (informe anterior), se colocan como se veían:
 * las tarjetas arriba y debajo el resto. Si solo faltan algunas, van al primer hueco.
 */
function distribuir(leidos: Leido[], libre: boolean): Visual[] {
  const completo = ({ anchoAntiguo: _, caja, ...v }: Leido, c: Caja): Visual => ({ ...v, caja: c });
  const delLienzo = leidos.filter(v => v.tipo !== "segmentacion");
  const inicial = (v: Leido) => ({ ...cajaInicial(v.tipo), ...(v.anchoAntiguo === 2 && v.tipo !== "tarjeta" ? { w: 60 } : {}) });
  let cajas: Cajas;
  if (delLienzo.every(v => !v.caja)) {
    // Las tarjetas llenaban la fila de arriba (hasta cinco por fila, estiradas); el resto iba debajo.
    const tarjetas = delLienzo.filter(v => v.tipo === "tarjeta");
    const porFila = (i: number) => Math.min(5, tarjetas.length - Math.floor(i / 5) * 5);
    const orden = [
      ...tarjetas.map((v, i) => ({ id: v.id, w: 60 / porFila(i), h: inicial(v).h })),
      ...delLienzo.filter(v => v.tipo !== "tarjeta").map(v => ({ id: v.id, w: inicial(v).w, h: inicial(v).h })),
    ];
    cajas = fluir(orden);
  } else {
    cajas = Object.fromEntries(delLienzo.filter(v => v.caja).map(v => [v.id, v.caja!]));
    for (const v of delLienzo.filter(x => !x.caja)) cajas[v.id] = primerHueco(Object.values(cajas), inicial(v).w, inicial(v).h);
    // En colocación libre cada visual se queda donde se dejó, aunque se solape.
    if (!libre) cajas = compactar(cajas);
  }
  return leidos.map(v => completo(v, cajas[v.id] ?? cajaInicial(v.tipo)));
}

/** Lo que devuelve el servidor, comprobado. Siempre hay al menos una página. */
export function leerInforme(x: unknown): Informe {
  const lista = objeto(x).paginas;
  const paginas = (Array.isArray(lista) ? lista : []).map((p, i) => {
    const o = objeto(p);
    const formato = leerFormato(o.formato);
    return {
      id: texto(o.id) || nuevoId("p"), nombre: texto(o.nombre) || `Página ${i + 1}`, formato,
      visuales: distribuir((Array.isArray(o.visuales) ? o.visuales : []).map(leerVisual).filter((v): v is Leido => v !== null), formato.colocacion === "libre"),
    };
  });
  return { paginas: paginas.length ? paginas : [paginaNueva("Página 1")] };
}

/** Nombre libre del tipo «Página 3». */
export function siguienteNombre(paginas: Pagina[]): string {
  const usados = new Set(paginas.map(p => p.nombre));
  let n = paginas.length + 1;
  while (usados.has(`Página ${n}`)) n++;
  return `Página ${n}`;
}

export function duplicarPagina(p: Pagina, paginas: Pagina[]): Pagina {
  const usados = new Set(paginas.map(x => x.nombre));
  let nombre = `${p.nombre} (copia)`.slice(0, 60);
  for (let n = 2; usados.has(nombre); n++) nombre = `${p.nombre} (copia ${n})`.slice(0, 60);
  return { id: nuevoId("p"), nombre, formato: { ...p.formato }, visuales: p.visuales.map(v => ({ ...structuredClone(v), id: nuevoId("v") })) };
}

/** «Tabla[Columna]» → «Columna». Lo que no tenga corchetes (una medida) se deja igual. */
export function campoCorto(campo: string): string {
  const m = /^.*\[(.*)\]$/.exec(campo);
  return m ? m[1] : campo;
}

/** Nombre para mostrar de un campo o columna: guiones bajos como espacios y mayúscula inicial. */
export function rotulo(campo: string): string {
  const c = campoCorto(campo).replace(/_/g, " ").trim();
  return c ? c[0].toLocaleUpperCase("es") + c.slice(1) : campo;
}
