// Lógica de «Obtener datos» sin interfaz: qué orígenes se ofrecen, qué conector usa cada uno y cómo se nombran las cosas.
import type { Conexion, ObjetoDatos, TablaModelo, TipoConector } from "../api";

export type ClaveOrigen = "sqlserver" | "bigquery" | "excel" | "csv" | "mysql" | "postgresql" | "mongodb" | "odbc";

export type CategoriaOrigen = "Archivo" | "Base de datos" | "Otro";
export type Origen = { clave: ClaveOrigen; nombre: string; descripcion: string; principal: boolean; categoria: CategoriaOrigen };

/** Las pestañas del buscador de orígenes («Todo» las junta). */
export const CATEGORIAS: CategoriaOrigen[] = ["Archivo", "Base de datos", "Otro"];

export const ORIGENES: Origen[] = [
  { clave: "sqlserver", nombre: "SQL Server", descripcion: "Tablas y vistas de un servidor o de LocalDB", principal: true, categoria: "Base de datos" },
  { clave: "bigquery", nombre: "BigQuery", descripcion: "Por el DSN ODBC de este equipo (BQCOL)", principal: true, categoria: "Base de datos" },
  { clave: "excel", nombre: "Excel", descripcion: "Hojas de un libro .xlsx o .xls", principal: true, categoria: "Archivo" },
  { clave: "csv", nombre: "CSV", descripcion: "Un archivo de texto separado por comas o punto y coma", principal: true, categoria: "Archivo" },
  { clave: "mysql", nombre: "MySQL / MariaDB", descripcion: "Tablas y vistas", principal: false, categoria: "Base de datos" },
  { clave: "postgresql", nombre: "PostgreSQL", descripcion: "Tablas y vistas", principal: false, categoria: "Base de datos" },
  { clave: "mongodb", nombre: "MongoDB", descripcion: "Colecciones", principal: false, categoria: "Base de datos" },
  { clave: "odbc", nombre: "ODBC", descripcion: "Cualquier origen con controlador ODBC", principal: false, categoria: "Otro" },
];

const sinAcentos = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Los orígenes que salen al escribir en el buscador y/o elegir una categoría (sin distinguir mayúsculas ni acentos). */
export function filtrarOrigenes(texto: string, categoria: CategoriaOrigen | "Todo"): Origen[] {
  const q = sinAcentos(texto.trim());
  return ORIGENES.filter(o => (categoria === "Todo" || o.categoria === categoria)
    && (q === "" || sinAcentos(`${o.nombre} ${o.descripcion} ${o.categoria}`).includes(q)));
}

/** Parte de un nombre antes, dentro y después del texto buscado, para resaltarlo. */
export function partirCoincidencia(nombre: string, texto: string): [string, string, string] {
  const q = sinAcentos(texto.trim());
  // Se busca sobre el texto sin acentos: normalizar un carácter suelto no cambia su longitud en estos nombres.
  const i = q === "" ? -1 : sinAcentos(nombre).indexOf(q);
  return i < 0 ? [nombre, "", ""] : [nombre.slice(0, i), nombre.slice(i, i + q.length), nombre.slice(i + q.length)];
}

/** Con autenticación de Windows no hay usuario ni contraseña que pedir. */
export const ocultoPorAutenticacion = (clave: string, valores: Record<string, string>) =>
  valores.autenticacion === "Windows" && (clave === "usuario" || clave === "contrasena");

// BigQuery, por ahora, solo por ODBC (ver plantillaDe).
const TIPOS: Record<ClaveOrigen, string> = {
  sqlserver: "SqlServer", bigquery: "Odbc", excel: "Excel", csv: "Csv",
  mysql: "MySql", postgresql: "PostgreSql", mongodb: "MongoDb", odbc: "Odbc",
};

export type Plantilla = {
  /** Conector del servidor que se usa. */
  tipo: string;
  /** Valores que se rellenan solos. */
  iniciales: Record<string, string>;
  /** Parámetros que no se preguntan: van siempre con este valor. */
  fijos: Record<string, string>;
  /** Campos que se muestran plegados en «Opciones avanzadas». */
  avanzados: string[];
  /** Campos de la sección «Credenciales de conexión», debajo de lo demás. */
  credenciales: string[];
};

