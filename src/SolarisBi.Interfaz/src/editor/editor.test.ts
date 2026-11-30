import { describe, expect, it } from "vitest";
import type { Conexion, TipoConector } from "../api";
import { consultaDe } from "../visuales/consulta";
import { textoParte } from "../visuales/Indicadores";
import { cambianCampos, diaSiguiente, filtrosDeSegmento, filtrosPara, hayFiltros, moverEnZona, olvidar, vistaVacia } from "../visuales/pagina";
import { tonoCalor } from "../visuales/Tabla";
import { tituloDe } from "../visuales/titulo";
import { opcionesPorDefecto, type Opciones, type Visual } from "../visuales/tipos";
import { campoCorto, duplicarPagina, leerInforme, rotulo, siguienteNombre, visualNuevo } from "./informe";
import {
  admiteConsulta, conexionesDelEquipo, conexionesSugeridas, conexionIgual, filtrarOrigenes, lecturaConCoste, nombreConexionSugerido, nombreTablaValido,
  nombreUnico, OBJETO_CONSULTA, ocultoPorAutenticacion, partirCoincidencia, plantillaDe, relacionesPosibles, seleccionDe, tablasNuevas,
  valoresAutocompletados, valoresIniciales,
} from "./origenes";
import { admite, ajustarSegmento, alternarElemento, pozosDe, usa, visualEfectivo, type Elemento } from "./pozos";

const visual = (p: Partial<Visual>, o: Partial<Opciones> = {}): Visual => ({
  id: "v1", tipo: "tabla", titulo: "", caja: { x: 0, y: 0, w: 30, h: 40 }, categorias: [], serie: "", valores: [], lineas: [],
  opciones: { ...opcionesPorDefecto(), ...o }, ...p,
});
const campo = (nombre: string, tipo = "VARCHAR"): Elemento => ({ clase: "campo", nombre, tipo });
const medida = (nombre: string): Elemento => ({ clase: "medida", nombre, tipo: "numero" });

