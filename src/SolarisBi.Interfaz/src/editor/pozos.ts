// Los «pozos» de cada tipo de visual: dónde se sueltan los campos y medidas, y qué parte del visual rellenan.
import type { Catalogo, DefinicionModelo } from "../api";
import type { Opciones, TipoVisual, Visual } from "../visuales/tipos";

export type Clase = "campo" | "medida";
/** Lo que se arrastra o se pulsa en el panel de datos. */
export type Elemento = { clase: Clase; nombre: string; tipo: string };

export const esFecha = (tipo: string) => tipo.startsWith("DATE") || tipo.startsWith("TIMESTAMP");
export const esNumero = (tipo: string) => /^(TINY|SMALL|BIG|HUGE|U)?INT|^(DOUBLE|FLOAT|REAL|DECIMAL)/.test(tipo);

/** Todo lo que se puede usar en un visual: los campos de las tablas con datos y las medidas del modelo. */
export function elementosDe(catalogo: Catalogo | null, def: DefinicionModelo): Elemento[] {
  const campos: Elemento[] = (catalogo?.tablas ?? []).filter(t => t.cargada)
    .flatMap(t => t.columnas.map(c => ({ clase: "campo" as const, nombre: `${t.nombre}[${c.nombre}]`, tipo: c.tipo })));
  return [...campos, ...def.medidas.map(m => ({ clase: "medida" as const, nombre: m.nombre, tipo: m.formato }))];
}

// Arrastrar y soltar: mientras se arrastra solo se ven los nombres de los formatos, así que la clase va en uno de ellos.
const FORMATO = "application/x-solaris-elemento";
const formatoDeClase = (c: "campo" | "medida" | "fecha") => `application/x-solaris-${c}`;

export function empezarArrastre(datos: DataTransfer, e: Elemento) {
  datos.setData(FORMATO, JSON.stringify(e));
  datos.setData(formatoDeClase(e.clase), e.nombre);
  if (e.clase === "campo" && esFecha(e.tipo)) datos.setData(formatoDeClase("fecha"), e.nombre);
  datos.setData("text/plain", e.nombre);
  datos.effectAllowed = "copy";
}

export const sePuedeSoltar = (datos: DataTransfer, p: Pozo) => datos.types.includes(formatoDeClase(p.acepta));

export function leerArrastre(datos: DataTransfer): Elemento | null {
  try {
    const e = JSON.parse(datos.getData(FORMATO)) as Elemento;
    return (e.clase === "campo" || e.clase === "medida") && typeof e.nombre === "string" ? e : null;
  } catch { return null; }
}

export type Pozo = {
  clave: string; etiqueta: string; acepta: Clase | "fecha"; varios: boolean;
  leer: (v: Visual) => string[];
  escribir: (v: Visual, l: string[]) => Visual;
};

export const admite = (p: Pozo, e: Elemento) => (p.acepta === "fecha" ? e.clase === "campo" && esFecha(e.tipo) : p.acepta === e.clase);

type Lista = "categorias" | "valores" | "lineas";
const lista = (clave: Lista, etiqueta: string, acepta: Clase, varios: boolean): Pozo => ({
  clave, etiqueta, acepta, varios,
  leer: v => (varios ? v[clave].filter(Boolean) : v[clave].slice(0, 1).filter(Boolean)),
  escribir: (v, l) => ({ ...v, [clave]: varios ? l : l.slice(-1) }),
});

/** Una posición fija dentro de «valores» (la dispersión usa X, Y y tamaño). */
const posicion = (i: number, etiqueta: string): Pozo => ({
  clave: `valor${i}`, etiqueta, acepta: "medida", varios: false,
  leer: v => (v.valores[i] ? [v.valores[i]] : []),
  escribir: (v, l) => {
    const x = [v.valores[0] ?? "", v.valores[1] ?? "", v.valores[2] ?? ""];
    x[i] = l[l.length - 1] ?? "";
    return { ...v, valores: x };
  },
});

const serie = (etiqueta: string): Pozo => ({
  clave: "serie", etiqueta, acepta: "campo", varios: false,
  leer: v => (v.serie ? [v.serie] : []),
  escribir: (v, l) => ({ ...v, serie: l[l.length - 1] ?? "" }),
});

