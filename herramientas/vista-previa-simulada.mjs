// VISTA PREVIA CON DATOS SIMULADOS. NO es la aplicación: solo sirve la interfaz ya compilada y responde a la API con una
// imitación muy reducida, calculada con los archivos de ejemplo. Sirve para revisar el aspecto cuando no se puede arrancar
// el servidor real. No guarda nada en disco y no se conecta a ningún origen de datos.
//
//   (datos de ejemplo propios)
//   node herramientas/vista-previa-simulada.mjs        → http://localhost:5181
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(fileURLToPath(import.meta.url), "..", "..");
const web = join(raiz, "src", "SolarisBi.Web", "wwwroot");
const datos = join(raiz, "ejemplos", "datos");
const PUERTO = Number(process.env.PUERTO ?? 5181);
const texto = f => readFileSync(join(datos, f), "utf8").replace(/^﻿/, "");
const ejemplo = JSON.parse(texto("ejemplo.json"));

function leerCsv(f) {
  const [cabecera, ...lineas] = texto(f).split(/\r?\n/).filter(Boolean);
  const cols = cabecera.split(";");
  return lineas.map(l => Object.fromEntries(l.split(";").map((v, i) => [cols[i], v === "" ? null : /^-?\d+$/.test(v) ? Number(v) : v])));
}
const llamadas = leerCsv("llamadas-ejemplo.csv");
const agentes = leerCsv("agentes-ejemplo.csv");
// Los objetivos reales vienen del Excel; aquí basta con un valor parecido por motivo.
const objetivos = [...new Set(llamadas.map(x => x.motivo_1))].map((motivo, i) => ({ motivo, objetivo_adherencia: [0.8, 0.82, 0.78, 0.75][i % 4] }));
const porAgente = new Map(agentes.map(a => [a.agente, a]));
const porMotivo = new Map(objetivos.map(o => [o.motivo, o]));
// Como el paso «combinar» del ejemplo: cada llamada lleva el objetivo de su motivo.
for (const f of llamadas) f.objetivo_adherencia = porMotivo.get(f.motivo_1).objetivo_adherencia;
const TABLAS = { Llamadas: llamadas, Agentes: agentes, Objetivos: objetivos };

const tipoDe = v => (typeof v === "number" ? (Number.isInteger(v) ? "BIGINT" : "DOUBLE") : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? "TIMESTAMP" : "VARCHAR");
const columnasDe = filas => Object.keys(filas[0]).map(nombre => ({ nombre, tipo: tipoDe(filas.find(f => f[nombre] !== null)?.[nombre]) }));

