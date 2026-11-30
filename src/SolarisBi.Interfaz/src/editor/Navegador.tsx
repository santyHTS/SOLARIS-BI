import { useEffect, useRef, useState } from "react";
import { api, textoEstimacion, type ColumnaInfo, type Conexion, type EstimacionOrigen, type ObjetoDatos, type VistaPrevia } from "../api";
import {
  admiteConsulta, claveObjeto, claveSeleccion, lecturaConCoste, nombreUnico, relacionesPosibles, seleccionDe, type Seleccion,
} from "./origenes";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const FILAS = 50, MAX_LISTA = 500, COLUMNAS_TARJETA = 10;
const nombreCompleto = (o: ObjetoDatos) => (o.esquema ? `${o.esquema}.${o.nombre}` : o.nombre);

type Props = {
  conexion: Conexion;
  /** Todas las conexiones, para no repetir nombre al crear otra consulta. */
  conexiones: Conexion[];
  /** Lo elegido hasta ahora, de esta conexión y de otras. */
  seleccion: Seleccion[];
  /** Columnas conocidas de lo elegido, por clave de selección. */
  columnas: Record<string, string[]>;
  alternar: (s: Seleccion) => void;
  anadir: (s: Seleccion) => void;
  quitar: (clave: string) => void;
  renombrar: (clave: string, nombre: string) => void;
  alColumnas: (clave: string, columnas: string[]) => void;
  /** Se creó otra conexión con su propia instrucción SQL: entra en lo elegido con ese nombre de tabla. */
  alOtraConsulta: (nueva: Conexion, nombreTabla: string) => Promise<void>;
  /** Volver al primer paso sin perder lo elegido. */
  alMasDatos: () => void;
  alCargar: () => Promise<void>;
  alVolver: () => void;
};

/**
 * Navegador: elegir tablas, hojas o consultas, ver sus primeras filas y cargarlas.
 * Lo elegido se acumula aunque venga de varias conexiones, y se dibuja abajo con las relaciones que se adivinan por el nombre.
 */