describe("obtener datos", () => {
  it("BigQuery usa solo el conector ODBC con dialecto bigquery y propone BQCOL", () => {
    const p = plantillaDe("bigquery");
    expect(p.tipo).toBe("Odbc");
    const conector: TipoConector = {
      tipo: "Odbc", nombre: "ODBC", campos: [
        { clave: "dsn", etiqueta: "DSN", tipo: "texto", secreto: false, obligatorio: false },
        { clave: "dialecto", etiqueta: "Dialecto", tipo: "seleccion", secreto: false, obligatorio: false, porDefecto: "estandar" },
        { clave: "contrasena", etiqueta: "Contraseña", tipo: "password", secreto: true, obligatorio: false },
      ],
    };
    expect(valoresIniciales(conector, p)).toEqual({ dsn: "BQCOL", dialecto: "bigquery" });
  });
  it("avisa del coste al leer BigQuery por API u ODBC", () => {
    expect(lecturaConCoste({ tipo: "Odbc", parametros: { dialecto: "bigquery" } })).toBe(true);
    expect(lecturaConCoste({ tipo: "Odbc", parametros: { dialecto: "sqlserver" } })).toBe(false);
    expect(lecturaConCoste({ tipo: "BigQuery", parametros: {} })).toBe(true);
  });
  it("el buscador de orígenes filtra por texto y por categoría, sin distinguir mayúsculas ni acentos", () => {
    expect(filtrarOrigenes("", "Todo").length).toBe(8);
    // BigQuery también sale con «odbc»: se conecta por ODBC.
    expect(filtrarOrigenes("odbc", "Todo").map(o => o.clave)).toEqual(["bigquery", "odbc"]);
    expect(filtrarOrigenes("odbc", "Otro").map(o => o.clave)).toEqual(["odbc"]);
    expect(filtrarOrigenes("EXCEL", "Todo").map(o => o.clave)).toEqual(["excel"]);
    expect(filtrarOrigenes("", "Archivo").map(o => o.clave)).toEqual(["excel", "csv"]);
    expect(filtrarOrigenes("sql", "Base de datos").map(o => o.clave)).toEqual(["sqlserver", "mysql", "postgresql"]);
    expect(filtrarOrigenes("excel", "Base de datos")).toEqual([]);
    expect(filtrarOrigenes("zzz", "Todo")).toEqual([]);
    expect(partirCoincidencia("SQL Server", "ser")).toEqual(["SQL ", "Ser", "ver"]);
    expect(partirCoincidencia("ODBC", "")).toEqual(["ODBC", "", ""]);
  });
  it("SQL Server pide servidor y base arriba, la consulta en avanzadas y las credenciales al final; BigQuery no pide credenciales", () => {
    const sql = plantillaDe("sqlserver");
    expect(sql.tipo).toBe("SqlServer");
    expect(sql.avanzados).toContain("consulta");
    expect(sql.credenciales).toEqual(["autenticacion", "usuario", "contrasena"]);
    expect(plantillaDe("bigquery").credenciales).toEqual([]);
    expect(plantillaDe("bigquery").avanzados).toContain("consulta");
    expect(plantillaDe("excel")).toMatchObject({ avanzados: [], credenciales: [] });
    expect(ocultoPorAutenticacion("usuario", { autenticacion: "Windows" })).toBe(true);
    expect(ocultoPorAutenticacion("contrasena", { autenticacion: "Windows" })).toBe(true);
    expect(ocultoPorAutenticacion("usuario", { autenticacion: "Básica" })).toBe(false);
    expect(ocultoPorAutenticacion("servidor", { autenticacion: "Windows" })).toBe(false);
  });
  it("propone un nombre de conexión legible, sin el prefijo del archivo subido", () => {
    expect(nombreConexionSugerido("csv", { archivo: "0a1b2c3d-ventas 2026.csv" })).toBe("CSV · ventas 2026");
    expect(nombreConexionSugerido("sqlserver", { servidor: "srv", baseDatos: "ventas" })).toBe("SQL Server · srv / ventas");
  });
  it("no repite nombres y respeta el largo máximo", () => {
    expect(nombreUnico("Ventas", ["ventas", "Ventas 2"], 64)).toBe("Ventas 3");
    expect(nombreUnico("a".repeat(70), ["a".repeat(64)], 64)).toBe(`${"a".repeat(62)} 2`);
  });
  it("limpia los caracteres que el motor no admite en un nombre de tabla", () => {
    expect(nombreTablaValido("[dbo].'Ventas\"\\2026")).toBe("dbo . Ventas 2026");
    expect(nombreTablaValido("   ")).toBe("Tabla");
  });
  it("las tablas elegidas no chocan con las del modelo ni entre sí, y pueden venir de varias conexiones", () => {
    const nuevas = tablasNuevas([{ nombre: "Ventas", pasos: [] }], [
      { conexionId: 7, objeto: { esquema: "dbo", nombre: "Ventas", tipo: "tabla" } },
      { conexionId: 7, objeto: { esquema: "rrhh", nombre: "Ventas", tipo: "tabla" } },
      { conexionId: 9, objeto: OBJETO_CONSULTA, nombre: "Llamadas BQ" },
      { conexionId: 10, objeto: OBJETO_CONSULTA, nombre: "  " },
    ]);
    expect(nuevas.map(t => t.nombre)).toEqual(["Ventas 2", "Ventas 3", "Llamadas BQ", "Consulta SQL"]);
    expect(nuevas[1].origen).toEqual({ conexionId: 7, esquema: "rrhh", nombre: "Ventas" });
    expect(nuevas[2].origen).toEqual({ conexionId: 9, esquema: "", nombre: "Consulta SQL" });
  });
  it("una consulta SQL elegida se llama como su conexión; una tabla, como la tabla", () => {
    const base = { esBorrador: false, secretosGuardados: [], entorno: null };
    const cx: Conexion = { ...base, id: 4, nombre: "BigQuery · BQCOL · Llamadas", tipo: "Odbc", parametros: { consulta: "SELECT 1" } };
    expect(seleccionDe(cx, OBJETO_CONSULTA).nombre).toBe("BigQuery · BQCOL · Llamadas");
    expect(seleccionDe(cx, OBJETO_CONSULTA, "Llamadas").nombre).toBe("Llamadas");
    expect(seleccionDe(cx, { esquema: "dbo", nombre: "Agentes", tipo: "tabla" }).clave).not.toBe(seleccionDe({ ...cx, id: 5 }, { esquema: "dbo", nombre: "Agentes", tipo: "tabla" }).clave);
    expect(admiteConsulta(cx)).toBe(true);
    expect(admiteConsulta({ tipo: "Excel" })).toBe(false);
  });
  it("propone relaciones entre columnas que se llaman igual, sin distinguir mayúsculas ni acentos, salvo «id»", () => {
    const rels = relacionesPosibles([
      { nombre: "Llamadas", columnas: ["id", "Fecha", "agente", "Motivo"] },
      { nombre: "Agentes", columnas: ["ID", "Agente", "Supervisor"] },
      { nombre: "Objetivos", columnas: ["motivo", "objetivo"] },
    ]);
    expect(rels).toEqual([
      { a: "Llamadas", columnaA: "agente", b: "Agentes", columnaB: "Agente" },
      { a: "Llamadas", columnaA: "Motivo", b: "Objetivos", columnaB: "motivo" },
    ]);
    expect(relacionesPosibles([{ nombre: "Sola", columnas: ["a"] }])).toEqual([]);
    expect(relacionesPosibles([{ nombre: "A", columnas: ["Año"] }, { nombre: "B", columnas: ["ano"] }]).length).toBe(1);
  });
  it("ofrece las conexiones del equipo que sirven para el origen elegido, y solo esas", () => {
    const base = { esBorrador: false, secretosGuardados: [] };
    const lista: Conexion[] = [
      { ...base, id: 1, nombre: "Accesos", tipo: "SqlServer", parametros: { entorno: "accesos" }, entorno: "accesos" },
      { ...base, id: 2, nombre: "Mía", tipo: "SqlServer", parametros: { servidor: "srv" }, entorno: null },
      { ...base, id: 3, nombre: "BigQuery", tipo: "Odbc", parametros: { entorno: "bigquery", dialecto: "bigquery" }, entorno: "bigquery" },
    ];
    expect(conexionesDelEquipo(lista, plantillaDe("sqlserver")).map(c => c.id)).toEqual([1]);
    expect(conexionesDelEquipo(lista, plantillaDe("bigquery")).map(c => c.id)).toEqual([3]);
    expect(conexionesDelEquipo(lista, plantillaDe("csv"))).toEqual([]);
  });
  it("propone primero la conexión detectada en el equipo y después las guardadas, la más reciente antes", () => {
    const base = { esBorrador: false, secretosGuardados: [] };
    const lista: Conexion[] = [
      { ...base, id: 2, nombre: "Vieja", tipo: "SqlServer", parametros: { servidor: "a" }, entorno: null },
      { ...base, id: 5, nombre: "Nueva", tipo: "SqlServer", parametros: { servidor: "b" }, entorno: null },
      { ...base, id: 1, nombre: "Accesos", tipo: "SqlServer", parametros: { entorno: "accesos" }, entorno: "accesos" },
      { ...base, id: 3, nombre: "Otro ODBC", tipo: "Odbc", parametros: { dsn: "X", dialecto: "estandar" }, entorno: null },
      { ...base, id: 4, nombre: "BQ", tipo: "Odbc", parametros: { dsn: "BQCOL", dialecto: "bigquery" }, entorno: null },
    ];
    expect(conexionesSugeridas(lista, plantillaDe("sqlserver")).map(c => c.id)).toEqual([1, 5, 2]);
    expect(conexionesSugeridas(lista, plantillaDe("bigquery")).map(c => c.id)).toEqual([4]);
    expect(conexionesSugeridas(lista, plantillaDe("excel"))).toEqual([]);
  });
  it("autocompleta con la última conexión propia del tipo, sin copiar contraseñas, archivos ni orígenes del equipo", () => {
    const sql: TipoConector = {
      tipo: "SqlServer", nombre: "SQL Server", campos: [
        { clave: "servidor", etiqueta: "Servidor", tipo: "texto", secreto: false, obligatorio: true },
        { clave: "baseDatos", etiqueta: "Base", tipo: "texto", secreto: false, obligatorio: true },
        { clave: "usuario", etiqueta: "Usuario", tipo: "texto", secreto: false, obligatorio: false },
        { clave: "contrasena", etiqueta: "Contraseña", tipo: "password", secreto: true, obligatorio: false },
        { clave: "cifrar", etiqueta: "Cifrar", tipo: "seleccion", secreto: false, obligatorio: false, porDefecto: "si" },
      ],
    };
    const base = { esBorrador: false, secretosGuardados: ["contrasena"] };
    const equipo: Conexion = { ...base, id: 9, nombre: "Accesos", tipo: "SqlServer", parametros: { entorno: "accesos" }, entorno: "accesos" };
    const propia: Conexion = { ...base, id: 3, nombre: "Mía", tipo: "SqlServer", parametros: { servidor: "srv", baseDatos: "ventas", usuario: "lector", contrasena: "no" }, entorno: null };
    const p = plantillaDe("sqlserver");
    expect(valoresAutocompletados(sql, p, [equipo])).toEqual({ servidor: "", baseDatos: "", usuario: "", cifrar: "si" });
    expect(valoresAutocompletados(sql, p, [equipo, propia])).toEqual({ servidor: "srv", baseDatos: "ventas", usuario: "lector", cifrar: "si" });
    const csv: TipoConector = { tipo: "Csv", nombre: "CSV", campos: [{ clave: "archivo", etiqueta: "Archivo", tipo: "archivo", secreto: false, obligatorio: true }] };
    const archivo: Conexion = { ...base, id: 4, nombre: "c", tipo: "Csv", parametros: { archivo: "0a1b2c3d-x.csv" }, entorno: null };
    expect(valoresAutocompletados(csv, plantillaDe("csv"), [archivo])).toEqual({ archivo: "" });
    // La instrucción SQL es de cada conexión: no se copia a la siguiente.
    const conConsulta: Conexion = { ...base, id: 5, nombre: "q", tipo: "SqlServer", parametros: { servidor: "srv", consulta: "SELECT 1" }, entorno: null };
    expect(valoresAutocompletados(sql, p, [conConsulta])).toEqual({ servidor: "srv", baseDatos: "", usuario: "", cifrar: "si" });
    // BigQuery: el dialecto es fijo y no se pisa con el de la conexión copiada.
    const odbc: TipoConector = {
      tipo: "Odbc", nombre: "ODBC", campos: [
        { clave: "dsn", etiqueta: "DSN", tipo: "texto", secreto: false, obligatorio: false },
        { clave: "dialecto", etiqueta: "Dialecto", tipo: "seleccion", secreto: false, obligatorio: false, porDefecto: "estandar" },
      ],
    };
    const bq: Conexion = { ...base, id: 6, nombre: "BQ", tipo: "Odbc", parametros: { dsn: "BQOTRO", dialecto: "bigquery" }, entorno: null };
    expect(valoresAutocompletados(odbc, plantillaDe("bigquery"), [bq])).toEqual({ dsn: "BQOTRO", dialecto: "bigquery" });
  });
  it("reutiliza una conexión idéntica solo cuando no hay contraseñas de por medio", () => {
    const guardada: Conexion = { id: 1, nombre: "a", tipo: "Csv", esBorrador: false, parametros: { archivo: "x.csv" }, secretosGuardados: [] };
    expect(conexionIgual([guardada], "Csv", { archivo: "x.csv", extra: "" }, {})?.id).toBe(1);
    expect(conexionIgual([guardada], "Csv", { archivo: "y.csv" }, {})).toBeUndefined();
    expect(conexionIgual([guardada], "Csv", { archivo: "x.csv" }, { contrasena: "z" })).toBeUndefined();
    expect(conexionIgual([{ ...guardada, secretosGuardados: ["contrasena"] }], "Csv", { archivo: "x.csv" }, {})).toBeUndefined();
  });
});