const partes = campo => /^(.*)\[(.*)\]$/.exec(campo).slice(1);
function valorDe(fila, campo) {
  const [tabla, col] = partes(campo);
  if (tabla === "Llamadas") return fila[col] ?? null;
  return (tabla === "Agentes" ? porAgente.get(fila.agente) : porMotivo.get(fila.motivo_1))?.[col] ?? null;
}
const menor = (a, b) => (typeof a === "number" ? a - Number(b) : String(a).localeCompare(b));
const CUMPLE = {
  en: (x, v) => v.includes(String(x)), "=": (x, v) => String(x) === v[0], "<>": (x, v) => String(x) !== v[0],
  vacio: x => x === null, noVacio: x => x !== null,
  ">": (x, v) => x !== null && menor(x, v[0]) > 0, ">=": (x, v) => x !== null && menor(x, v[0]) >= 0,
  "<": (x, v) => x !== null && menor(x, v[0]) < 0, "<=": (x, v) => x !== null && menor(x, v[0]) <= 0,
  entre: (x, v) => x !== null && menor(x, v[0]) >= 0 && menor(x, v[1]) <= 0,
  contiene: (x, v) => String(x ?? "").toLowerCase().includes(v[0].toLowerCase()), empiezaCon: (x, v) => String(x ?? "").toLowerCase().startsWith(v[0].toLowerCase()),
};
/** Las medidas del modelo de ejemplo: la vista simulada las puede cambiar mientras está en marcha. */
let medidasActuales = ejemplo.medidas;
const medidaDe = nombre => {
  const m = medidasActuales.find(x => x.nombre === nombre);
  if (!m) throw new Error(`La medida [${nombre}] no existe.`);
  return m;
};
/** Separa los argumentos de una función por las comas de primer nivel. */
function argumentos(texto) {
  const salida = [""];
  let nivel = 0;
  for (const c of texto) {
    if (c === "(") nivel++;
    if (c === ")") nivel--;
    if (c === "," && nivel === 0) salida.push(""); else salida[salida.length - 1] += c;
  }
  return salida.map(x => x.trim());
}
const llamada = expresion => /^(\w+)\((.*)\)$/s.exec(expresion.trim());
/** Imitación mínima del motor: números, [Medida], agregaciones, COUNTROWS y DIVIDE. */
function evaluar(expresion, filas, nivel = 0) {
  const e = expresion.trim();
  if (nivel > 10) throw new Error("Las medidas se refieren entre sí.");
  if (/^-?\d+(\.\d+)?$/.test(e)) return Number(e);
  const ref = /^\[([^\]]+)\]$/.exec(e);
  if (ref) return evaluar(medidaDe(ref[1]).expresion, filas, nivel + 1);
  const f = llamada(e);
  if (!f) throw new Error("La vista previa simulada solo entiende fórmulas sencillas. La aplicación real admite más.");
  const [, funcion, dentro] = f;
  if (funcion === "DIVIDE") {
    const [a, b] = argumentos(dentro).map(x => evaluar(x, filas, nivel + 1));
    return a === null || !b ? null : a / b;
  }
  if (funcion === "COUNTROWS") return filas.length;
  if (!["SUM", "AVERAGE", "MIN", "MAX", "COUNT", "DISTINCTCOUNT"].includes(funcion) || !/\[/.test(dentro))
    throw new Error(`La vista previa simulada no calcula «${funcion}».`);
  const [tabla, col] = partes(dentro);
  const todos = (tabla === "Llamadas" ? filas : TABLAS[tabla]).map(x => x[col]).filter(x => x !== null && x !== undefined);
  if (funcion === "COUNT") return todos.length;
  if (funcion === "DISTINCTCOUNT") return new Set(todos).size;
  const n = todos.filter(x => typeof x === "number");
  if (!n.length) return null;
  const suma = n.reduce((a, b) => a + b, 0);
  return funcion === "SUM" ? suma : funcion === "MIN" ? Math.min(...n) : funcion === "MAX" ? Math.max(...n) : suma / n.length;
}
const calcular = (m, filas) => evaluar(m.expresion ?? medidaDe(m.medida).expresion, filas);

