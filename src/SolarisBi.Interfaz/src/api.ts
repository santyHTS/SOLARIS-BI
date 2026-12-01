// Cliente de la API. La cabecera X-Solaris-Csrf es la defensa CSRF que exige el servidor.
export class ErrorApi extends Error {
  estado: number;
  constructor(estado: number, mensaje: string) { super(mensaje); this.estado = estado; }
}

let espacioActivo = 1;
export function seleccionarEspacio(id: number) { espacioActivo = id; }
const cabecerasEspacio = () => ({ "X-Espacio-Solaris": String(espacioActivo), "X-Solaris-Csrf": "1" });

async function llamar<T>(ruta: string, metodo = "GET", cuerpo?: unknown): Promise<T> {
  const r = await fetch(`/api${ruta}`, {
    method: metodo,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...cabecerasEspacio() },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  if (r.status === 204) return undefined as T;
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, (datos as { error?: string }).error ?? `Error ${r.status}`);
  return datos as T;
}

export type Usuario = { usuario: string; nombre: string; rol: string };
export type Analisis = {
  titulo: string;
  secciones: { nivel: number; titulo: string }[];
  fuentes: { tipo: string; evidencia: string }[];
  tablas: { nombre: string; origen: string }[];
  variablesEntorno: string[];
  modulos: string[];
  visualizaciones: string[];
  reglas: string[];
  avisos: string[];
  secretosTachados: number;
};
export type ResumenTablero = { id: number; nombre: string; version: number; actualizado: string };
export type ResumenEspecificacion = { id: number; titulo: string; importada: string };

export type Campo = {
  clave: string; etiqueta: string; tipo: string; secreto: boolean; obligatorio: boolean;
  porDefecto?: string | null; ayuda?: string | null; opciones?: string[] | null;
};
export type TipoConector = { tipo: string; nombre: string; campos: Campo[]; limitaciones?: string | null };
export type EstadoOrigen = "Borrador" | "Pendiente" | "Aprobado" | "Rechazado" | "Retirado";
export type Conexion = {
  id: number; nombre: string; tipo: string; esBorrador: boolean;
  parametros: Record<string, string>; secretosGuardados: string[];
  /** Clave del origen del equipo (variables de entorno) del que sale, si no la guardó una persona. */
  entorno?: string | null;
  estado?: EstadoOrigen; revision?: number; tieneVersionAprobada?: boolean; motivoRechazo?: string | null;
  autoaprobadaEnLocal?: boolean;
  puedeRestaurarSqlEquipo?: boolean;
  esOrigenBaseEquipo?: boolean;
  limites?: LimitesConsulta;
};
/** Un origen del equipo: de sus variables solo se sabe el nombre y si están puestas. */
export type OrigenEquipo = {
  clave: string; nombre: string; tipo: string; listo: boolean; variables: { nombre: string; definida: boolean }[];
};
export type LimitesConsulta = {
  tiempoSegundos: number; filasMaximas: number; bytesMaximos: number;
  campoPeriodo: string | null; diasPeriodo: number | null;
};
export type EstimacionOrigen = {
  bytesEstimados: number; bytesMaximos: number; dentroDelLimite: boolean;
  desde: string | null; hasta: string | null;
};
export type ComparacionSqlEquipo = {
  revision: number; aprobado: string | null; propuesto: string | null; autor: string | null; fechaEdicionUtc: string | null;
};
export type DatosConexion = {
  nombre: string; tipo: string; parametros: Record<string, string>; secretos: Record<string, string>;
};
export type ResultadoPrueba = { ok: boolean; mensaje: string; version?: string | null; milisegundos: number };
export type ObjetoDatos = { esquema: string; nombre: string; tipo: string };
export type ColumnaInfo = { nombre: string; tipoDato: string; nulable: boolean };
export type VistaPrevia = { columnas: ColumnaInfo[]; filas: unknown[][]; truncado: boolean };
export type Archivo = { nombre: string; bytes: number; subido: string };