type ClaveTexto = "objetivo" | "maximo" | "medidaMuestra" | "medidaParte" | "campoPeriodo";
const opcion = (clave: ClaveTexto, etiqueta: string, acepta: Clase | "fecha"): Pozo => ({
  clave, etiqueta, acepta, varios: false,
  leer: v => (v.opciones[clave] ? [v.opciones[clave]] : []),
  escribir: (v, l) => ({ ...v, opciones: { ...v.opciones, [clave]: l[l.length - 1] ?? "" } as Opciones }),
});

const selector: Pozo = {
  clave: "selectorCampos", etiqueta: "Selector de campo (botones para cambiar las filas o el eje)", acepta: "campo", varios: true,
  leer: v => v.opciones.selectorCampos,
  escribir: (v, l) => ({ ...v, opciones: { ...v.opciones, selectorCampos: l } }),
};

const selectorMedidas: Pozo = {
  clave: "selectorMedidas", etiqueta: "Selector de medida (botones para cambiar la medida que se ve)", acepta: "medida", varios: true,
  leer: v => v.opciones.selectorMedidas,
  escribir: (v, l) => ({ ...v, opciones: { ...v.opciones, selectorMedidas: l } }),
};
/** Los pozos de los selectores no dibujan nada por sí mismos: solo dan botones. */
export const esSelector = (p: Pozo) => p.clave === "selectorCampos" || p.clave === "selectorMedidas";

const CARTESIANA = (dimension: string, valores: string) =>
  [lista("categorias", dimension, "campo", true), lista("valores", valores, "medida", true), serie("Leyenda"), selector, selectorMedidas];
const PARTES = [lista("categorias", "Dimensión o categoría", "campo", true), lista("valores", "Medida principal", "medida", false), selector];

export function pozosDe(tipo: TipoVisual): Pozo[] {
  switch (tipo) {
    case "tarjeta": return [
      lista("valores", "Medida principal", "medida", false), opcion("objetivo", "Objetivo", "medida"),
      opcion("medidaParte", "Pie: parte («X de…»)", "medida"), opcion("medidaMuestra", "Pie: total o muestra", "medida"),
      opcion("campoPeriodo", "Pie: periodo (fecha)", "fecha"),
    ];
    case "medidor": return [
      lista("valores", "Medida principal", "medida", false), opcion("objetivo", "Objetivo", "medida"), opcion("maximo", "Máximo (vacío = automático)", "medida"),
      opcion("medidaMuestra", "Pie: muestra", "medida"), opcion("campoPeriodo", "Pie: periodo (fecha)", "fecha"),
    ];
    case "anillos": return [lista("valores", "Medidas (un anillo por cada una)", "medida", true)];
    case "columnas": case "lineas": case "areas": return CARTESIANA("Eje X (dimensión)", "Eje Y (medidas)");
    // En las barras horizontales los ejes están cambiados.
    case "barras": return CARTESIANA("Eje Y (dimensión)", "Eje X (medidas)");
    case "combinado": return [
      lista("categorias", "Eje X (dimensión)", "campo", true), lista("valores", "Eje Y: columnas", "medida", true),
      lista("lineas", "Eje Y: líneas", "medida", true), selector, selectorMedidas,
    ];
    case "circular": case "treemap": case "embudo": case "cascada": return PARTES;
    case "dispersion": return [
      lista("categorias", "Dimensión (un punto por cada)", "campo", false), serie("Leyenda (color)"),
      posicion(0, "Eje X"), posicion(1, "Eje Y"), posicion(2, "Tamaño"),
    ];
    case "tabla": return [
      lista("categorias", "Dimensiones (filas)", "campo", true), lista("valores", "Medidas (columnas)", "medida", true),
      opcion("medidaMuestra", "Muestra (para la muestra mínima)", "medida"), selector,
    ];
    case "matriz": return [lista("categorias", "Dimensiones (filas)", "campo", true), serie("Dimensión en columnas"), lista("valores", "Medidas", "medida", true), selector];
    case "segmentacion": return [lista("categorias", "Campo", "campo", false)];
    case "texto": return [];
  }
}