const OPERACIONES = { SUM: "Suma", AVERAGE: "Promedio", MIN: "Mínimo", MAX: "Máximo", COUNT: "Recuento de valores", DISTINCTCOUNT: "Recuento de distintos", COUNTROWS: "Recuento de filas" };
function analizar(expresion, nombre) {
  evaluar(expresion, llamadas);
  const columnas = [], citadas = [];
  const recorrer = (e, directa) => {
    for (const [, ref] of e.matchAll(/(?<![\p{L}\p{N}_'])\[([^\]]+)\]/gu)) {
      if (directa && !citadas.includes(ref)) citadas.push(ref);
      recorrer(medidaDe(ref).expresion, false);
    }
    for (const [campo] of e.matchAll(/[\p{L}_][\p{L}\p{N}_]*\[[^\]]+\]/gu)) if (!columnas.includes(campo)) columnas.push(campo);
    const filas = /COUNTROWS\((\w+)\)/.exec(e);
    if (filas) columnas.push(`${filas[1]} (filas)`);
  };
  recorrer(expresion, true);
  const parte = (rotulo, texto, calculable) => ({ rotulo, texto, calculable, definicion: /^\[/.test(texto) ? medidaDe(texto.slice(1, -1)).expresion : null });
  const f = llamada(expresion);
  if (f?.[1] === "DIVIDE") {
    const [a, b] = argumentos(f[2]);
    const operacion = medidasActuales.find(x => x.nombre === nombre)?.formato === "porcentaje" ? "Porcentaje (división)" : "División";
    return { operacion, estructura: `${a} / ${b}`, partes: [parte("Numerador", a, true), parte("Denominador", b, true)], columnas, medidas: citadas };
  }
  const rotulo = f?.[1] === "COUNTROWS" ? "Tabla" : "Columna";
  return { operacion: f ? OPERACIONES[f[1]] : "Usa otra medida", estructura: expresion, partes: [parte(f ? rotulo : "Medida", f ? f[2] : expresion, !f)], columnas, medidas: citadas };
}
const comparar = (a, b) => (a === null ? 1 : b === null ? -1 : typeof a === "number" ? a - b : String(a).localeCompare(String(b), "es", { numeric: true }));

function consultar(q) {
  const filtradas = llamadas.filter(f => (q.filtros ?? []).every(x => CUMPLE[x.operador](valorDe(f, x.campo), x.valores)));
  const dims = q.dimensiones ?? [];
  const pedidas = (q.medidas ?? []).filter(m => m.medida || m.expresion);
  const meds = pedidas.map(m => m.alias ?? m.medida ?? m.expresion);
  const grupos = new Map();
  for (const f of filtradas) {
    const clave = dims.map(d => valorDe(f, d));
    const k = JSON.stringify(clave);
    if (!grupos.has(k)) grupos.set(k, { clave, filas: [] });
    grupos.get(k).filas.push(f);
  }
  if (!dims.length && !grupos.size) grupos.set("[]", { clave: [], filas: [] });
  let filas = [...grupos.values()].map(g => [...g.clave, ...pedidas.map(m => calcular(m, g.filas))]);
  const orden = q.orden?.[0];
  const col = orden ? dims.length + meds.indexOf(orden.campo) : -1;
  filas.sort((a, b) => (orden ? (orden.descendente ? -1 : 1) * comparar(a[col], b[col]) : comparar(a[0], b[0]) || comparar(a[1], b[1])));
  const limite = q.limite ?? 1000;
  return {
    columnas: [...dims.map(nombre => ({ nombre, tipo: "VARCHAR", rol: "dimension" })), ...meds.map(nombre => ({ nombre, tipo: "DOUBLE", rol: "medida" }))],
    filas: filas.slice(0, limite), truncado: filas.length > limite, milisegundos: 1, deCache: false,
    total: q.totalGeneral ? [...dims.map(() => "Total"), ...pedidas.map(m => calcular(m, filtradas))] : null,
  };
}

// ---------- estado en memoria ----------
const origen = (conexionId, esquema, nombre) => ({ conexionId, esquema, nombre });
const ahora = () => new Date().toISOString();
const modelos = [
  {
    id: 1, nombre: "Ejemplo · VISTA PREVIA SIMULADA", version: 1, intervaloMinutos: 0, actualizado: ahora(),
    definicion: {
      tablas: [
        { nombre: "Llamadas", origen: origen(1, "", "llamadas-ejemplo"), pasos: ejemplo.pasosLlamadas },
        { nombre: "Agentes", origen: origen(3, "dbo", "Agentes"), pasos: [] },
        { nombre: "Objetivos", origen: origen(2, "", "Objetivos"), pasos: [] },
      ],
      relaciones: ejemplo.relaciones.map(r => ({ cardinalidad: "muchos-uno", direccion: "simple", activa: true, ...r })),
      medidas: ejemplo.medidas, jerarquias: [],
    },
  },
  { id: 2, nombre: "Modelo vacío", version: 1, intervaloMinutos: 0, actualizado: "2026-01-01T00:00:00Z", definicion: { tablas: [], relaciones: [], medidas: [], jerarquias: [] } },
];
const informes = new Map([[1, { definicion: ejemplo.informe, version: 1 }]]);
const conexiones = [
  { id: 1, nombre: "Ejemplo · CSV de llamadas", tipo: "Csv", esBorrador: false, parametros: { archivo: "llamadas-ejemplo.csv" }, secretosGuardados: [] },
  { id: 2, nombre: "Ejemplo · Excel de objetivos", tipo: "Excel", esBorrador: false, parametros: { archivo: "objetivos-ejemplo.xlsx" }, secretosGuardados: [] },
  { id: 3, nombre: "Ejemplo · SQL Server LocalDB", tipo: "SqlServer", esBorrador: false, parametros: { servidor: "(localdb)\\MSSQLLocalDB" }, secretosGuardados: [] },
];
// Orígenes del equipo: de cada variable solo se mira si existe. Nunca se lee su valor ni se conecta.
const sqlDe = prefijo => ["Servidor", "Base", "Usuario", "Contrasena"].map(x => `${prefijo}__${x}`);
const ORIGENES = [
  { clave: "accesos", nombre: "SOLARIS · Accesos", tipo: "SqlServer", variables: sqlDe("SOLARIS_Gaia__Accesos") },
  { clave: "planificacion", nombre: "SOLARIS · Planificación", tipo: "SqlServer", variables: sqlDe("SOLARIS_Planificacion") },
  { clave: "bigquery", nombre: "SOLARIS · BigQuery", tipo: "Odbc", variables: ["SOLARIS_ConnectionStrings__BigQuery"], fijos: { dialecto: "bigquery" } },
].map(o => {
  const variables = o.variables.map(nombre => ({ nombre, definida: Object.hasOwn(process.env, nombre) }));
  return { ...o, variables, listo: variables.every(v => v.definida) };
});
for (const o of ORIGENES.filter(x => x.listo)) {
  conexiones.push({ id: conexiones.length + 1, nombre: o.nombre, tipo: o.tipo, esBorrador: false, parametros: { ...o.fijos, entorno: o.clave }, secretosGuardados: [], entorno: o.clave });
}
const OBJETOS = {
  1: [{ esquema: "", nombre: "llamadas-ejemplo", tipo: "archivo" }], 2: [{ esquema: "", nombre: "Objetivos", tipo: "hoja" }],
  3: [{ esquema: "dbo", nombre: "Agentes", tipo: "tabla" }],
};
const ARCHIVOS_EJEMPLO = {
  "llamadas-ejemplo.csv": { esquema: "", nombre: "llamadas-ejemplo", tipo: "archivo" },
  "objetivos-ejemplo.xlsx": { esquema: "", nombre: "Objetivos", tipo: "hoja" },
};
const filasDeObjeto = o => (o === "llamadas-ejemplo" ? llamadas : o === "Agentes" ? agentes : objetivos);
const campo = (clave, etiqueta, extra = {}) => ({ clave, etiqueta, tipo: "texto", secreto: false, obligatorio: false, ...extra });
const CONECTORES = [
  { tipo: "SqlServer", nombre: "SQL Server", campos: [
    campo("servidor", "Servidor", { obligatorio: true, ayuda: "Por ejemplo: servidor, servidor\\instancia o (localdb)\\MSSQLLocalDB" }), campo("baseDatos", "Base de datos", { obligatorio: true }),
    campo("tiempoEspera", "Tiempo de espera del comando en minutos", { tipo: "numero", ayuda: "Vacío = lo habitual (3 minutos al cargar). Máximo 60." }),
    campo("consulta", "Instrucción SQL (opcional)", { tipo: "area", ayuda: "Solo lectura: una sola instrucción SELECT o WITH, sin comentarios. Si la pones, solo se carga lo que devuelva." }),
    campo("cifrar", "Cifrar la conexión (TLS)", { tipo: "seleccion", porDefecto: "si", opciones: ["si", "no"] }),
    campo("confiarCertificado", "Confiar en el certificado del servidor", { tipo: "seleccion", porDefecto: "no", opciones: ["no", "si"] }),
    campo("autenticacion", "Tipo de autenticación", { tipo: "seleccion", porDefecto: "Básica", opciones: ["Básica", "Windows"], ayuda: "Básica: usuario y contraseña de SQL Server. Windows: la cuenta de Windows con la que se ejecuta SOLARIS BI." }),
    campo("usuario", "Nombre de usuario"), campo("contrasena", "Contraseña", { tipo: "password", secreto: true })] },
  { tipo: "Odbc", nombre: "ODBC", campos: [campo("dsn", "Nombre del DSN (de sistema o de usuario)", { ayuda: "Por ejemplo BQCOL." }), campo("usuario", "Usuario (opcional)"), campo("contrasena", "Contraseña (opcional)", { tipo: "password", secreto: true }), campo("cadena", "Cadena de conexión completa (opcional)", { tipo: "password", secreto: true }), campo("dialecto", "Dialecto SQL", { tipo: "seleccion", porDefecto: "estandar", opciones: ["estandar", "bigquery", "sqlserver"] }), campo("consulta", "Instrucción SQL (opcional)", { tipo: "area", ayuda: "Solo lectura: una sola instrucción SELECT o WITH, sin comentarios. Si la pones, solo se carga lo que devuelva." })] },
  { tipo: "Excel", nombre: "Excel", campos: [campo("archivo", "Libro de Excel", { tipo: "archivo", obligatorio: true })] },
  { tipo: "Csv", nombre: "CSV", campos: [campo("archivo", "Archivo CSV", { tipo: "archivo", obligatorio: true })] },
];

// ---------- portal ----------
const portal = ejemplo.areas.map((a, i) => ({ id: i + 1, nombre: a.nombre, lema: a.lema, etiquetas: a.etiquetas, orden: a.orden, logo: null }));
const modulos = new Map([
  [1, { areaId: portal.find(a => a.nombre === ejemplo.areaDelEjemplo).id, ...ejemplo.modulo }],
  [2, { areaId: portal.find(a => a.nombre === ejemplo.areaDelEjemplo).id, tipo: "Informe", icono: "portapapeles", origen: "Sin origen todavía", descripcion: "Un modelo sin datos, para ver cómo se muestra un módulo sin cargar." }],
]);
const verPortal = () => [...portal].sort((a, b) => a.orden - b.orden).map(a => ({
  ...a,
  modulos: [...modulos].filter(([, m]) => m.areaId === a.id).map(([modeloId, m]) => {
    const modelo = modelos.find(x => x.id === modeloId);
    const cargado = modelo.definicion.tablas.length > 0;
    return { modeloId, nombre: modelo.nombre, tipo: m.tipo, descripcion: m.descripcion, icono: m.icono, origen: m.origen, cargado, cargadoEn: cargado ? new Date().toISOString() : null, ultimoEstado: cargado ? "ok" : "nunca" };
  }),
}));

function catalogo(m) {
  return {
    tablas: m.definicion.tablas.map(t => { const f = TABLAS[t.nombre] ?? filasDeObjeto(t.origen.nombre); return { nombre: t.nombre, cargada: true, filas: f.length, truncada: false, columnas: columnasDe(f), avisos: [] }; }),
    medidas: m.definicion.medidas, jerarquias: [], relaciones: m.definicion.relaciones, estadoRelaciones: [], cargado: "simulado", funciones: [], tiposDePaso: [],
  };
}

function api(metodo, ruta, consulta, cuerpo) {
  let r;
  if (ruta === "/auth/estado") return { necesitaConfiguracion: false, sinInicioDeSesion: true };
  if (ruta === "/auth/entrar-local") return { usuario: "vista-previa", nombre: "Vista previa", rol: "Administrador" };
  if (ruta === "/auth/salir") return null;
  if (ruta === "/tableros" || ruta === "/especificaciones") return [];
  if (ruta === "/portal") return verPortal();
  if (ruta === "/areas" && metodo === "POST") {
    if (portal.some(a => a.nombre.toLowerCase() === cuerpo.nombre.toLowerCase())) throw new Error("Ya existe un área con ese nombre.");
    const a = { id: Math.max(0, ...portal.map(x => x.id)) + 1, ...cuerpo, logo: null };
    portal.push(a);
    return { ...a, modulos: [] };
  }
  if ((r = /^\/areas\/(\d+)$/.exec(ruta))) {
    const i = portal.findIndex(a => a.id === Number(r[1]));
    if (i < 0) throw new Error("El área no existe.");
    if (metodo === "DELETE") { for (const [k, m] of modulos) if (m.areaId === portal[i].id) modulos.delete(k); portal.splice(i, 1); }
    else Object.assign(portal[i], cuerpo);
    return null;
  }
  if (/^\/areas\/\d+\/logo$/.test(ruta)) throw new Error("La vista previa simulada no guarda logos.");
  if ((r = /^\/modelos\/(\d+)\/modulo$/.exec(ruta))) {
    if (cuerpo.areaId === null) modulos.delete(Number(r[1])); else modulos.set(Number(r[1]), cuerpo);
    return null;
  }
  if (ruta === "/archivos") return [{ nombre: "llamadas-ejemplo.csv", bytes: 1, subido: ahora() }, { nombre: "objetivos-ejemplo.xlsx", bytes: 1, subido: ahora() }];
  if (ruta === "/conexiones/tipos") return CONECTORES;
  // Solo los archivos de ejemplo «se conectan»; ningún servidor real.
  if (ruta === "/conexiones/probar") {
    return ["Csv", "Excel"].includes(cuerpo.tipo) && ARCHIVOS_EJEMPLO[cuerpo.parametros?.archivo]
      ? { ok: true, mensaje: "Archivo legible.", version: "ejemplo", milisegundos: 3 }
      : { ok: false, mensaje: "Vista previa simulada: aquí no se conecta a ningún servidor.", milisegundos: 0 };
  }
  if (ruta === "/conexiones/dsn") return ["BQCOL", "Otro-DSN-de-ejemplo"];
  if (ruta === "/conexiones" && metodo === "POST") {
    const archivo = cuerpo.parametros?.archivo;
    if (!["Csv", "Excel"].includes(cuerpo.tipo) || !ARCHIVOS_EJEMPLO[archivo]) throw new Error("La vista previa simulada solo crea conexiones con los archivos de ejemplo.");
    const c = { id: conexiones.length + 1, nombre: cuerpo.nombre, tipo: cuerpo.tipo, esBorrador: false, parametros: cuerpo.parametros, secretosGuardados: [] };
    conexiones.push(c); OBJETOS[c.id] = [ARCHIVOS_EJEMPLO[archivo]];
    return c;
  }
  if ((r = /^\/conexiones\/(\d+)\/consulta$/.exec(ruta)) && metodo === "POST") {
    const origen = conexiones.find(c => c.id === Number(r[1]));
    if (!origen) throw new Error("La conexión no existe.");
    if (!/^\s*(select|with)\b/i.test(cuerpo.consulta ?? "")) throw new Error("La consulta SQL tiene que empezar por SELECT o WITH.");
    const c = { ...origen, id: conexiones.length + 1, nombre: cuerpo.nombre, parametros: { ...origen.parametros, consulta: cuerpo.consulta.trim() } };
    conexiones.push(c); OBJETOS[c.id] = [{ esquema: "", nombre: "Consulta SQL", tipo: "consulta" }];
    return c;
  }
  if (ruta === "/conexiones") return conexiones;
  if (ruta === "/conexiones/origenes") return ORIGENES.map(({ clave, nombre, tipo, listo, variables }) => ({ clave, nombre, tipo, listo, variables }));
  if ((r = /^\/conexiones\/(\d+)\/(objetos|columnas|vista-previa)$/.exec(ruta))) {
    if (conexiones.find(c => c.id === Number(r[1]))?.entorno) throw new Error("La vista previa simulada no se conecta a orígenes reales.");
    if (r[2] === "objetos") return OBJETOS[r[1]] ?? [];
    const filas = filasDeObjeto(consulta.get("nombre"));
    const columnas = columnasDe(filas).map(c => ({ nombre: c.nombre, tipoDato: c.tipo, nulable: true }));
    if (r[2] === "columnas") return columnas;
    return { columnas, filas: filas.slice(0, 50).map(f => Object.values(f)), truncado: filas.length > 50 };
  }
  if (ruta === "/modelos" && metodo === "POST") {
    const m = { id: Math.max(0, ...modelos.map(x => x.id)) + 1, nombre: cuerpo.nombre, version: 1, intervaloMinutos: 0, actualizado: ahora(), definicion: { tablas: [], relaciones: [], medidas: [], jerarquias: [] } };
    modelos.push(m);
    return m;
  }
  if (ruta === "/modelos" && metodo === "GET") return modelos.map(m => ({ ...m, definicion: undefined, ultimoEstado: "ok", ultimoMensaje: "", cargado: true, tablas: m.definicion.tablas.length, medidas: m.definicion.medidas.length }));
  if ((r = /^\/modelos\/(\d+)(\/.*)?$/.exec(ruta))) {
    const m = modelos.find(x => x.id === Number(r[1]));
    if (!m) throw new Error("El modelo no existe.");
    const resto = r[2] ?? "";
    if (resto === "") {
      if (metodo === "PUT") {
        Object.assign(m, { nombre: cuerpo.nombre || m.nombre, definicion: cuerpo.definicion ?? m.definicion, version: m.version + 1 });
        if (m.id === 1) medidasActuales = m.definicion.medidas;
      }
      return m;
    }
    if (resto === "/medidas/validar" || resto === "/medidas/analizar") {
      // La definición que envía el editor puede llevar medidas todavía sin guardar.
      const guardadas = medidasActuales;
      medidasActuales = cuerpo.definicion?.medidas ?? guardadas;
      try {
        if (resto === "/medidas/analizar") return analizar(cuerpo.expresion, cuerpo.nombre);
        evaluar(cuerpo.expresion, llamadas);
        return { valida: true };
      } catch (e) {
        if (resto === "/medidas/analizar") throw e;
        return { valida: false, mensaje: e.message };
      } finally { medidasActuales = guardadas; }
    }
    if (resto === "/informe") {
      if (metodo === "PUT") informes.set(m.id, { definicion: cuerpo.definicion, version: cuerpo.version + 1 });
      return informes.get(m.id) ?? { definicion: { paginas: [] }, version: 0 };
    }
    if (resto === "/estado") return { cargado: m.definicion.tablas.length > 0, cargadoEn: m.definicion.tablas.length ? "2026-11-26T08:00:00Z" : null, actualizacion: null, tablas: [] };
    if (resto === "/actualizar") return { estado: "en cola" };
    if (resto === "/catalogo") return catalogo(m);
    if (resto === "/historial") return [];
    if (resto === "/consulta") return consultar(cuerpo);
  }
  throw new Error(`La vista previa simulada no imita ${metodo} ${ruta}.`);
}

const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };

createServer((pet, res) => {
  const url = new URL(pet.url, "http://localhost");
  // La misma política de seguridad que el servidor real, para que un estilo o script no permitido falle aquí también.
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (url.pathname.startsWith("/api/")) {
    let cuerpo = "";
    pet.on("data", t => { cuerpo += t; });
    pet.on("end", () => {
      try {
        const salida = api(pet.method, url.pathname.slice(4), url.searchParams, cuerpo.startsWith("{") ? JSON.parse(cuerpo) : {});
        if (salida === null) { res.writeHead(204); res.end(); return; }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(salida));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  let archivo = normalize(join(web, decodeURIComponent(url.pathname)));
  if (!archivo.startsWith(web + sep) || !extname(archivo)) archivo = join(web, "index.html");
  try {
    const contenido = readFileSync(archivo);
    res.writeHead(200, { "Content-Type": TIPOS[extname(archivo)] ?? "application/octet-stream" });
    res.end(contenido);
  } catch { res.writeHead(404); res.end(); }
}).listen(PUERTO, "127.0.0.1", () => console.log(`VISTA PREVIA SIMULADA (no es la aplicación real): http://localhost:${PUERTO}`));
