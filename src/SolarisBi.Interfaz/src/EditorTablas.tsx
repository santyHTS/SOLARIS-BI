import { useEffect, useState } from "react";
import {
  api, type Catalogo, type Conexion, type DefinicionModelo, type ObjetoDatos, type Paso, type TablaModelo, type VistaPreviaPasos,
} from "./api";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

type Props = {
  id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void; catalogo: Catalogo | null; puedeEditar: boolean;
  /** Tabla con la que se abre. */
  inicial?: string;
};

// ---------- definición de los formularios de paso ----------
type CampoPaso =
  | { k: string; t: "col" | "texto" | "lista" | "bool" | "tabla"; e: string }
  | { k: string; t: "sel"; e: string; op: string[] }
  | { k: string; t: "filas"; e: string; sub: { k: string; e: string; t: "col" | "texto" | "sel"; op?: string[] }[] };

const OPS = ["=", "<>", ">", ">=", "<", "<=", "contiene", "empiezaCon", "terminaCon", "vacio", "noVacio", "en", "noEn"];
const PASOS: Record<string, { titulo: string; campos: CampoPaso[] }> = {
  seleccionar: { titulo: "Elegir columnas", campos: [{ k: "columnas", t: "lista", e: "Columnas a conservar (separadas por coma)" }] },
  quitar: { titulo: "Quitar columnas", campos: [{ k: "columnas", t: "lista", e: "Columnas a quitar (separadas por coma)" }] },
  renombrar: { titulo: "Renombrar columna", campos: [{ k: "columna", t: "col", e: "Columna" }, { k: "nombre", t: "texto", e: "Nombre nuevo" }] },
  tipo: {
    titulo: "Cambiar tipo", campos: [
      { k: "columna", t: "col", e: "Columna" },
      { k: "tipoDato", t: "sel", e: "Tipo", op: ["texto", "entero", "decimal", "fecha", "fechahora", "booleano"] },
      { k: "separadorDecimal", t: "sel", e: "Separador decimal del texto (solo para decimal)", op: [".", ","] },
    ],
  },
  filtrar: {
    titulo: "Filtrar filas", campos: [
      { k: "columna", t: "col", e: "Columna" }, { k: "operador", t: "sel", e: "Operador", op: OPS },
      { k: "valor", t: "texto", e: "Valor" }, { k: "valores", t: "lista", e: "Valores (solo para «en» / «noEn»)" },
    ],
  },
  ordenar: { titulo: "Ordenar", campos: [{ k: "columna", t: "col", e: "Columna" }, { k: "descendente", t: "bool", e: "Descendente" }] },
  duplicados: { titulo: "Quitar duplicados", campos: [{ k: "columnas", t: "lista", e: "Columnas que definen un duplicado (vacío = fila completa)" }] },
  reemplazar: { titulo: "Reemplazar texto", campos: [{ k: "columna", t: "col", e: "Columna" }, { k: "buscar", t: "texto", e: "Buscar" }, { k: "por", t: "texto", e: "Reemplazar por" }] },
  dividir: {
    titulo: "Dividir columna", campos: [
      { k: "columna", t: "col", e: "Columna" }, { k: "separador", t: "texto", e: "Separador" },
      { k: "nuevasColumnas", t: "lista", e: "Nombres de las columnas nuevas (separados por coma)" },
    ],
  },
  calculada: {
    titulo: "Columna calculada", campos: [
      { k: "nombre", t: "texto", e: "Nombre de la columna nueva" },
      { k: "expresion", t: "texto", e: "Expresión, por ejemplo: [Importe] * 2  o  IF([Region] = \"Norte\", 1, 0)" },
    ],
  },
  condicional: {
    titulo: "Columna condicional", campos: [
      { k: "nombre", t: "texto", e: "Nombre de la columna nueva" },
      { k: "reglas", t: "filas", e: "Reglas (la primera que se cumple gana)", sub: [
        { k: "columna", e: "Columna", t: "col" }, { k: "operador", e: "Operador", t: "sel", op: OPS },
        { k: "valor", e: "Valor", t: "texto" }, { k: "resultado", e: "Resultado", t: "texto" }] },
      { k: "sino", t: "texto", e: "En otro caso" },
    ],
  },
  agrupar: {
    titulo: "Agrupar", campos: [
      { k: "agrupar", t: "lista", e: "Agrupar por (columnas separadas por coma)" },
      { k: "agregaciones", t: "filas", e: "Cálculos", sub: [
        { k: "columna", e: "Columna", t: "col" },
        { k: "funcion", e: "Función", t: "sel", op: ["suma", "promedio", "min", "max", "contar", "contarDistinto", "contarFilas"] },
        { k: "alias", e: "Nombre", t: "texto" }] },
    ],
  },
  combinar: {
    titulo: "Combinar con otra tabla", campos: [
      { k: "tabla", t: "tabla", e: "Tabla del modelo" },
      { k: "tipoUnion", t: "sel", e: "Tipo", op: ["izquierda", "interna", "derecha", "completa"] },
      { k: "claves", t: "filas", e: "Columnas clave", sub: [{ k: "izquierda", e: "En esta tabla", t: "col" }, { k: "derecha", e: "En la otra", t: "texto" }] },
    ],
  },
  anexar: { titulo: "Anexar filas de otra tabla", campos: [{ k: "tabla", t: "tabla", e: "Tabla del modelo" }] },
};