export function Navegador(p: Props) {
  const { conexion } = p;
  const [objetos, setObjetos] = useState<ObjetoDatos[] | null>(null);
  const [buscar, setBuscar] = useState("");
  const [visto, setVisto] = useState<ObjetoDatos | null>(null);
  const [previa, setPrevia] = useState<{ columnas: ColumnaInfo[]; datos: VistaPrevia | null } | null>(null);
  const [estimacion, setEstimacion] = useState<EstimacionOrigen | null>(null);
  const [estimando, setEstimando] = useState(false);
  const [cargandoPrevia, setCargandoPrevia] = useState(false);
  const [aceptaCoste, setAceptaCoste] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [nueva, setNueva] = useState<{ nombre: string; sql: string } | null>(null);
  const [creando, setCreando] = useState(false);
  const turno = useRef(0);
  const conCoste = lecturaConCoste(conexion);
  const elegido = (o: ObjetoDatos) => p.seleccion.some(s => s.clave === claveSeleccion(conexion.id, o));

  useEffect(() => {
    let vigente = true;
    api.objetos(conexion.id).then(l => {
      if (!vigente) return;
      setObjetos(l);
      // Con un solo objeto (un CSV, una consulta) no hay nada que elegir: entra en lo elegido y queda a la vista.
      if (l.length === 1) { p.anadir(seleccionDe(conexion, l[0])); ver(l[0]); }
    }).catch(e => { if (vigente) { setError(msj(e)); setObjetos([]); } });
    return () => { vigente = false; };
  }, [conexion.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Si la lectura cuesta dinero, al pulsar un objeto no se lee nada: hay que pedirlo. */
  function ver(o: ObjetoDatos) {
    turno.current++;
    setNueva(null); setVisto(o); setPrevia(null); setError(""); setCargandoPrevia(false);
    setEstimacion(null); setEstimando(false);
    if (!conCoste) leerPrevia(o);
  }

  async function estimarPrevia(o: ObjetoDatos) {
    const mio = ++turno.current;
    setEstimando(true);
    setError("");
    try {
      const estimada = await api.estimarOrigen(conexion.id, o, FILAS);
      if (mio === turno.current) setEstimacion(estimada);
    } catch (x) {
      if (mio === turno.current) setError(msj(x));
    } finally {
      if (mio === turno.current) setEstimando(false);
    }
  }

  async function leerPrevia(o: ObjetoDatos) {
    const mio = ++turno.current;
    setCargandoPrevia(true); setError("");
    try {
      const columnas = await api.columnas(conexion.id, o);
      p.alColumnas(claveSeleccion(conexion.id, o), columnas.map(c => c.nombre));
      if (mio === turno.current) setPrevia({ columnas, datos: null });
      const datos = await api.vistaPrevia(conexion.id, o, FILAS);
      if (mio === turno.current) setPrevia({ columnas, datos });
    } catch (x) { if (mio === turno.current) setError(msj(x)); }
    if (mio === turno.current) setCargandoPrevia(false);
  }

  async function crearConsulta(e: React.FormEvent) {
    e.preventDefault();
    if (!nueva) return;
    const nombreTabla = nueva.nombre.trim() || "Consulta";
    if (!nueva.sql.trim()) { setError("Escribe la instrucción SQL."); return; }
    setCreando(true); setError("");
    try {
      const nombre = nombreUnico(`${conexion.nombre} · ${nombreTabla}`, p.conexiones.map(c => c.nombre), 80);
      const creada = await api.crearConsulta(conexion.id, { nombre, consulta: nueva.sql });
      if (creada.estado === "Pendiente") setAviso("Consulta enviada a aprobación. Podrás cargarla cuando se apruebe.");
      else await p.alOtraConsulta(creada, nombreTabla);
      setNueva(null);
    } catch (x) { setError(msj(x)); }
    setCreando(false);
  }

  async function cargar() {
    setCargando(true); setError("");
    try {
      await p.alCargar();
    } catch (x) { setError(msj(x)); setCargando(false); }
  }

  const visibles = (objetos ?? []).filter(o => nombreCompleto(o).toLowerCase().includes(buscar.toLowerCase()));
  const consultas = p.seleccion.filter(s => s.objeto.tipo === "consulta").length;
  const costeEnLoElegido = p.seleccion.some(s => lecturaConCoste(s.conexion));
  const vistoEsConsulta = visto?.tipo === "consulta";

  return (
    <div className="navegador">
      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {error && <div className="aviso error" role="alert">{error.split("\n").map((l, i) => <div key={i}>{l}</div>)}</div>}
      <div className="navegador-cuerpo">
        <div className="navegador-lista">
          <input aria-label="Buscar tablas u hojas" placeholder={objetos ? `Buscar entre ${objetos.length}…` : "Buscar…"} value={buscar} onChange={e => setBuscar(e.target.value)} />
          <p className="suave navegador-de">{conexion.nombre}</p>
          {objetos === null ? <p className="suave">Leyendo «{conexion.nombre}»…</p> : (
            <ul>
              {visibles.slice(0, MAX_LISTA).map(o => (
                <li key={claveObjeto(o)} className={visto && claveObjeto(visto) === claveObjeto(o) ? "activo" : ""}>
                  <input type="checkbox" aria-label={`Cargar ${nombreCompleto(o)}`} checked={elegido(o)} onChange={() => p.alternar(seleccionDe(conexion, o))} />
                  <button type="button" onClick={() => ver(o)}>{nombreCompleto(o)} <small className="suave">{o.tipo}</small></button>
                </li>
              ))}
            </ul>
          )}
          {objetos?.length === 0 && !error && <p className="suave">La conexión no tiene tablas ni hojas.</p>}
          {visibles.length > MAX_LISTA && <p className="suave">Se muestran {MAX_LISTA} de {visibles.length}: afina la búsqueda.</p>}
          <div className="navegador-acciones">
            {admiteConsulta(conexion) && (
              <button type="button" className="btn compacto" aria-pressed={!!nueva} onClick={() => { setError(""); setNueva(nueva ? null : { nombre: `Consulta ${consultas + 1}`, sql: "" }); }}>
                + Otra consulta SQL
              </button>
            )}
            <button type="button" className="btn compacto" onClick={p.alMasDatos}>+ Datos de otro origen</button>
          </div>
        </div>

        <div className="navegador-previa">
          {nueva ? (
            <form className="form-consulta" onSubmit={crearConsulta}>
              <h3>Otra consulta SQL sobre «{conexion.nombre}»</h3>
              <div className="campo">
                <label htmlFor="nc-nombre">Nombre de la tabla en el modelo</label>
                <input id="nc-nombre" value={nueva.nombre} maxLength={60} onChange={e => setNueva({ ...nueva, nombre: e.target.value })} />
              </div>
              <div className="campo">
                <label htmlFor="nc-sql">Instrucción SQL</label>
                <textarea id="nc-sql" className="codigo-sql" rows={7} maxLength={8000} spellCheck={false} value={nueva.sql}
                  placeholder={conCoste ? "SELECT fecha, agente, COUNT(*) AS llamadas\nFROM `proyecto.dataset.tabla`\nGROUP BY fecha, agente" : "SELECT Fecha, Agente, Llamadas\nFROM dbo.Llamadas"}
                  onChange={e => setNueva({ ...nueva, sql: e.target.value })} />
                <small className="suave">
                  Solo lectura: una sola instrucción SELECT o WITH, sin comentarios. Usa los mismos datos de acceso que esta conexión.
                  {conexion.entorno ? " Sobre un origen del equipo solo la puede añadir un administrador." : ""}
                  {conCoste ? " BigQuery factura lo que lea la consulta: pedir solo las columnas necesarias la abarata." : ""}
                </small>
              </div>
              <div className="form-consulta-pie">
                <button type="button" className="btn" onClick={() => setNueva(null)} disabled={creando}>Cancelar</button>
                <button className="btn principal" disabled={creando}>{creando ? "Añadiendo…" : "Añadir a lo elegido"}</button>
              </div>
            </form>
          ) : (
            <>
              {!visto && <p className="suave">Pulsa un nombre para ver sus primeras filas y marca las casillas de lo que quieras cargar.</p>}
              {visto && <h3>{vistoEsConsulta ? `Consulta SQL · ${conexion.nombre}` : nombreCompleto(visto)}</h3>}
              {visto && vistoEsConsulta && conexion.parametros.consulta && <pre className="consulta-vista">{conexion.parametros.consulta}</pre>}
              {visto && conCoste && !previa && !cargandoPrevia && (
                <div className="aviso atencion">
                  {conexion.tipo === "BigQuery"
                    ? <>
                        {estimacion ? <p role="status">{textoEstimacion(estimacion)}</p>
                          : <p>Estima los bytes antes de ejecutar la vista previa.</p>}
                        {estimacion && !estimacion.dentroDelLimite && <p>El presupuesto se supera. Reduce el periodo o ajusta el límite de la conexión.</p>}
                        {!estimacion && <button type="button" className="btn" disabled={estimando} onClick={() => estimarPrevia(visto)}>
                          {estimando ? "Estimando…" : "Estimar bytes"}</button>}
                        {estimacion?.dentroDelLimite && <button type="button" className="btn" onClick={() => leerPrevia(visto)}>Ejecutar vista previa</button>}
                      </>
                    : <>
                        <p>El DSN ODBC no ofrece estimación de bytes. BigQuery puede facturar esta vista previa.</p>
                        <button type="button" className="btn" onClick={() => leerPrevia(visto)}>Ver vista previa</button>
                      </>}
                </div>
              )}
              {cargandoPrevia && <p className="suave">Cargando la vista previa…</p>}
              {previa?.datos ? (
                <>
                  <p className="suave">{previa.columnas.length} campos · primeras {previa.datos.filas.length} filas{previa.datos.truncado ? " (hay más)" : ""}</p>
                  <div className="tabla-scroll">
                    <table className="datos">
                      <thead><tr>{previa.datos.columnas.map(c => <th key={c.nombre} title={c.tipoDato}>{c.nombre}</th>)}</tr></thead>
                      <tbody>{previa.datos.filas.map((f, i) => (
                        <tr key={i}>{f.map((x, j) => <td key={j}>{x === null ? <span className="suave">∅</span> : String(x)}</td>)}</tr>
                      ))}</tbody>
                    </table>
                  </div>
                </>
              ) : previa && <ul className="lista-plana">{previa.columnas.map(c => <li key={c.nombre}>{c.nombre} <span className="suave">{c.tipoDato}</span></li>)}</ul>}
            </>
          )}
        </div>
      </div>

      <LoElegido seleccion={p.seleccion} columnas={p.columnas} quitar={p.quitar} renombrar={p.renombrar} />

      {costeEnLoElegido && p.seleccion.length > 0 && (
        <label className="casilla aviso atencion">
          <input type="checkbox" checked={aceptaCoste} onChange={e => setAceptaCoste(e.target.checked)} />
          Entiendo que cargar ejecuta en BigQuery lo elegido (las consultas tal cual y <code>SELECT *</code> en las tablas) y que BigQuery lo factura, ahora y en cada actualización.
        </label>
      )}
      <div className="asistente-pie">
        <button type="button" className="btn" onClick={p.alVolver} disabled={cargando}>← Atrás</button>
        <span className="suave">{p.seleccion.length === 0 ? "Nada elegido" : `${p.seleccion.length} para cargar`}</span>
        <button type="button" className="btn principal" onClick={cargar} disabled={cargando || p.seleccion.length === 0 || (costeEnLoElegido && !aceptaCoste)}>
          {cargando ? "Cargando…" : "Cargar"}
        </button>
      </div>
    </div>
  );
}

/** Lo que se va a cargar, como tarjetas de tabla (igual que en «Relaciones»), con las columnas que se llaman igual resaltadas. */
function LoElegido({ seleccion, columnas, quitar, renombrar }: Pick<Props, "seleccion" | "columnas" | "quitar" | "renombrar">) {
  if (seleccion.length === 0) {
    return <section className="lo-elegido vacio"><p className="suave">Marca tablas, hojas o consultas: aparecerán aquí, con las relaciones que se ven entre ellas.</p></section>;
  }
  // Se calcula por clave (dos tablas pueden llamarse igual); se muestra con su nombre.
  const rels = relacionesPosibles(seleccion.map(s => ({ nombre: s.clave, columnas: columnas[s.clave] ?? [] })));
  const nombreDe = (clave: string) => seleccion.find(s => s.clave === clave)?.nombre ?? "";
  const enlazadas = (clave: string) => new Set(rels.flatMap(r => [r.a === clave ? r.columnaA : null, r.b === clave ? r.columnaB : null]).filter((c): c is string => !!c));
  const sinColumnas = seleccion.filter(s => columnas[s.clave] === undefined);

  return (
    <section className="lo-elegido" aria-label="Lo que vas a cargar">
      <h3>Lo que vas a cargar ({seleccion.length})</h3>
      <div className="tablas-elegidas">
        {seleccion.map(s => {
          const cols = columnas[s.clave];
          const enl = enlazadas(s.clave);
          const orden = cols ? [...cols].sort((a, b) => Number(enl.has(b)) - Number(enl.has(a))) : [];
          return (
            <article key={s.clave} className="tabla-elegida">
              <header>
                <input value={s.nombre} maxLength={64} aria-label={`Nombre en el modelo de ${s.nombre}`} title="Nombre de la tabla en el modelo: se puede cambiar"
                  onChange={e => renombrar(s.clave, e.target.value)} />
                <button type="button" aria-label={`Quitar ${s.nombre}`} onClick={() => quitar(s.clave)}>✕</button>
              </header>
              <small className="suave tabla-elegida-origen">
                {s.conexion.nombre}{s.objeto.tipo === "consulta" ? " · consulta SQL" : ` · ${nombreCompleto(s.objeto)}`}
              </small>
              {cols === undefined
                ? <p className="suave">{lecturaConCoste(s.conexion) && s.objeto.tipo === "consulta" ? "Abre su vista previa para ver las columnas." : "Leyendo columnas…"}</p>
                : cols.length === 0 ? <p className="suave">Sin columnas a la vista.</p>
                : (
                  <ul>
                    {orden.slice(0, COLUMNAS_TARJETA).map(c => (
                      <li key={c} className={enl.has(c) ? "enlazada" : undefined}>{c}{enl.has(c) && <span aria-label=" (columna común)"> ⇄</span>}</li>
                    ))}
                    {cols.length > COLUMNAS_TARJETA && <li className="suave">+ {cols.length - COLUMNAS_TARJETA} columnas más</li>}
                  </ul>
                )}
            </article>
          );
        })}
      </div>
      {seleccion.length > 1 && (rels.length > 0 ? (
        <div className="relaciones-posibles">
          <h4>Relaciones posibles ({rels.length})</h4>
          <ul>{rels.map(r => (
            <li key={`${r.a}|${r.columnaA}|${r.b}`}><b>{nombreDe(r.a)}</b> [{r.columnaA}] ⇄ <b>{nombreDe(r.b)}</b> [{r.columnaB}]</li>
          ))}</ul>
          <small className="suave">Columnas que se llaman igual. Al cargar se abre «Relaciones»: allí las unes y se comprueba con los datos cuál es el lado «uno».</small>
        </div>
      ) : sinColumnas.length === 0 && (
        <p className="suave relaciones-posibles">No hay columnas con el mismo nombre: podrás unir las tablas a mano en «Relaciones».</p>
      ))}
    </section>
  );
}