/** BigQuery se lee por ahora solo por un DSN ODBC del equipo (por ejemplo BQCOL). */
export function plantillaDe(origen: ClaveOrigen): Plantilla {
  switch (origen) {
    case "bigquery":
      // El DSN ya lleva la sesión de Google: no se piden usuario ni contraseña.
      return { tipo: "Odbc", iniciales: { dsn: "BQCOL" }, fijos: { dialecto: "bigquery" }, avanzados: ["cadena", "consulta"], credenciales: [] };
    case "sqlserver":
      return { tipo: "SqlServer", iniciales: {}, fijos: {}, avanzados: ["tiempoEspera", "consulta", "cifrar", "confiarCertificado"],
        credenciales: ["autenticacion", "usuario", "contrasena"] };
    case "odbc":
      return { tipo: "Odbc", iniciales: {}, fijos: {}, avanzados: ["cadena", "dialecto", "consulta"], credenciales: ["usuario", "contrasena"] };
    default:
      return { tipo: TIPOS[origen], iniciales: {}, fijos: {}, avanzados: [], credenciales: [] };
  }
}

/** Valores iniciales del formulario: los de la plantilla mandan sobre los del conector. Los secretos nunca se rellenan. */
export function valoresIniciales(conector: TipoConector, plantilla: Plantilla): Record<string, string> {
  const v: Record<string, string> = {};
  for (const f of conector.campos) if (!f.secreto) v[f.clave] = plantilla.iniciales[f.clave] ?? f.porDefecto ?? "";
  return { ...v, ...plantilla.fijos };
}

/** BigQuery puede facturar el escaneo tanto por API como por ODBC. */
export const lecturaConCoste = (c: Pick<Conexion, "tipo" | "parametros">) =>
  c.tipo === "BigQuery" || (c.tipo === "Odbc" && c.parametros.dialecto === "bigquery");

/** Nombre visible de un archivo subido: se guarda como «8hex-nombre.ext». */
export const nombreDeArchivo = (a: string) => a.replace(/^[0-9a-f]{8}-/, "").replace(/\.[^.]+$/, "");

export function nombreConexionSugerido(origen: ClaveOrigen, valores: Record<string, string>): string {
  const base = ORIGENES.find(o => o.clave === origen)!.nombre;
  const detalle = valores.archivo ? nombreDeArchivo(valores.archivo)
    : valores.proyecto || valores.dsn || [valores.servidor, valores.baseDatos].filter(Boolean).join(" / ");
  return (detalle ? `${base} · ${detalle}` : base).slice(0, 80);
}

/** Añade « 2», « 3»… hasta que el nombre no exista (sin distinguir mayúsculas), respetando el largo máximo. */
export function nombreUnico(base: string, existentes: string[], maximo: number): string {
  const usados = new Set(existentes.map(x => x.toLowerCase()));
  let nombre = base.slice(0, maximo).trim();
  for (let n = 2; usados.has(nombre.toLowerCase()); n++) {
    const cola = ` ${n}`;
    nombre = base.slice(0, maximo - cola.length).trim() + cola;
  }
  return nombre;
}