describe("pozos de campos", () => {
  it("pulsar un campo lo pone en las filas y una medida en los valores; pulsar otra vez los quita", () => {
    let v = alternarElemento(visual({}), campo("L[motivo]"));
    v = alternarElemento(v, medida("Total"));
    expect(v.categorias).toEqual(["L[motivo]"]);
    expect(v.valores).toEqual(["Total"]);
    expect(usa(v, medida("Total"))).toBe(true);
    expect(alternarElemento(v, medida("Total")).valores).toEqual([]);
  });
  it("la dispersión llena X, Y y tamaño en orden", () => {
    let v = visual({ tipo: "dispersion" });
    for (const m of ["A", "B", "C"]) v = alternarElemento(v, medida(m));
    expect(v.valores).toEqual(["A", "B", "C"]);
  });
  it("en un pozo de un solo valor, lo nuevo sustituye", () => {
    const v = alternarElemento(alternarElemento(visual({ tipo: "tarjeta" }), medida("A")), medida("B"));
    expect(v.valores).toEqual(["B"]);
  });
  it("el pozo de periodo solo admite fechas y el de valores solo medidas", () => {
    const periodo = pozosDe("tarjeta").find(p => p.clave === "campoPeriodo")!;
    expect(admite(periodo, campo("L[fecha]", "DATE"))).toBe(true);
    expect(admite(periodo, campo("L[skill]"))).toBe(false);
    expect(admite(pozosDe("tabla")[1], campo("L[skill]"))).toBe(false);
  });
  it("una fecha convierte el filtro en rango y otro campo lo devuelve a desplegable", () => {
    const elementos = [campo("L[fecha]", "DATE"), campo("L[skill]")];
    const vacio = visualNuevo("segmentacion");
    const conFecha = ajustarSegmento(vacio, { ...vacio, categorias: ["L[fecha]"] }, elementos);
    expect(conFecha.opciones.estiloSegmento).toBe("rango");
    expect(ajustarSegmento(conFecha, { ...conFecha, categorias: ["L[skill]"] }, elementos).opciones.estiloSegmento).toBe("desplegable");
  });
});