function resumen(p: Paso): string {
  const g = (k: string) => (p[k] === undefined || p[k] === null ? "" : Array.isArray(p[k]) ? (p[k] as unknown[]).map(x => typeof x === "object" ? JSON.stringify(x) : String(x)).join(", ") : String(p[k]));
  switch (p.tipo) {
    case "seleccionar": case "quitar": case "duplicados": return g("columnas") || "(fila completa)";
    case "renombrar": return `${g("columna")} → ${g("nombre")}`;
    case "tipo": return `${g("columna")} a ${g("tipoDato")}${g("separadorDecimal") ? ` (decimal «${g("separadorDecimal")}»)` : ""}`;
    case "filtrar": return `${g("columna")} ${g("operador")} ${g("valor") || g("valores")}`;
    case "ordenar": return `${g("columna")}${p.descendente ? " ↓" : " ↑"}`;
    case "reemplazar": return `${g("columna")}: «${g("buscar")}» → «${g("por")}»`;
    case "dividir": return `${g("columna")} por «${g("separador")}» → ${g("nuevasColumnas")}`;
    case "calculada": return `${g("nombre")} = ${g("expresion")}`;
    case "condicional": return `${g("nombre")} (${(p.reglas as unknown[] | undefined)?.length ?? 0} reglas)`;
    case "agrupar": return `por ${g("agrupar")}`;
    case "combinar": return `${g("tipoUnion") || "izquierda"} con ${g("tabla")}`;
    case "anexar": return g("tabla");
    default: return "";
  }
}

const lista = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean);

// ---------- formulario de un paso ----------
function FormPaso({ tipo, columnas, tablas, alAnadir }: { tipo: string; columnas: string[]; tablas: string[]; alAnadir: (p: Paso) => void }) {
  const def = PASOS[tipo];
  const [v, setV] = useState<Record<string, unknown>>({});
  useEffect(() => setV({}), [tipo]);
  if (!def) return null;
  const set = (k: string, x: unknown) => setV(p => ({ ...p, [k]: x }));
  const dl = `cols-${tipo}`;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const p: Paso = { tipo };
    for (const c of def.campos) {
      const x = v[c.k];
      if (c.t === "lista") { const l = typeof x === "string" ? lista(x) : []; if (l.length) p[c.k] = l; }
      else if (c.t === "bool") p[c.k] = x === true;
      else if (c.t === "filas") p[c.k] = Array.isArray(x) ? x : [];
      else if (typeof x === "string" && x !== "") p[c.k] = x;
      else if (c.t === "sel" && c.op.length) p[c.k] = c.op[0];
    }
    alAnadir(p);
    setV({});
  }

  return (
    <form className="paso-form" onSubmit={enviar}>
      <datalist id={dl}>{columnas.map(c => <option key={c} value={c} />)}</datalist>
      {def.campos.map(c => (
        <div className="campo" key={c.k}>
          <label>{c.e}</label>
          {c.t === "sel" ? (
            <select value={(v[c.k] as string) ?? c.op[0]} onChange={e => set(c.k, e.target.value)}>{c.op.map(o => <option key={o}>{o}</option>)}</select>
          ) : c.t === "bool" ? (
            <input type="checkbox" checked={v[c.k] === true} onChange={e => set(c.k, e.target.checked)} />
          ) : c.t === "tabla" ? (
            <select value={(v[c.k] as string) ?? ""} onChange={e => set(c.k, e.target.value)}>
              <option value="">— elige —</option>{tablas.map(t => <option key={t}>{t}</option>)}
            </select>
          ) : c.t === "filas" ? (
            <Filas campos={c.sub} valor={(v[c.k] as Record<string, string>[]) ?? []} onChange={x => set(c.k, x)} dl={dl} />
          ) : (
            <input list={c.t === "col" ? dl : undefined} value={(v[c.k] as string) ?? ""} onChange={e => set(c.k, e.target.value)} />
          )}
        </div>
      ))}
      <button className="btn principal">Añadir paso</button>
    </form>
  );
}