/** El motor no admite corchetes, comillas ni barra invertida en los nombres de tabla (máx. 64 caracteres). */
export function nombreTablaValido(n: string): string {
  // eslint-disable-next-line no-control-regex
  const limpio = n.replace(/[[\]'"\\\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return limpio.slice(0, 64) || "Tabla";
}

export const claveObjeto = (o: ObjetoDatos) => JSON.stringify([o.esquema, o.nombre]);

/** Lo que se va a cargar: un objeto de una conexión y el nombre que tendrá como tabla en el modelo. Puede venir de varias conexiones. */
export type Seleccion = { clave: string; conexion: Conexion; objeto: ObjetoDatos; nombre: string };
/** Lo que reciben quienes cargan: la conexión de cada objeto y su nombre de tabla. */
export type ElementoCarga = { conexionId: number; objeto: ObjetoDatos; nombre?: string };

/** El único objeto de una conexión con instrucción SQL propia (así lo lista el servidor). */
export const OBJETO_CONSULTA: ObjetoDatos = { esquema: "", nombre: "Consulta SQL", tipo: "consulta" };

/** Tipos de conexión que admiten instrucción SQL propia. */
export const admiteConsulta = (c: Pick<Conexion, "tipo">) => c.tipo === "SqlServer" || c.tipo === "Odbc";

export const claveSeleccion = (conexionId: number, o: ObjetoDatos) => `${conexionId}|${claveObjeto(o)}`;

/** Una consulta SQL se llama como su conexión (su único objeto es «Consulta SQL»); lo demás, como el objeto. */
export function seleccionDe(conexion: Conexion, objeto: ObjetoDatos, nombre?: string): Seleccion {
  const base = nombre ?? (objeto.tipo === "consulta" ? conexion.nombre : objeto.nombre);
  return { clave: claveSeleccion(conexion.id, objeto), conexion, objeto, nombre: nombreTablaValido(base) };
}

/** Tablas del modelo que se crean a partir de lo elegido en el navegador (de una o de varias conexiones). */
export function tablasNuevas(existentes: TablaModelo[], elementos: ElementoCarga[]): TablaModelo[] {
  const nombres = existentes.map(t => t.nombre);
  return elementos.map(({ conexionId, objeto: o, nombre: propio }) => {
    const nombre = nombreUnico(nombreTablaValido(propio?.trim() || o.nombre), nombres, 64);
    nombres.push(nombre);
    return { nombre, origen: { conexionId, esquema: o.esquema, nombre: o.nombre }, pasos: [] };
  });
}

export type RelacionPosible = { a: string; columnaA: string; b: string; columnaB: string };

/** Columnas demasiado genéricas para proponer una relación solo por el nombre. */
const GENERICAS = new Set(["id"]);

/**
 * Relaciones posibles entre las tablas elegidas: columnas que se llaman igual (sin distinguir mayúsculas ni acentos).
 * Es solo una pista visual antes de cargar: qué lado es el «uno» se comprueba después, en «Relaciones», con los datos.
 */
export function relacionesPosibles(tablas: { nombre: string; columnas: string[] }[]): RelacionPosible[] {
  const norm = (c: string) => sinAcentos(c.trim());
  const res: RelacionPosible[] = [];
  for (let i = 0; i < tablas.length; i++)
    for (let j = i + 1; j < tablas.length; j++) {
      const deB = new Map(tablas[j].columnas.map(c => [norm(c), c]));
      for (const c of tablas[i].columnas) {
        const n = norm(c);
        const enB = deB.get(n);
        if (enB !== undefined && !GENERICAS.has(n)) res.push({ a: tablas[i].nombre, columnaA: c, b: tablas[j].nombre, columnaB: enB });
      }
    }
  return res;
}

/** Las conexiones que salen de las variables del equipo y sirven para lo que se está rellenando. */
export function conexionesDelEquipo(lista: Conexion[], plantilla: Plantilla): Conexion[] {
  const dialecto = plantilla.fijos.dialecto;
  return lista.filter(c => !!c.entorno && c.tipo === plantilla.tipo && (!dialecto || c.parametros.dialecto === dialecto));
}

/**
 * Conexiones ya guardadas que sirven para el origen elegido: primero las del equipo (variables de entorno),
 * después las demás, la más reciente primero. La primera es la que se propone al abrir el paso «Conectar».
 */
export function conexionesSugeridas(lista: Conexion[], plantilla: Plantilla): Conexion[] {
  const dialecto = plantilla.fijos.dialecto;
  return lista
    .filter(c => c.tipo === plantilla.tipo && (!dialecto || c.parametros.dialecto === dialecto))
    .sort((a, b) => Number(!!b.entorno) - Number(!!a.entorno) || b.id - a.id);
}

/** Campos que nunca se copian de otra conexión: el archivo es de cada conexión y «entorno» marca los orígenes del equipo. */
const NO_COPIAR = new Set(["archivo", "entorno", "consulta"]);

/**
 * Valores del formulario para una conexión nueva. Si ya hay una conexión propia de ese tipo, se copian sus datos
 * (servidor, base de datos, usuario, DSN, puerto…) para no escribirlos otra vez. Las contraseñas nunca se copian, y de los
 * orígenes del equipo no hay nada que copiar: sus valores no salen del servidor.
 */
export function valoresAutocompletados(conector: TipoConector, plantilla: Plantilla, sugeridas: Conexion[]): Record<string, string> {
  const v = valoresIniciales(conector, plantilla);
  const previa = sugeridas.find(c => !c.entorno);
  if (!previa) return v;
  for (const f of conector.campos) {
    const x = previa.parametros[f.clave];
    if (!f.secreto && !NO_COPIAR.has(f.clave) && !(f.clave in plantilla.fijos) && x) v[f.clave] = x;
  }
  return v;
}

/** Una conexión ya guardada idéntica (sin contraseñas de por medio) se reutiliza en vez de crear otra igual. */
export function conexionIgual(lista: Conexion[], tipo: string, parametros: Record<string, string>, secretos: Record<string, string>): Conexion | undefined {
  if (Object.values(secretos).some(Boolean)) return undefined;
  const limpio = (p: Record<string, string>) => JSON.stringify(Object.entries(p).filter(([, v]) => v !== "").sort(([a], [b]) => a.localeCompare(b)));
  return lista.find(c => c.tipo === tipo && c.secretosGuardados.length === 0 && limpio(c.parametros) === limpio(parametros));
}