describe("selector de campo", () => {
  const v = visual({ categorias: ["L[motivo_1]"], valores: ["Total"], titulo: "Por {campo}" }, { selectorCampos: ["L[motivo_1]", "L[motivo_2]"] });

  it("cambia el primer campo de las filas y la consulta", () => {
    const efectivo = visualEfectivo(v, 1);
    expect(efectivo.categorias).toEqual(["L[motivo_2]"]);
    expect(consultaDe(efectivo, [], [])!.dimensiones).toEqual(["L[motivo_2]"]);
    expect(tituloDe(efectivo)).toBe("Por motivo 2");
  });
  it("con una posición fuera de rango usa el último; con un solo campo no hay selector", () => {
    expect(visualEfectivo(v, 9).categorias).toEqual(["L[motivo_2]"]);
    const solo = visual({ categorias: ["L[a]"] }, { selectorCampos: ["L[b]"] });
    expect(visualEfectivo(solo, 0)).toBe(solo);
  });
  it("no deja el mismo campo dos veces en las filas", () => {
    const doble = visual({ categorias: ["L[motivo_1]", "L[motivo_2]"] }, { selectorCampos: ["L[motivo_1]", "L[motivo_2]"] });
    expect(visualEfectivo(doble, 1).categorias).toEqual(["L[motivo_2]"]);
  });
  it("las siglas y los nombres se muestran legibles", () => {
    expect(campoCorto("Mi tabla[motivo_2]")).toBe("motivo_2");
    expect(rotulo("L[motivo_2]")).toBe("Motivo 2");
    expect(tituloDe(visual({ categorias: ["L[TV_comercial]"] }, { selectorCampos: ["L[TV_comercial]", "L[x]"] }))).toBe("Por TV comercial");
  });
});