function Filas({ campos, valor, onChange, dl }: {
  campos: { k: string; e: string; t: "col" | "texto" | "sel"; op?: string[] }[];
  valor: Record<string, string>[]; onChange: (v: Record<string, string>[]) => void; dl: string;
}) {
  return (
    <div className="filas-paso">
      {valor.map((f, i) => (
        <div className="fila-paso" key={i}>
          {campos.map(c => c.t === "sel"
            ? <select key={c.k} aria-label={c.e} value={f[c.k] ?? c.op![0]} onChange={e => onChange(valor.map((x, j) => j === i ? { ...x, [c.k]: e.target.value } : x))}>{c.op!.map(o => <option key={o}>{o}</option>)}</select>
            : <input key={c.k} aria-label={c.e} placeholder={c.e} list={c.t === "col" ? dl : undefined} value={f[c.k] ?? ""} onChange={e => onChange(valor.map((x, j) => j === i ? { ...x, [c.k]: e.target.value } : x))} />)}
          <button type="button" className="btn" onClick={() => onChange(valor.filter((_, j) => j !== i))}>Quitar</button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => onChange([...valor, Object.fromEntries(campos.map(c => [c.k, c.t === "sel" ? c.op![0] : ""]))])}>+ Añadir fila</button>
    </div>
  );
}

// ---------- editor ----------
export function EditorTablas({ id, def, cambiar, catalogo, puedeEditar, inicial }: Props) {
  const [sel, setSel] = useState<string>(inicial ?? def.tablas[0]?.nombre ?? "");
  const [conexiones, setConexiones] = useState<Conexion[]>([]);
  const [nueva, setNueva] = useState<{ conexionId: number; objetos: ObjetoDatos[] | null; objeto: string; nombre: string; cargando: boolean }>(
    { conexionId: 0, objetos: null, objeto: "", nombre: "", cargando: false });
  const [cal, setCal] = useState({ nombre: "Calendario", tabla: "", columna: "" });
  const [tipoNuevo, setTipoNuevo] = useState("filtrar");
  const [vista, setVista] = useState<{ hasta: number; datos: VistaPreviaPasos } | null>(null);
  const [error, setError] = useState("");
  const [cargandoVista, setCargandoVista] = useState(false);

  useEffect(() => { api.conexiones().then(setConexiones).catch(() => setConexiones([])); }, []);
  useEffect(() => { if (!def.tablas.some(t => t.nombre === sel)) setSel(def.tablas[0]?.nombre ?? ""); }, [def, sel]);

  const tabla = def.tablas.find(t => t.nombre === sel);
  const setTabla = (t: TablaModelo) => cambiar({ ...def, tablas: def.tablas.map(x => x.nombre === t.nombre ? t : x) });

  async function elegirConexion(cid: number) {
    setNueva(n => ({ ...n, conexionId: cid, objetos: null, objeto: "", cargando: cid > 0 })); setError("");
    if (!cid) return;
    try { const o = await api.objetos(cid); setNueva(n => ({ ...n, objetos: o, cargando: false })); }
    catch (x) { setError(msj(x)); setNueva(n => ({ ...n, cargando: false })); }
  }

  function anadirTabla(e: React.FormEvent) {
    e.preventDefault(); setError("");
    const o = nueva.objetos?.[Number(nueva.objeto)];
    if (!o) return;
    const nombre = (nueva.nombre || o.nombre).trim();
    if (def.tablas.some(t => t.nombre.toLowerCase() === nombre.toLowerCase())) { setError(`Ya hay una tabla «${nombre}».`); return; }
    cambiar({ ...def, tablas: [...def.tablas, { nombre, origen: { conexionId: nueva.conexionId, esquema: o.esquema, nombre: o.nombre }, pasos: [] }] });
    setSel(nombre); setNueva({ conexionId: 0, objetos: null, objeto: "", nombre: "", cargando: false });
  }

  function anadirCalendario(e: React.FormEvent) {
    e.preventDefault(); setError("");
    const nombre = cal.nombre.trim();
    if (!cal.tabla || !cal.columna || !nombre) return;
    if (def.tablas.some(t => t.nombre.toLowerCase() === nombre.toLowerCase())) { setError(`Ya hay una tabla «${nombre}».`); return; }
    cambiar({ ...def, tablas: [...def.tablas, { nombre, calendario: { tabla: cal.tabla, columna: cal.columna }, pasos: [] }] });
    setSel(nombre);
  }

  function quitarTabla(t: TablaModelo) {
    if (!confirm(`¿Quitar la tabla «${t.nombre}» del modelo? También se quitarán sus relaciones.`)) return;
    cambiar({
      ...def, tablas: def.tablas.filter(x => x.nombre !== t.nombre),
      relaciones: def.relaciones.filter(r => r.desdeTabla !== t.nombre && r.haciaTabla !== t.nombre),
    });
    setVista(null);
  }

  async function verHasta(hasta: number) {
    if (!tabla) return;
    setError(""); setCargandoVista(true);
    try {
      const datos = await api.vistaPreviaPasos(id, tabla.nombre, hasta, def);
      if (datos) setVista({ hasta, datos });
    }
    catch (x) { setError(msj(x)); setVista(null); }
    setCargandoVista(false);
  }

  function mover(i: number, d: number) {
    if (!tabla) return;
    const p = [...tabla.pasos]; const j = i + d;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]];
    setTabla({ ...tabla, pasos: p }); setVista(null);
  }

  const columnasActuales = vista && tabla && vista.hasta === tabla.pasos.length ? vista.datos.columnas.map(c => c.nombre) : [];
  const cat = catalogo?.tablas.find(t => t.nombre === sel);
  const columnasFecha = (nombreTabla: string) => catalogo?.tablas.find(t => t.nombre === nombreTabla)?.columnas.filter(c => c.tipo.startsWith("DATE") || c.tipo.startsWith("TIMESTAMP")).map(c => c.nombre) ?? [];

  return (
    <div>
      {error && <div className="aviso error" role="alert">{error}</div>}
      <div className="cols-tablas">
        <div className="tarjeta">
          <h2>Tablas del modelo</h2>
          {def.tablas.length === 0 && <p className="suave">El modelo no tiene tablas. Añade la primera desde una conexión.</p>}
          <ul className="lista-objetos">
            {def.tablas.map(t => {
              const c = catalogo?.tablas.find(x => x.nombre === t.nombre);
              return (
                <li key={t.nombre}>
                  <button className={`objeto ${sel === t.nombre ? "activo" : ""}`} onClick={() => { setSel(t.nombre); setVista(null); }}>
                    {t.nombre} <span className="suave">· {t.calendario ? "calendario" : t.unificacion ? "unificada" : "origen"}{c?.cargada ? ` · ${c.filas.toLocaleString("es-ES")} filas` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {puedeEditar && (
            <>
              <h3 className="seccion">Añadir tabla desde una conexión</h3>
              <form onSubmit={anadirTabla}>
                <div className="campo"><label htmlFor="nt-con">Conexión</label>
                  <select id="nt-con" value={nueva.conexionId} onChange={e => elegirConexion(Number(e.target.value))}>
                    <option value={0}>— elige —</option>{conexiones.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select></div>
                {nueva.cargando && <p className="suave">Leyendo la conexión…</p>}
                {nueva.objetos && (
                  <>
                    <div className="campo"><label htmlFor="nt-obj">Tabla, vista, hoja o archivo</label>
                      <select id="nt-obj" value={nueva.objeto} onChange={e => setNueva(n => ({ ...n, objeto: e.target.value }))} required>
                        <option value="">— elige —</option>
                        {nueva.objetos.map((o, i) => <option key={i} value={String(i)}>{o.esquema ? `${o.esquema}.` : ""}{o.nombre}</option>)}
                      </select></div>
                    <div className="campo"><label htmlFor="nt-nom">Nombre en el modelo (opcional)</label>
                      <input id="nt-nom" value={nueva.nombre} onChange={e => setNueva(n => ({ ...n, nombre: e.target.value }))} /></div>
                    <button className="btn principal" disabled={!nueva.objeto}>Añadir tabla</button>
                  </>
                )}
              </form>

              <h3 className="seccion">Añadir calendario</h3>
              <form onSubmit={anadirCalendario}>
                <div className="campo"><label htmlFor="cal-nom">Nombre</label><input id="cal-nom" value={cal.nombre} onChange={e => setCal({ ...cal, nombre: e.target.value })} /></div>
                <div className="campo"><label htmlFor="cal-tab">Tomar el rango de fechas de</label>
                  <select id="cal-tab" value={cal.tabla} onChange={e => setCal({ ...cal, tabla: e.target.value, columna: "" })}>
                    <option value="">— tabla —</option>{def.tablas.filter(t => !t.calendario).map(t => <option key={t.nombre}>{t.nombre}</option>)}</select></div>
                {cal.tabla && (
                  <div className="campo"><label htmlFor="cal-col">Columna de fecha</label>
                    <select id="cal-col" value={cal.columna} onChange={e => setCal({ ...cal, columna: e.target.value })}>
                      <option value="">— columna —</option>{columnasFecha(cal.tabla).map(c => <option key={c}>{c}</option>)}</select>
                    {columnasFecha(cal.tabla).length === 0 && <small className="suave">No hay columnas de fecha cargadas: actualiza los datos o convierte una columna con el paso «tipo».</small>}</div>
                )}
                <button className="btn" disabled={!cal.tabla || !cal.columna}>Añadir calendario</button>
              </form>
            </>
          )}
        </div>

        <div className="tarjeta">
          {!tabla ? <p className="suave">Elige una tabla.</p> : (
            <>
              <h2>{tabla.nombre} {puedeEditar && <button className="btn" onClick={() => quitarTabla(tabla)}>Quitar del modelo</button>}</h2>
              <p className="suave">
                {tabla.origen ? `Origen: conexión n.º ${tabla.origen.conexionId} · ${tabla.origen.esquema ? tabla.origen.esquema + "." : ""}${tabla.origen.nombre}`
                  : tabla.unificacion ? `Unificación de ${tabla.unificacion.principal} y ${tabla.unificacion.secundaria} (se configura en «Relaciones»)`
                    : `Calendario sobre ${tabla.calendario?.tabla}[${tabla.calendario?.columna}]`}
                {cat?.cargada ? ` · ${cat.filas.toLocaleString("es-ES")} filas cargadas` : " · sin cargar"}
              </p>

              <h3>Pasos de transformación ({tabla.pasos.length})</h3>
              {tabla.pasos.length === 0 && <p className="suave">Sin pasos: se carga tal cual está en el origen.</p>}
              <ol className="pasos">
                {tabla.pasos.map((p, i) => (
                  <li key={i}>
                    <span><b>{PASOS[p.tipo]?.titulo ?? p.tipo}</b> · {resumen(p)}</span>{" "}
                    <button className="btn" onClick={() => verHasta(i + 1)}>Ver hasta aquí</button>
                    {puedeEditar && (
                      <>{" "}<button className="btn" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
                        <button className="btn" aria-label="Bajar" disabled={i === tabla.pasos.length - 1} onClick={() => mover(i, 1)}>↓</button>
                        <button className="btn" onClick={() => { setTabla({ ...tabla, pasos: tabla.pasos.filter((_, j) => j !== i) }); setVista(null); }}>Quitar</button></>
                    )}
                  </li>
                ))}
              </ol>
              <p><button className="btn" onClick={() => verHasta(tabla.pasos.length)} disabled={cargandoVista || !tabla.origen}>
                {cargandoVista ? "Calculando…" : "Ver el resultado final"}</button>
                {!tabla.origen && <span className="suave"> La vista previa solo está disponible para tablas con origen.</span>}</p>

              {puedeEditar && (
                <>
                  <h3>Añadir un paso</h3>
                  <div className="campo"><label htmlFor="np-tipo">Tipo de paso</label>
                    <select id="np-tipo" value={tipoNuevo} onChange={e => setTipoNuevo(e.target.value)}>
                      {Object.entries(PASOS).map(([k, v]) => <option key={k} value={k}>{v.titulo}</option>)}
                    </select></div>
                  {columnasActuales.length === 0 && tabla.origen && <small className="suave">Pulsa «Ver el resultado final» para que se sugieran los nombres de columna.</small>}
                  <FormPaso tipo={tipoNuevo} columnas={columnasActuales} tablas={def.tablas.filter(t => t.nombre !== tabla.nombre).map(t => t.nombre)}
                    alAnadir={p => { setTabla({ ...tabla, pasos: [...tabla.pasos, p] }); setVista(null); }} />
                </>
              )}

              {vista && (
                <div className="seccion">
                  <h3>Resultado tras {vista.hasta === 0 ? "el origen" : `el paso ${vista.hasta}`} · muestra de {vista.datos.totalMuestra.toLocaleString("es-ES")} filas (de las primeras 1000 del origen)</h3>
                  <div className="tabla-scroll">
                    <table className="datos">
                      <thead><tr>{vista.datos.columnas.map(c => <th key={c.nombre} title={c.tipo}>{c.nombre}<br /><small className="suave">{c.tipo}</small></th>)}</tr></thead>
                      <tbody>{vista.datos.filas.slice(0, 50).map((f, i) => (
                        <tr key={i}>{f.map((x, j) => <td key={j}>{x === null ? <span className="suave">∅</span> : String(x)}</td>)}</tr>
                      ))}</tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