async function subir(archivo: File): Promise<{ nombre: string; bytes: number }> {
  const f = new FormData();
  f.append("archivo", archivo);
  const r = await fetch("/api/archivos", { method: "POST", credentials: "same-origin", headers: cabecerasEspacio(), body: f });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, (d as { error?: string }).error ?? `Error ${r.status}`);
  return d as { nombre: string; bytes: number };
}

// ---------- Modelos ----------
export type Paso = { tipo: string } & Record<string, unknown>;
export type TipoUnificacion = "interna" | "izquierda" | "derecha" | "completa" | "anexar";
/** Tabla hecha con otras dos del modelo: combinación por columnas clave o filas anexadas. Las de origen no cambian. */
export type UnificacionTablas = {
  tipo: TipoUnificacion; principal: string; secundaria: string;
  claves: { izquierda: string; derecha: string }[];
  /** Columnas del resultado que se conservan; vacío o null = todas. */
  columnas?: string[] | null;
  creada?: string | null;
};
export type TablaModelo = {
  nombre: string;
  origen?: { conexionId: number; esquema: string; nombre: string } | null;
  calendario?: { tabla: string; columna: string } | null;
  unificacion?: UnificacionTablas | null;
  pasos: Paso[];
  /** Dónde está en el diagrama de relaciones. */
  posicion?: { x: number; y: number } | null;
  descripcion?: string | null;
  descripcionColumnas?: Record<string, string> | null;
};
/** Un cambio de nombre hecho en el editor; al guardar se aplica también a los datos ya cargados. */
export type RenombreModelo = { tipo: "tabla" | "columna"; tabla: string; de: string; a: string };
export type Relacion = {
  desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string;
  cardinalidad: string; direccion: string; activa: boolean;
};
export type Medida = { nombre: string; expresion: string; formato: string; carpeta?: string | null; descripcion?: string | null };
export type Jerarquia = { nombre: string; niveles: string[] };
/** Parámetro numérico: un valor que se elige en el informe con un deslizador. Las medidas lo usan como [Nombre]. */
export type Parametro = { nombre: string; minimo: number; maximo: number; paso: number; valor: number; formato: string };
export type DefinicionModelo = { tablas: TablaModelo[]; relaciones: Relacion[]; medidas: Medida[]; jerarquias: Jerarquia[]; parametros?: Parametro[] };
export type ModeloResumen = {
  id: number; nombre: string; version: number; intervaloMinutos: number; actualizado: string;
  ultimaActualizacion?: string | null; ultimoEstado: string; ultimoMensaje: string; cargado: boolean; tablas: number; medidas: number;
  /** Con qué acceso lo abre quien mira: Propietario (del espacio), Editor o Lector. */
  rol: RolEspacio;
};
export type ModeloCompleto = { id: number; nombre: string; version: number; intervaloMinutos: number; definicion: DefinicionModelo };
export type ColumnaCatalogo = { nombre: string; tipo: string };
export type CatalogoTabla = { nombre: string; cargada: boolean; filas: number; truncada: boolean; columnas: ColumnaCatalogo[]; avisos: string[] };
export type EstadoRelacion = { valida: boolean; mensaje: string; huerfanas: number };
export type Catalogo = {
  tablas: CatalogoTabla[]; medidas: Medida[]; jerarquias: Jerarquia[]; relaciones: Relacion[];
  estadoRelaciones: EstadoRelacion[]; cargado?: string | null; funciones: string[]; tiposDePaso: string[];
};
export type EstadoActualizacion = {
  cargado: boolean; cargadoEn?: string | null;
  actualizacion?: { estado: string; inicio: string; mensaje: string; origen: string } | null;
  tablas?: { nombre: string; filas: number; truncada: boolean; milisegundos: number; avisos: string[] }[] | null;
  relaciones?: EstadoRelacionCargada[] | null;
};
/** Lo que dijo la última carga de una relación (solo de las que no han cambiado desde entonces). */
export type EstadoRelacionCargada = {
  desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string; cardinalidad?: string;
  valida: boolean; mensaje: string; huerfanas: number;
  nivel?: "ok" | "aviso" | "error"; observada?: Observada;
  duplicadosDesde?: number; duplicadosHacia?: number; nulosDesde?: number; nulosHacia?: number; huerfanasHacia?: number;
};
export type Observada = "uno-uno" | "muchos-uno" | "uno-muchos" | "muchos-muchos" | "indeterminada";
export type PerfilColumna = {
  tabla: string; columna: string; tipo: string; filas: number; nulos: number; distintos: number;
  duplicados: number; valoresRepetidos: number; unica: boolean; repetidos: { valor: string | null; veces: number }[];
};
export type RelacionPropuesta = { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string; cardinalidad: string; motivo: string };
export type AnalisisRelacion = {
  desde: PerfilColumna | null; hacia: PerfilColumna | null; tiposCompatibles: boolean;
  valoresComunes: number; desdeSinCorrespondencia: number; haciaSinCorrespondencia: number; ejemplosSinCorrespondencia: string[];
  observada: Observada; certeza: "alta" | "parcial" | "ninguna";
  admiteMuchosUno: boolean; admiteUnoMuchos: boolean; admiteUnoUno: boolean; admiteMuchosMuchos: boolean;
  recomendada: RelacionPropuesta | null; nivel: "ok" | "aviso" | "error"; mensajes: string[];
};
export type MuestraTabla = { columnas: ColumnaCatalogo[]; filas: unknown[][]; total: number; truncada: boolean; procedencia?: Record<string, string> | null };
export type VistaUnificacion = {
  columnas: ColumnaCatalogo[]; procedencia: Record<string, string>; filas: unknown[][]; total: number;
  filasPrincipal: number; filasSecundaria: number; coincidentes: number; principalSinCoincidencia: number; secundariaSinCoincidencia: number;
  clavesRepetidasPrincipal: number; clavesRepetidasSecundaria: number; filasExtra: number; nulos: Record<string, number>;
  milisegundos: number; nivel: "ok" | "aviso" | "error"; avisos: string[];
};
export type RegistroActualizacion = { id: number; inicio: string; fin?: string | null; estado: string; mensaje: string; filas: number; origen: string; usuario: string };
export type FiltroConsulta = { campo: string; operador: string; valores: string[] };
export type ConsultaModelo = {
  dimensiones: string[]; medidas: { medida?: string; expresion?: string; alias?: string }[];
  filtros: FiltroConsulta[]; orden: { campo: string; descendente: boolean }[];
  calculosRapidos: { medida: string; tipo: string; ventana?: number; alias?: string }[];
  limite: number; totalGeneral: boolean;
  /** Valor elegido en el informe para cada parámetro (los que falten toman su valor inicial). */
  parametros?: Record<string, number>;
};
export type ResultadoConsulta = {
  columnas: { nombre: string; tipo: string; rol: string }[]; filas: unknown[][]; truncado: boolean;
  total?: unknown[] | null; milisegundos: number; deCache: boolean; sql?: string | null;
};
export type VistaPreviaPasos = { columnas: ColumnaCatalogo[]; filas: unknown[][]; totalMuestra: number };
export type RelacionSugerida = { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string; cardinalidad: string; huerfanas: number };
export type ValidacionMedida = { valida: boolean; mensaje?: string; posicion?: number | null };
export type ParteMedida = { rotulo: string; texto: string; calculable: boolean; definicion?: string | null };
export type AnalisisDeMedida = { operacion: string; estructura: string; partes: ParteMedida[]; columnas: string[]; medidas: string[] };