describe("filtros de la página", () => {
  const rango = visual({ id: "r", tipo: "segmentacion", categorias: ["L[fecha]"] }, { estiloSegmento: "rango" });

  it("«hasta» incluye el día entero: se filtra por antes del día siguiente", () => {
    expect(filtrosDeSegmento(rango, ["2026-11-01", "2026-11-30"])).toEqual([
      { campo: "L[fecha]", operador: ">=", valores: ["2026-11-01"] },
      { campo: "L[fecha]", operador: "<", valores: ["2026-12-01"] },
    ]);
    expect(diaSiguiente("2026-12-31")).toBe("2027-01-01");
    expect(diaSiguiente("2028-02-28")).toBe("2028-02-29");
  });
  it("admite solo un extremo e ignora fechas incompletas", () => {
    expect(filtrosDeSegmento(rango, ["", "2026-11-05"])).toEqual([{ campo: "L[fecha]", operador: "<", valores: ["2026-11-06"] }]);
    expect(filtrosDeSegmento(rango, ["202", ""])).toEqual([]);
    expect(filtrosDeSegmento(rango, [])).toEqual([]);
  });
  it("el rango no consulta valores y sus filtros llegan a los demás visuales", () => {
    expect(consultaDe(rango, [], [])).toBeNull();
    const estado = { ...vistaVacia(), visuales: [rango, visual({ id: "t" })], segmentos: { r: ["2026-11-01", ""] } };
    expect(filtrosPara("t", estado)).toEqual([{ campo: "L[fecha]", operador: ">=", valores: ["2026-11-01"] }]);
    expect(filtrosPara("r", estado)).toEqual([]);
  });
  it("olvidar un visual quita su selección y sus marcas, y no queda nada filtrado", () => {
    const v = { ...vistaVacia(), segmentos: { r: ["2026-11-01", ""] }, seleccion: { visualId: "r", puntos: [] }, ocultos: ["r", "t"] };
    expect(hayFiltros(v)).toBe(true);
    const limpio = olvidar(v, "r");
    expect(hayFiltros(limpio)).toBe(false);
    expect(limpio.ocultos).toEqual(["t"]);
  });
  it("cambiar el estilo del filtro o el selector cuenta como cambio de campos", () => {
    expect(cambianCampos(rango, { ...rango, opciones: { ...rango.opciones, estiloSegmento: "lista" } })).toBe(true);
    expect(cambianCampos(rango, { ...rango, titulo: "Otro" })).toBe(false);
  });
  it("mover solo intercambia con visuales de la misma zona", () => {
    const l = [visual({ id: "a", tipo: "segmentacion" }), visual({ id: "k", tipo: "tarjeta" }), visual({ id: "b", tipo: "segmentacion" })];
    expect(moverEnZona(l, "b", -1).map(x => x.id)).toEqual(["b", "k", "a"]);
    expect(moverEnZona(l, "k", 1)).toBe(l);
  });
});