/** Añade un elemento a un pozo concreto. En los pozos de un solo valor sustituye al que hubiera. */
export function ponerEn(v: Visual, p: Pozo, e: Elemento): Visual {
  if (!admite(p, e)) return v;
  const actual = p.leer(v);
  if (actual.includes(e.nombre)) return v;
  return p.escribir(v, p.varios ? [...actual, e.nombre] : [e.nombre]);
}

/** ¿El visual usa este elemento en algún pozo? */
export const usa = (v: Visual, e: Pick<Elemento, "nombre">) => pozosDe(v.tipo).some(p => p.leer(v).includes(e.nombre));

/**
 * Pulsar un elemento del panel de datos: si el visual ya lo usa, se quita de todos los pozos; si no, va al primer pozo que
 * lo admita y tenga sitio. Las opciones secundarias (objetivo, pie, selector) solo se rellenan arrastrando o desde su lista.
 */
export function alternarElemento(v: Visual, e: Elemento): Visual {
  const pozos = pozosDe(v.tipo);
  if (usa(v, e)) return pozos.reduce((x, p) => (p.leer(x).includes(e.nombre) ? p.escribir(x, p.leer(x).filter(n => n !== e.nombre)) : x), v);
  const principales = pozos.filter(p => admite(p, e) && ["categorias", "valores", "valor0", "valor1", "valor2", "lineas"].includes(p.clave));
  const libre = principales.find(p => p.varios || p.leer(v).length === 0) ?? principales[principales.length - 1];
  return libre ? ponerEn(v, libre, e) : v;
}

/** El tipo de visual que tiene sentido crear al pulsar un elemento sin ningún visual seleccionado. */
export const tipoPara = (e: Elemento): TipoVisual => (e.clase === "medida" ? "tarjeta" : "tabla");

/** Al elegir el campo de un filtro, una fecha pasa a «desde / hasta» y lo demás vuelve al desplegable. */
export function ajustarSegmento(antes: Visual, v: Visual, elementos: Elemento[]): Visual {
  if (v.tipo !== "segmentacion" || antes.categorias[0] === v.categorias[0] || !v.categorias[0]) return v;
  const fecha = esFecha(elementos.find(e => e.nombre === v.categorias[0])?.tipo ?? "");
  const estilo = fecha ? "rango" : v.opciones.estiloSegmento === "rango" ? "desplegable" : v.opciones.estiloSegmento;
  return { ...v, opciones: { ...v.opciones, estiloSegmento: estilo } };
}

/**
 * Qué cambian los botones del visual: el campo de las filas o del eje, o la medida. Hacen falta dos o más.
 * Si se han puesto los dos selectores, manda el de campos.
 */
export function selectorDe(v: Visual): "campo" | "medida" | null {
  if (v.opciones.selectorCampos.length >= 2) return "campo";
  return v.opciones.selectorMedidas.length >= 2 && pozosDe(v.tipo).some(p => p.clave === "selectorMedidas") ? "medida" : null;
}

/** Lo que se puede elegir con los botones del selector. */
export function alternativasDe(v: Visual): string[] {
  const s = selectorDe(v);
  return s === "campo" ? v.opciones.selectorCampos : s === "medida" ? v.opciones.selectorMedidas : [];
}

/**
 * El visual tal y como se calcula, con lo elegido en su selector: el campo, en lugar del primero de las filas o del eje;
 * la medida, en lugar de la primera (en la combinada, de la primera línea).
 */
export function visualEfectivo(v: Visual, eleccion: number): Visual {
  const alt = alternativasDe(v);
  if (!alt.length) return v;
  const elegido = alt[Math.min(Math.max(0, eleccion), alt.length - 1)];
  const delante = (l: string[]) => [elegido, ...l.slice(1).filter(c => c !== elegido)];
  if (selectorDe(v) === "campo") return { ...v, categorias: delante(v.categorias) };
  if (v.tipo === "combinado" && v.lineas.length) return { ...v, lineas: delante(v.lineas) };
  return { ...v, valores: delante(v.valores) };
}