async function exportarCsv(id: number, consulta: ConsultaModelo): Promise<Blob> {
  const r = await fetch(`/api/modelos/${id}/consulta.csv`, {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...cabecerasEspacio() }, body: JSON.stringify(consulta),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new ErrorApi(r.status, (d as { error?: string }).error ?? `Error ${r.status}`);
  }
  return r.blob();
}

// ---------- Portal ----------
export type ModuloArea = {
  modeloId: number; nombre: string; tipo: string; descripcion: string; icono: string; origen: string;
  cargado: boolean; cargadoEn?: string | null; ultimoEstado: string;
};
export type AreaPortal = { id: number; nombre: string; lema: string; etiquetas: string[]; orden: number; logo?: string | null; modulos: ModuloArea[] };
export type DatosArea = { nombre: string; lema: string; etiquetas: string[]; orden: number };
export type DatosModulo = { areaId: number | null; tipo: string; descripcion: string; icono: string; origen: string };

/** La dirección del logo cambia al subir otro, así el navegador no enseña el anterior. */
export const urlLogo = (a: AreaPortal) => `/api/areas/${a.id}/logo?v=${a.logo}`;

async function subirLogo(areaId: number, archivo: File): Promise<void> {
  const f = new FormData();
  f.append("archivo", archivo);
  const r = await fetch(`/api/areas/${areaId}/logo`, { method: "PUT", credentials: "same-origin", headers: cabecerasEspacio(), body: f });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new ErrorApi(r.status, (d as { error?: string }).error ?? `Error ${r.status}`);
  }
}