describe("mapa de calor y tarjetas", () => {
  it("el mejor valor es el tono 5 y el peor el 0, según qué es bueno", () => {
    expect(tonoCalor(90, 60, 90, "mayor")).toBe(5);
    expect(tonoCalor(60, 60, 90, "mayor")).toBe(0);
    expect(tonoCalor(90, 60, 90, "menor")).toBe(0);
    expect(tonoCalor(60, 60, 90, "menor")).toBe(5);
  });
  it("si toda la columna es igual no se colorea", () => {
    expect(tonoCalor(5, 5, 5, "mayor")).toBeNull();
  });
  it("el pie «X de Y» usa cifras en es-ES y n/d cuando falta", () => {
    expect(textoParte(5188, 30062, "llamadas")).toBe("5.188 de 30.062 llamadas");
    expect(textoParte(null, 10, "")).toBe("n/d de 10");
  });
  it("la tarjeta pide al motor la parte del pie", () => {
    const k = visual({ tipo: "tarjeta", valores: ["P"] }, { medidaParte: "X", medidaMuestra: "Y" });
    expect(consultaDe(k, [], [])!.medidas.map(m => m.medida)).toEqual(["P", "Y", "X"]);
  });
});

describe("informe guardado", () => {
  it("siempre hay al menos una página", () => {
    expect(leerInforme({ paginas: [] }).paginas).toHaveLength(1);
    expect(leerInforme(null).paginas[0].nombre).toBe("Página 1");
  });
  it("completa las opciones que faltan, ignora las de tipo equivocado y descarta visuales desconocidos", () => {
    const i = leerInforme({ paginas: [{ id: "p", nombre: "A", visuales: [
      { id: "v", tipo: "tabla", categorias: ["L[a]"], opciones: { calorColumnas: true, limite: "mucho", selectorCampos: "no", sentidos: [] } },
      { id: "x", tipo: "mapa" },
    ] }] });
    const [v, ...resto] = i.paginas[0].visuales;
    expect(resto).toHaveLength(0);
    expect(v.opciones.calorColumnas).toBe(true);
    expect(v.opciones.limite).toBe(200);
    expect(v.opciones.selectorCampos).toEqual([]);
    expect(v.opciones.sentidos).toEqual({});
    expect(v.valores).toEqual([]);
  });
  it("duplicar una página copia sus visuales con identificadores nuevos", () => {
    const original = leerInforme({ paginas: [{ id: "p", nombre: "Ranking", visuales: [{ id: "v", tipo: "texto" }] }] }).paginas[0];
    const copia = duplicarPagina(original, [original]);
    expect(copia.nombre).toBe("Ranking (copia)");
    expect(copia.id).not.toBe(original.id);
    expect(copia.visuales[0].id).not.toBe("v");
    expect(siguienteNombre([original, { ...copia, nombre: "Página 3" }])).toBe("Página 4");
  });
});
