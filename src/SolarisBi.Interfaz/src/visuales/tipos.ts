import type { Caja } from "../editor/rejilla";

export type TipoVisual =
  | "tarjeta" | "columnas" | "barras" | "lineas" | "areas" | "combinado" | "circular" | "dispersion"
  | "medidor" | "treemap" | "embudo" | "cascada" | "tabla" | "matriz" | "segmentacion" | "texto";

export type Opciones = {
  apilado: "agrupado" | "apilado" | "porcentaje";
  etiquetas: boolean;
  dona: boolean;
  ejeSecundario: boolean;
  cuadrantes: "no" | "promedio" | "total";
  barrasDatos: boolean;
  semaforo: boolean;
  sentido: "mayor" | "menor";
  calor: boolean;
  subtotales: boolean;
  medidaMuestra: string;
  muestraMinima: number;
  objetivo: string;
  maximo: string;
  campoPeriodo: string;
  orden: "categoria" | "valor";
  limite: number;
  texto: string;
  /** Segmentación: lista de casillas, desplegable con varios valores o rango de fechas. */
  estiloSegmento: "lista" | "desplegable" | "rango";
  /** Tarjeta: pie «X de Y unidad», con X = medidaParte e Y = medidaMuestra. */
  medidaParte: string;
  unidad: string;
  /** «Qué es bueno» por medida, cuando difiere del general (`sentido`). */
  sentidos: Record<string, "mayor" | "menor">;
  /** Tabla: cada columna se colorea de rojo a verde según sus propios valores. */
  calorColumnas: boolean;
  /** Tabla, matriz o gráfica: botones para cambiar el campo de las filas o del eje (dos o más campos). */
  selectorCampos: string[];
  /** Línea bajo el título. */
  subtitulo: string;
  mostrarTitulo: boolean;
  tituloEjeX: string;
  tituloEjeY: string;
  leyenda: boolean;
  /** Color elegido para una serie o categoría: nombre → posición en la paleta (0 a 11). */
  colores: Record<string, number>;
  /** Filtros que solo afectan a este visual. */
  filtros: FiltroVisual[];
  /** Al cambiar el tamaño, ancho y alto van a la vez (también manteniendo Mayús). */
  mantenerProporcion: boolean;
};

export type FiltroVisual = { campo: string; operador: string; valores: string[] };

/** Configuración de un visual: sin datos ni credenciales. Es lo que se guarda en las páginas del informe. */
export type Visual = {
  id: string;
  tipo: TipoVisual;
  titulo: string;
  /** Posición y tamaño en la rejilla del lienzo (ver editor/rejilla.ts). Los filtros no la usan. */
  caja: Caja;
  /** Eje (con varios niveles se puede profundizar), filas de tabla/matriz, detalle de dispersión o campo de segmentación. */
  categorias: string[];
  /** Series (color) o columnas de la matriz. */
  serie: string;
  /** Medidas. En dispersión: X, Y y tamaño. */
  valores: string[];
  /** Solo en combinado: medidas que se dibujan como línea. */
  lineas: string[];
  opciones: Opciones;
};

export const opcionesPorDefecto = (): Opciones => ({
  apilado: "agrupado", etiquetas: true, dona: false, ejeSecundario: false, cuadrantes: "promedio",
  barrasDatos: true, semaforo: false, sentido: "mayor", calor: false, subtotales: true,
  medidaMuestra: "", muestraMinima: 0, objetivo: "", maximo: "", campoPeriodo: "", orden: "categoria", limite: 200, texto: "",
  estiloSegmento: "desplegable", medidaParte: "", unidad: "", sentidos: {}, calorColumnas: false, selectorCampos: [], subtitulo: "",
  mostrarTitulo: true, tituloEjeX: "", tituloEjeY: "", leyenda: true, colores: {}, filtros: [], mantenerProporcion: false,
});

export const NOMBRES: Record<TipoVisual, string> = {
  tarjeta: "Tarjeta KPI", columnas: "Columnas", barras: "Barras", lineas: "Líneas", areas: "Áreas", combinado: "Columnas y líneas",
  circular: "Circular", dispersion: "Dispersión", medidor: "Medidor", treemap: "Treemap", embudo: "Embudo", cascada: "Cascada",
  tabla: "Tabla", matriz: "Matriz", segmentacion: "Segmentación", texto: "Texto",
};

/** Valor de un campo en un punto pulsado. null = vacío. */
export type Valor = { campo: string; valor: string | null };
/** Selección cruzada: lo pulsado en un visual filtra los demás. Cada punto es un conjunto de campo=valor. */
export type Seleccion = { visualId: string; puntos: Valor[][] } | null;
export type PasoExploracion = Valor;
