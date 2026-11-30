import { useEffect, useState } from "react";
import { api, textoEstimacion, type EstimacionOrigen, type ComparacionSqlEquipo, type Conexion, type VistaPrevia } from "./api";
import { diffSqlEquipo } from "./diffSqlEquipo";

export function PendientesOrigenes({ alRevisar }: { alRevisar: () => Promise<void> }) {
  const [lista, setLista] = useState<Conexion[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [muestra, setMuestra] = useState<{ id: number; datos: VistaPrevia } | null>(null);
  const [estimada, setEstimada] = useState<{ id: number; datos: EstimacionOrigen } | null>(null);
  const [comparacion, setComparacion] = useState<{ id: number; datos: ComparacionSqlEquipo } | null>(null);
  const [rechazo, setRechazo] = useState<{ id: number; motivo: string } | null>(null);

  async function operar(accion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    try { await accion(); }
    catch (e) { setError(e instanceof Error ? e.message : "No fue posible revisar el origen."); }
    finally { setOcupado(false); }
  }

  const cargar = async () => {
    const pendientes = await api.pendientes();
    setMuestra(null);
    setComparacion(null);
    setEstimada(null);
    setRechazo(null);
    setLista(pendientes);
  };
  useEffect(() => { void operar(cargar); }, []);

  function resolver(c: Conexion, decision: "aprobar" | "rechazar", motivo?: string) {
    if (c.revision == null) return;
    const revision = c.revision;
    void operar(async () => {
      await api.revisarOrigen(c.id, revision, decision, motivo);
      setRechazo(null);
      setMuestra(null);
      await cargar();
      await alRevisar();
    });
  }

  return <section className="seccion tarjeta" aria-label="Pendientes de aprobar" aria-busy={ocupado}>
    <h2>Pendientes de aprobar</h2>
    <button type="button" className="btn" disabled={ocupado} onClick={() => operar(cargar)}>Actualizar lista</button>
    {error && <p className="aviso error" role="alert">{error}</p>}
    {!ocupado && !lista.length && <p className="suave">No hay propuestas pendientes.</p>}
    {lista.map(c => <article className="seccion" key={c.id}>
      <h3>{c.nombre} <span className="suave">· {c.tipo}</span></h3>
      {c.tieneVersionAprobada && <p className="suave">La versión anterior sigue en uso.</p>}
      {!c.entorno && c.parametros.consulta && <pre>{c.parametros.consulta}</pre>}
      {comparacion?.id === c.id && <section aria-label="Diferencias del SQL">
        <p>Revisión {comparacion.datos.revision}
          {comparacion.datos.autor && " · " + comparacion.datos.autor}
          {comparacion.datos.fechaEdicionUtc && " · " + new Date(comparacion.datos.fechaEdicionUtc).toLocaleString("es-ES")}</p>
        <p className="suave">− SQL aprobado · + SQL propuesto</p>
        <pre>{diffSqlEquipo(comparacion.datos.aprobado, comparacion.datos.propuesto) || "Sin diferencias de SQL."}</pre>
      </section>}
      <div className="etiquetas">
        {c.entorno && <button type="button" className="btn" disabled={ocupado} onClick={() => {
          if (c.revision == null) return;
          const revision = c.revision;
          void operar(async () => {
            setComparacion(null);
            setComparacion({ id: c.id, datos: await api.compararSqlEquipo(c.id, revision) });
          });
        }}>Comparar SQL</button>}
        {c.tipo === "BigQuery" && estimada?.id !== c.id && (
          <button type="button" className="btn" disabled={ocupado} onClick={() => {
            if (c.revision == null) return;
            const revision = c.revision;
            void operar(async () => setEstimada({ id: c.id, datos: await api.estimarPendiente(c.id, revision) }));
          }}>Estimar bytes</button>
        )}
        <button type="button" className="btn" disabled={ocupado ||
          (c.tipo === "BigQuery" && (estimada?.id !== c.id || !estimada.datos.dentroDelLimite))} onClick={() => {
          if (c.revision == null) return;
          const revision = c.revision;
          void operar(async () => { setMuestra(null); setMuestra({ id: c.id, datos: await api.vistaPreviaPendiente(c.id, revision) }); });
        }}>Vista previa</button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => resolver(c, "aprobar")}>Aprobar</button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => setRechazo({ id: c.id, motivo: "" })}>Rechazar</button>
      </div>
      {estimada?.id === c.id && <p className="aviso" role="status">{textoEstimacion(estimada.datos)}</p>}
      {rechazo?.id === c.id && <form onSubmit={e => { e.preventDefault(); resolver(c, "rechazar", rechazo.motivo); }}>
        <label>Motivo del rechazo <textarea value={rechazo.motivo} required minLength={4} maxLength={500}
          onChange={e => setRechazo({ id: c.id, motivo: e.target.value })} /></label>
        <button type="submit" className="btn" disabled={ocupado}>Confirmar rechazo</button>
        <button type="button" className="btn" onClick={() => setRechazo(null)}>Cancelar</button>
      </form>}
      {muestra?.id === c.id && <table className="datos">
        <caption>Vista previa de hasta 20 filas</caption>
        <thead><tr>{muestra.datos.columnas.map((col, i) => <th key={i} scope="col">{col.nombre}</th>)}</tr></thead>
        <tbody>{muestra.datos.filas.map((fila, i) => <tr key={i}>{fila.map((v, j) => <td key={j}>{String(v ?? "")}</td>)}</tr>)}</tbody>
      </table>}
    </article>)}
  </section>;
}
