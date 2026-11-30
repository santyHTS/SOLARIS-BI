import { useEffect, useState } from "react";
import { api, type Conexion, type ResultadoPrueba, type TipoConector } from "./api";
import { CamposConexion } from "./CamposConexion";
import { valoresAutocompletados } from "./editor/origenes";
import { Explorador } from "./Explorador";
import { OrigenesEquipo } from "./OrigenesEquipo";
import { PendientesOrigenes } from "./PendientesOrigenes";
import { EditorSqlEquipo } from "./EditorSqlEquipo";
import { LimitesConexion } from "./LimitesConexion";

type Props = { puedeEditar: boolean; puedeRevisar: boolean; esAdmin: boolean };
const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

export function Conexiones({ puedeEditar, puedeRevisar, esAdmin }: Props) {
  const [tipos, setTipos] = useState<TipoConector[]>([]);
  const [lista, setLista] = useState<Conexion[]>([]);
  const [editando, setEditando] = useState<{ conexion?: Conexion; tipo: string } | null>(null);
  const [ajustandoLimites, setAjustandoLimites] = useState<Conexion | null>(null);
  const [editandoSql, setEditandoSql] = useState<Conexion | null>(null);
  const [restaurando, setRestaurando] = useState<number | null>(null);
  const [aviso, setAviso] = useState("");
  const [explorando, setExplorando] = useState<Conexion | null>(null);
  const [error, setError] = useState("");

  const [revisionVisible, setRevisionVisible] = useState(false);
  const cargar = () => api.conexiones(puedeEditar || puedeRevisar).then(setLista).catch(e => setError(msj(e)));
  useEffect(() => { api.tiposConector().then(setTipos).catch(e => setError(msj(e))); cargar(); }, []);

  const nombreTipo = (t: string) => tipos.find(x => x.tipo === t)?.nombre ?? t;

  async function restaurar(c: Conexion) {
    if (c.revision == null) return;
    setRestaurando(c.id);
    setAviso("");
    setError("");
    try {
      const r = await api.restaurarSqlEquipo(c.id, c.revision);
      setAviso(r.estado === "Aprobado" ? "SQL anterior restaurado." : "SQL anterior enviado a aprobación.");
      await cargar();
    } catch (x) { setError(msj(x)); }
    finally { setRestaurando(null); }
  }

  async function retirar(c: Conexion) {
    if (c.revision == null || !confirm("¿Retirar «" + c.nombre + "»? Ya no se podrá usar para actualizar datos.")) return;
    try {
      await api.revisarOrigen(c.id, c.revision, "retirar");
      if (explorando?.id === c.id) setExplorando(null);
      await cargar();
    } catch (x) { setError(msj(x)); }
  }

  return (
    <div className="cuerpo">
      <h1>Conexiones</h1>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {aviso && <p className="aviso" role="status">{aviso}</p>}

      {puedeRevisar && <nav className="etiquetas" aria-label="Gestión de orígenes">
        <button className="btn" aria-pressed={!revisionVisible} onClick={() => setRevisionVisible(false)}>Conexiones guardadas</button>
        <button className="btn" aria-pressed={revisionVisible} onClick={() => setRevisionVisible(true)}>Pendientes de aprobar</button>
      </nav>}
      {revisionVisible ? <PendientesOrigenes alRevisar={cargar} /> : <>

      {puedeEditar && !editando && (
        <div className="seccion">
          <h2>Nueva conexión</h2>
          <div className="etiquetas">
            {tipos.map(t => (
              <button key={t.tipo} className="btn" onClick={() => setEditando({ tipo: t.tipo })}>{t.nombre}</button>
            ))}
          </div>
        </div>
      )}

      {ajustandoLimites && <LimitesConexion conexion={ajustandoLimites} alCancelar={() => setAjustandoLimites(null)}
        alGuardar={estado => {
          setAjustandoLimites(null);
          setAviso(estado === "Aprobado" ? "Límites actualizados." : "Límites enviados a aprobación.");
          void cargar();
        }} />}
      {editandoSql && <EditorSqlEquipo conexion={editandoSql} alCancelar={() => setEditandoSql(null)}
        alGuardar={estado => {
          setEditandoSql(null);
          setAviso(estado === "Aprobado" ? "SQL actualizado." : "SQL enviado a aprobación.");
          void cargar();
        }} />}

      {editando && (
        <Formulario
          tipos={tipos} inicial={editando} lista={lista}
          alCerrar={() => setEditando(null)}
          alGuardar={() => { setEditando(null); cargar(); }}
        />
      )}

      <div className="seccion tarjeta">
        <h2>Conexiones guardadas</h2>
        {lista.length ? (
          <table className="datos">
            <thead><tr><th>Nombre</th><th>Tipo</th><th>Estado</th><th>Secretos</th><th></th></tr></thead>
            <tbody>{lista.map(c => (
              <tr key={c.id}>
                <td>{c.nombre}</td><td>{nombreTipo(c.tipo)}</td>
                <td><span className="suave">{c.autoaprobadaEnLocal ? "Auto-aprobado en local" : c.estado}</span>
                  {c.estado !== "Aprobado" && c.tieneVersionAprobada && <div>Versión anterior en uso</div>}
                  {c.motivoRechazo && <div>{c.motivoRechazo}</div>}
                </td>
                <td>{c.entorno ? (c.parametros.consulta ? "Variables de entorno · consulta SQL" : "Variables de entorno") : c.secretosGuardados.length ? "Guardados (cifrados)" : "—"}</td>
                <td className="acciones-fila">
                  {/* El botón de SQL del equipo solo abre la instrucción, sin datos de conexión. */}
                  {c.tieneVersionAprobada && (puedeEditar || !c.entorno) && <button className="btn" onClick={() => setExplorando(c)}>Explorar</button>}{" "}
                  {puedeEditar && !c.entorno && c.estado !== "Retirado" && <button className="btn" onClick={() => { setEditandoSql(null); setAjustandoLimites(null); setEditando({ conexion: c, tipo: c.tipo }); }}>Editar</button>}{" "}
                  {esAdmin && c.entorno && !c.esOrigenBaseEquipo && c.estado !== "Retirado" && tipos.some(t => t.tipo === c.tipo && t.campos.some(campo => campo.clave === "consulta")) &&
                    <button className="btn" onClick={() => { setEditando(null); setAjustandoLimites(null); setEditandoSql(c); }}>Editar SQL</button>}{" "}
                  {puedeEditar && (!c.entorno || esAdmin) && c.estado !== "Retirado" &&
                    <button className="btn" onClick={() => { setEditando(null); setEditandoSql(null); setAjustandoLimites(c); }}>Límites de consulta</button>}{" "}
                  {esAdmin && !c.esOrigenBaseEquipo && c.puedeRestaurarSqlEquipo &&
                    <button className="btn" disabled={restaurando !== null} onClick={() => restaurar(c)}>Restaurar SQL anterior</button>}{" "}
                  {/* El conector base del equipo se administra en sus variables. */}
                  {puedeRevisar && c.estado !== "Retirado" && !c.esOrigenBaseEquipo && <button className="btn" onClick={() => retirar(c)}>Retirar</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="suave">Todavía no hay conexiones.</p>}
      </div>

      {puedeEditar && <OrigenesEquipo conexiones={lista} />}

      {explorando && <Explorador conexion={explorando} alCerrar={() => setExplorando(null)} />}
      </>}
    </div>
  );
}

type PropsForm = {
  tipos: TipoConector[];
  inicial: { conexion?: Conexion; tipo: string };
  /** Conexiones guardadas: una nueva copia los datos (no las contraseñas) de la más reciente del mismo tipo. */
  lista: Conexion[];
  alCerrar: () => void; alGuardar: () => void;
};

function Formulario({ tipos, inicial, lista, alCerrar, alGuardar }: PropsForm) {
  const tipo = tipos.find(t => t.tipo === inicial.tipo);
  const c = inicial.conexion;
  const [copiadaDe] = useState(() => (c ? undefined : lista.filter(x => x.tipo === inicial.tipo && !x.entorno).sort((a, b) => b.id - a.id)[0]));
  const [nombre, setNombre] = useState(c?.nombre ?? "");
  const [valores, setValores] = useState<Record<string, string>>(() => {
    if (!tipo) return {};
    if (!c) return valoresAutocompletados(tipo, { tipo: tipo.tipo, iniciales: {}, fijos: {}, avanzados: [], credenciales: [] }, copiadaDe ? [copiadaDe] : []);
    const v: Record<string, string> = {};
    tipo.campos.filter(f => !f.secreto).forEach(f => { v[f.clave] = c.parametros[f.clave] ?? f.porDefecto ?? ""; });
    return v;
  });
  const [secretos, setSecretos] = useState<Record<string, string>>({});
  const [prueba, setPrueba] = useState<ResultadoPrueba | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  if (!tipo) return null;

  const datos = () => ({ tipo: tipo.tipo, parametros: valores, secretos });

  async function probar() {
    if (!c) return;
    setError(""); setPrueba(null); setOcupado(true);
    try { setPrueba(await api.probarConexion(c.id)); } catch (x) { setError(msj(x)); }
    setOcupado(false);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setError(""); setOcupado(true);
    try {
      const d = { nombre, ...datos() };
      if (c) {
        if (c.revision == null) throw new Error("Vuelve a abrir la conexión para cargar su revisión.");
        await api.editarConexion(c.id, d, c.revision);
      } else await api.crearConexion(d);
      alGuardar();
    } catch (x) { setError(msj(x)); }
    setOcupado(false);
  }

  return (
    <form className="seccion tarjeta" onSubmit={guardar}>
      <h2>{c ? "Editar" : "Nueva"} conexión · {tipo.nombre}</h2>
      {tipo.limitaciones && <div className="aviso atencion">{tipo.limitaciones}</div>}
      {error && <div className="aviso error" role="alert">{error}</div>}
      {copiadaDe && (
        <p className="suave">Datos copiados de «{copiadaDe.nombre}». {tipo.campos.some(f => f.secreto) ? "Las contraseñas no se copian." : ""}</p>
      )}
      <div className="campo">
        <label htmlFor="cx-nombre">Nombre de la conexión</label>
        <input id="cx-nombre" value={nombre} onChange={e => setNombre(e.target.value)} required minLength={2} maxLength={80} />
      </div>

      <CamposConexion tipo={tipo.tipo} campos={tipo.campos} valores={valores} cambiarValores={setValores}
        secretos={secretos} cambiarSecretos={setSecretos} guardados={!!c?.secretosGuardados.length} alError={setError} />

      {prueba && (
        <div className={`aviso ${prueba.ok ? "ok" : "error"}`} role="status">
          {prueba.mensaje} {prueba.version ? `(${prueba.version})` : ""} · {prueba.milisegundos} ms
        </div>
      )}
        {c && (c.estado === "Aprobado" || c.estado === "Pendiente") &&
          <button className="btn" type="button" disabled={ocupado} onClick={probar}>Probar versión guardada</button>}
      <button className="btn principal" disabled={ocupado}>Guardar</button>{" "}
      <button type="button" className="btn" onClick={alCerrar}>Cancelar</button>
    </form>
  );
}
