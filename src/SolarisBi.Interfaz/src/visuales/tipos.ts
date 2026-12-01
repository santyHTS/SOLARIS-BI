import type { Caja } from "../editor/rejilla";

export type TipoVisual =
  | "tarjeta" | "columnas" | "barras" | "lineas" | "areas" | "combinado" | "circular" | "dispersion"
  | "medidor" | "anillos" | "treemap" | "embudo" | "cascada" | "tabla" | "matriz" | "segmentacion" | "texto";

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
  /** Gráfica: botones para cambiar la medida que se ve (en la combinada, la de la línea). */
  selectorMedidas: string[];
  /** Anillos: verde desde (o, si menor es mejor, hasta) este valor, en la unidad que se ve (90 = 90 %). */
  umbralBueno: number;
  /** Anillos: rojo por debajo (o, si menor es mejor, por encima) de este valor. */
  umbralMalo: number;
  /** Anillos: nota bajo cada anillo («peso 10 %», «no puntúa»), por medida. */
  notas: Record<string, string>;
  /** Combinada: las columnas, abajo y con su propia escala, de fondo; la línea, con el eje ajustado a sus valores. */
  columnasDeFondo: boolean;
  /** Filtro: en la vista publicada va dentro de «Más filtros», plegado. */
  masFiltros: boolean;
  /**
   * Tono de la tarjeta (filo, borde y degradado): -1 = el de SOLARIS; 0 a 11 = un color de la paleta de series.
   * El degradado no se quita: solo cambia su color.
   */
  tono: number;
  /** La cifra de la tarjeta, en el color del tono. */
  tonoCifra: boolean;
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
  /** Colocación libre: los visuales con el mismo grupo se seleccionan y se mueven juntos. Sin grupo, se omite. */
  grupo?: string;
};

export const opcionesPorDefecto = (): Opciones => ({
  apilado: "agrupado", etiquetas: true, dona: false, ejeSecundario: false, cuadrantes: "promedio",
  barrasDatos: true, semaforo: false, sentido: "mayor", calor: false, subtotales: true,
  medidaMuestra: "", muestraMinima: 0, objetivo: "", maximo: "", campoPeriodo: "", orden: "categoria", limite: 200, texto: "",
  estiloSegmento: "desplegable", medidaParte: "", unidad: "", sentidos: {}, calorColumnas: false, selectorCampos: [], subtitulo: "",
  mostrarTitulo: true, tituloEjeX: "", tituloEjeY: "", leyenda: true, colores: {}, filtros: [], mantenerProporcion: false,
  selectorMedidas: [], umbralBueno: 90, umbralMalo: 50, notas: {}, columnasDeFondo: true, masFiltros: false,
  tono: -1, tonoCifra: false,
});

/** Visuales con filo y degradado propios, a los que se les puede cambiar el tono. */
export const CON_TONO: TipoVisual[] = ["tarjeta", "combinado", "medidor", "anillos", "texto"];
/** La clase del tono de un visual, o "" si lleva el de SOLARIS. */
export const claseTono = (v: Visual) =>
  (CON_TONO.includes(v.tipo) && v.opciones.tono >= 0 ? `tono tono-${v.opciones.tono}${v.opciones.tonoCifra ? " tono-cifra" : ""}` : "");

export const NOMBRES: Record<TipoVisual, string> = {
  tarjeta: "Tarjeta KPI", columnas: "Columnas", barras: "Barras", lineas: "Líneas", areas: "Áreas", combinado: "Columnas y líneas",
  circular: "Circular", dispersion: "Dispersión", medidor: "Medidor", anillos: "Indicadores en anillo", treemap: "Treemap", embudo: "Embudo", cascada: "Cascada",
  tabla: "Tabla", matriz: "Matriz", segmentacion: "Segmentación", texto: "Texto",
};

/** Valor de un campo en un punto pulsado. null = vacío. */
export type Valor = { campo: string; valor: string | null };
/** Selección cruzada: lo pulsado en un visual filtra los demás. Cada punto es un conjunto de campo=valor. */
export type Seleccion = { visualId: string; puntos: Valor[][] } | null;
export type PasoExploracion = Valor;