const q = (o: Record<string, string | number>) =>
  Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");

export function textoEstimacion(e: EstimacionOrigen) {
  const formato = new Intl.NumberFormat("es-ES");
  const periodo = e.desde && e.hasta ? " · " + e.desde + " a " + e.hasta + " (UTC)" : "";
  return formato.format(e.bytesEstimados) + " bytes estimados · presupuesto " + formato.format(e.bytesMaximos) + " bytes" + periodo;
}

async function actualizarModelo(id: number) {
  const modelo = await llamar<ModeloCompleto>("/modelos/" + id);
  const tablas = modelo.definicion.tablas
    .flatMap(t => t.origen ? [{ nombre: t.nombre, origen: t.origen }] : []);
  if (tablas.length) {
    const conexiones = await llamar<Conexion[]>("/conexiones");
    const index = new Map(conexiones.filter(c => c.tipo === "BigQuery").map(c => [c.id, c]));
    const lineas: string[] = [];
    for (const { nombre, origen } of tablas) {
      const c = index.get(origen.conexionId);
      if (!c) continue;
      const r = await llamar<EstimacionOrigen>("/conexiones/" + c.id + "/estimacion?" +
        q({ esquema: origen.esquema, nombre: origen.nombre, filas: c.limites?.filasMaximas ?? 5_000_000 }));
      if (!r.dentroDelLimite) throw new Error(nombre + " excede el presupuesto de BigQuery. " + textoEstimacion(r));
      lineas.push(nombre + " · " + textoEstimacion(r));
    }
    if (lineas.length && !window.confirm("Estimación para actualizar el modelo\n\n" + lineas.join("\n") + "\n\n¿Ejecutar la carga?"))
      return null;
  }
  return llamar<{ estado: string }>("/modelos/" + id + "/actualizar", "POST");
}

async function vistaPreviaPasos(id: number, tabla: string, hastaPaso: number, definicion: DefinicionModelo) {
  const origen = definicion.tablas.find(t => t.nombre === tabla)?.origen;
  if (origen) {
    const conexion = (await llamar<Conexion[]>("/conexiones")).find(c => c.id === origen.conexionId);
    if (conexion?.tipo === "BigQuery") {
      const estimada = await llamar<EstimacionOrigen>("/conexiones/" + conexion.id + "/estimacion?" +
        q({ esquema: origen.esquema, nombre: origen.nombre, filas: 1000 }));
      if (!estimada.dentroDelLimite) throw new Error("La vista previa supera el presupuesto. " + textoEstimacion(estimada));
      if (!window.confirm(textoEstimacion(estimada) + "\n\n¿Ejecutar la vista previa de pasos?")) return null;
    }
  }
  return llamar<VistaPreviaPasos>("/modelos/" + id + "/pasos/vista-previa", "POST", { tabla, hastaPaso, definicion });
}

export type RolEspacio = "Propietario" | "Editor" | "Lector";
export type Espacio = { id: number; nombre: string; descripcion: string; rol: RolEspacio };
export type MiembroEspacio = { usuarioId: number; cuenta: string; rol: RolEspacio };
export type OrigenCompartido = { id: number; etiqueta: string; compartido: boolean };
/** Una persona con acceso a un informe. «fijo»: propietario del espacio, lo puede todo y no se cambia aquí. */
export type AccesoVista = { usuarioId: number; cuenta: string; nombre: string; rol: RolEspacio; fijo: boolean };
export type CuentaVista = { cuenta: string; nombre: string };
export type DatosReglaFilas = { tabla: string; expresion: string; rol: RolEspacio | null; usuarioId: number | null; usuarios: number[]; activa: boolean };
export type ReglaFilas = DatosReglaFilas & { id: number };

export const api = {
  espacios: () => llamar<Espacio[]>("/espacios"),
  crearCuentaEspacio: (id: number, cuenta: string, contrasena: string, rolGlobal: string, rol: RolEspacio) =>
    llamar<void>(`/espacios/${id}/cuentas`, "POST", { cuenta, contrasena, rolGlobal, rol }),
  crearEspacio: (nombre: string, descripcion: string) => llamar<Espacio>("/espacios", "POST", { nombre, descripcion }),
  archivarEspacio: (id: number) => llamar<void>("/espacios/" + id, "DELETE"),
  miembros: (id: number) => llamar<MiembroEspacio[]>(`/espacios/${id}/miembros`),
  guardarMiembro: (id: number, cuenta: string, rol: RolEspacio | null) =>
    llamar<void>(`/espacios/${id}/miembros`, "PUT", { cuenta, rol }),
  origenesCompartidos: (id: number) => llamar<OrigenCompartido[]>(`/espacios/${id}/origenes`),
  compartirOrigen: (espacio: number, origen: number, compartir: boolean) =>
    llamar<void>(`/espacios/${espacio}/origenes/${origen}`, "PUT", { compartir }),
  accesos: (id: number) => llamar<AccesoVista[]>(`/modelos/${id}/accesos`),
  /** Da o cambia el acceso (Editor o Lector) a este informe; con null lo quita. */
  guardarAcceso: (id: number, cuenta: string, rol: RolEspacio | null) => llamar<void>(`/modelos/${id}/accesos`, "PUT", { cuenta, rol }),
  cuentasAcceso: (id: number, buscar: string) => llamar<CuentaVista[]>(`/modelos/${id}/accesos/cuentas?buscar=${encodeURIComponent(buscar)}`),
  miAcceso: (id: number) => llamar<{ rol: RolEspacio }>(`/modelos/${id}/mi-acceso`),
  reglasFilas: (id: number) => llamar<ReglaFilas[]>(`/modelos/${id}/reglas-filas`),
  guardarReglaFilas: (id: number, regla: DatosReglaFilas, idRegla?: number) =>
    llamar<ReglaFilas>(`/modelos/${id}/reglas-filas${idRegla ? "/" + idRegla : ""}`, idRegla ? "PUT" : "POST", regla),
  quitarReglaFilas: (id: number, regla: number) => llamar<void>(`/modelos/${id}/reglas-filas/${regla}`, "DELETE"),
  atributoUsuario: (id: number, clave: string, valor: string | null) =>
    llamar<void>(`/usuarios/${id}/atributos/${encodeURIComponent(clave)}`, "PUT", { valor }),
  consultarComo: (id: number, consulta: ConsultaModelo, usuarioId: number | null, omitir: boolean) =>
    llamar<ResultadoConsulta>(`/modelos/${id}/consulta?${omitir ? "omitirFilas=true" : "verComo=" + usuarioId}`, "POST", consulta),
  exportarCsv,
  portal: () => llamar<AreaPortal[]>("/portal"),
  crearArea: (d: DatosArea) => llamar<AreaPortal>("/areas", "POST", d),
  editarArea: (id: number, d: DatosArea) => llamar<void>(`/areas/${id}`, "PUT", d),
  borrarArea: (id: number) => llamar<void>(`/areas/${id}`, "DELETE"),
  subirLogo,
  quitarLogo: (id: number) => llamar<void>(`/areas/${id}/logo`, "DELETE"),
  asignarModulo: (modeloId: number, d: DatosModulo) => llamar<void>(`/modelos/${modeloId}/modulo`, "PUT", d),
  /** Páginas y visuales del modelo. `definicion` se valida al leerla (ver editor/informe.ts). */
  informe: (id: number) => llamar<{ definicion: unknown; version: number }>(`/modelos/${id}/informe`),
  guardarInforme: (id: number, definicion: unknown, version: number) =>
    llamar<{ definicion: unknown; version: number }>(`/modelos/${id}/informe`, "PUT", { definicion, version }),
  modelos: () => llamar<ModeloResumen[]>("/modelos"),
  crearModelo: (nombre: string) => llamar<ModeloCompleto>("/modelos", "POST", { nombre }),
  modelo: (id: number) => llamar<ModeloCompleto>(`/modelos/${id}`),
  guardarModelo: (id: number, d: { nombre: string; definicion: DefinicionModelo; intervaloMinutos: number; version: number; renombres?: RenombreModelo[] }) =>
    llamar<ModeloCompleto>(`/modelos/${id}`, "PUT", d),
  analizarRelacion: (id: number, r: { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string }) =>
    llamar<AnalisisRelacion>(`/modelos/${id}/relaciones/analizar`, "POST", r),
  muestraTabla: (id: number, tabla: string, filas = 50) => llamar<MuestraTabla>(`/modelos/${id}/muestra?${q({ tabla, filas })}`),
  previsualizarUnificacion: (id: number, unificacion: UnificacionTablas) =>
    llamar<VistaUnificacion>(`/modelos/${id}/unificaciones/vista-previa`, "POST", { unificacion }),
  borrarModelo: (id: number) => llamar<void>(`/modelos/${id}`, "DELETE"),
  actualizarModelo,
  estadoModelo: (id: number) => llamar<EstadoActualizacion>(`/modelos/${id}/estado`),
  historialModelo: (id: number) => llamar<RegistroActualizacion[]>(`/modelos/${id}/historial`),
  catalogo: (id: number) => llamar<Catalogo>(`/modelos/${id}/catalogo`),
  consultar: (id: number, c: ConsultaModelo) => llamar<ResultadoConsulta>(`/modelos/${id}/consulta`, "POST", c),
  validarMedida: (id: number, expresion: string, nombre: string | undefined, definicion: DefinicionModelo) =>
    llamar<ValidacionMedida>(`/modelos/${id}/medidas/validar`, "POST", { expresion, nombre, definicion }),
  analizarMedida: (id: number, expresion: string, nombre: string | undefined, definicion: DefinicionModelo) =>
    llamar<AnalisisDeMedida>(`/modelos/${id}/medidas/analizar`, "POST", { expresion, nombre, definicion }),
  vistaPreviaPasos,
  relacionesSugeridas: (id: number) => llamar<RelacionSugerida[]>(`/modelos/${id}/relaciones/sugeridas`),
  tiposConector: () => llamar<TipoConector[]>("/conexiones/tipos"),
  /** Nombres de los DSN ODBC de este equipo (solo nombres). */
  dsn: () => llamar<string[]>("/conexiones/dsn"),
  conexiones: (gestion = false) => llamar<Conexion[]>(gestion ? "/conexiones?gestion=true" : "/conexiones"),
  pendientes: () => llamar<Conexion[]>("/conexiones/pendientes"),
  estimarPendiente: (id: number, revision: number) =>
    llamar<EstimacionOrigen>("/conexiones/" + id + "/pendiente/estimacion?revision=" + revision),
  ajustarLimites: (id: number, revision: number, limites: LimitesConsulta) =>
    llamar<{ revision: number; estado: EstadoOrigen }>("/conexiones/" + id + "/limites", "PUT", { revision, limites }),
  estimarOrigen: (id: number, o: ObjetoDatos, filas = 100) =>
    llamar<EstimacionOrigen>("/conexiones/" + id + "/estimacion?" + q({ esquema: o.esquema, nombre: o.nombre, filas })),
  editarSqlEquipo: (id: number, revision: number, sql: string) =>
    llamar<{ revision: number; estado: EstadoOrigen }>("/conexiones/" + id + "/sql-equipo", "PUT", { revision, sql }),
  restaurarSqlEquipo: (id: number, revision: number) =>
    llamar<{ revision: number; estado: EstadoOrigen }>("/conexiones/" + id + "/sql-equipo/restaurar", "POST", { revision }),
  compararSqlEquipo: (id: number, revision: number) =>
    llamar<ComparacionSqlEquipo>("/conexiones/" + id + "/pendiente/diff?revision=" + revision),
  revisarOrigen: (id: number, revision: number, decision: "aprobar" | "rechazar" | "retirar", motivo?: string) =>
    llamar<void>("/conexiones/" + id + "/" + decision, "POST", { revision, motivo }),
  vistaPreviaPendiente: (id: number, revision: number) =>
    llamar<VistaPrevia>("/conexiones/" + id + "/pendiente/vista-previa?revision=" + revision),
  origenesEquipo: () => llamar<OrigenEquipo[]>("/conexiones/origenes"),
  crearConexion: (d: DatosConexion) => llamar<Conexion>("/conexiones", "POST", d),
  /** Otra conexión igual que `id` pero con su propia instrucción SQL (el servidor copia parámetros y contraseñas). */
  crearConsulta: (id: number, d: { nombre: string; consulta: string }) => llamar<Conexion>(`/conexiones/${id}/consulta`, "POST", d),
  editarConexion: (id: number, d: DatosConexion, revision: number) =>
    llamar<Conexion>("/conexiones/" + id, "PUT", { ...d, revision }),
  borrarConexion: (id: number) => llamar<void>(`/conexiones/${id}`, "DELETE"),
  probarConexion: (id: number) => llamar<ResultadoPrueba>("/conexiones/probar", "POST", { id }),
  objetos: (id: number) => llamar<ObjetoDatos[]>(`/conexiones/${id}/objetos`),
  columnas: (id: number, o: ObjetoDatos) =>
    llamar<ColumnaInfo[]>(`/conexiones/${id}/columnas?${q({ esquema: o.esquema, nombre: o.nombre })}`),
  vistaPrevia: (id: number, o: ObjetoDatos, filas = 100) =>
    llamar<VistaPrevia>(`/conexiones/${id}/vista-previa?${q({ esquema: o.esquema, nombre: o.nombre, filas })}`),
  archivos: () => llamar<Archivo[]>("/archivos"),
  subirArchivo: subir,
  estado: () => llamar<{ necesitaConfiguracion: boolean; sinInicioDeSesion: boolean; inicializarAqui?: boolean }>("/auth/estado"),
  entrarLocal: () => llamar<Usuario>("/auth/entrar-local", "POST"),
  inicializar: (usuario: string, nombre: string, contrasena: string) =>
    llamar<Usuario>("/auth/inicializar", "POST", { usuario, nombre, contrasena }),
  entrar: (usuario: string, contrasena: string) => llamar<Usuario>("/auth/entrar", "POST", { usuario, contrasena }),
  salir: () => llamar<void>("/auth/salir", "POST"),
  yo: () => llamar<Usuario>("/auth/yo"),
  tableros: () => llamar<ResumenTablero[]>("/tableros"),
  crearTablero: (nombre: string) => llamar<ResumenTablero>("/tableros", "POST", { nombre }),
  especificaciones: () => llamar<ResumenEspecificacion[]>("/especificaciones"),
  importar: (markdown: string) =>
    llamar<{ id: number; titulo: string; analisis: Analisis }>("/especificaciones", "POST", { markdown }),
  especificacion: (id: number) =>
    llamar<{ id: number; titulo: string; analisis: Analisis }>(`/especificaciones/${id}`),
};
