import { useState, type FormEvent } from "react";
import { api, type Conexion, type EstadoOrigen, type LimitesConsulta } from "./api";

export const limitesIniciales: LimitesConsulta = {
  tiempoSegundos: 120, filasMaximas: 5_000_000, bytesMaximos: 1_073_741_824, campoPeriodo: null, diasPeriodo: null,
};

type Props = { conexion: Conexion; alGuardar: (estado: EstadoOrigen) => void; alCancelar: () => void };

export function LimitesConexion({ conexion, alGuardar, alCancelar }: Props) {
  const [l, setLimites] = useState(conexion.limites ?? limitesIniciales);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const bigQueryApi = conexion.tipo === "BigQuery";
  const bigQueryOdbc = conexion.tipo === "Odbc" && conexion.parametros.dialecto === "bigquery";

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (conexion.revision == null) { setError("Vuelve a abrir el origen para cargar su revisión."); return; }
    setOcupado(true);
    try { alGuardar((await api.ajustarLimites(conexion.id, conexion.revision, l)).estado); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudieron guardar los límites."); }
    finally { setOcupado(false); }
  }

  return <form className="seccion tarjeta" onSubmit={guardar}>
    <h2>Límites de consulta · {conexion.nombre}</h2>
    {error && <p className="aviso error" role="alert">{error}</p>}
    <div className="campo"><label>Tiempo máximo en segundos
      <input type="number" required min={1} max={3600} value={l.tiempoSegundos || ""}
        onChange={e => setLimites({ ...l, tiempoSegundos: e.target.valueAsNumber || 0 })} /></label></div>
    <div className="campo"><label>Filas máximas por lectura
      <input type="number" required min={1} max={5000000} value={l.filasMaximas || ""}
        onChange={e => setLimites({ ...l, filasMaximas: e.target.valueAsNumber || 0 })} /></label></div>
    {bigQueryApi && <div className="campo"><label>Presupuesto máximo por consulta en bytes
      <input type="number" required min={10485760} max={1099511627776} value={l.bytesMaximos || ""}
        onChange={e => setLimites({ ...l, bytesMaximos: e.target.valueAsNumber || 0 })} /></label>
      <small className="suave">El presupuesto se aplica al trabajo de BigQuery. El coste depende de las condiciones del proyecto.</small></div>}
    {(bigQueryApi || bigQueryOdbc) && <>
      <div className="campo"><label>Columna de fecha del periodo
        <input value={l.campoPeriodo ?? ""} maxLength={128} onChange={e => setLimites({ ...l, campoPeriodo: e.target.value.trim() || null })} /></label></div>
      <div className="campo"><label>Días del periodo, incluido hoy
        <input type="number" min={1} max={366} value={l.diasPeriodo ?? ""}
          onChange={e => setLimites({ ...l, diasPeriodo: e.target.valueAsNumber || null })} /></label></div>
      <small className="suave">{bigQueryApi
        ? "Las tablas grandes o sin tamaño verificable necesitan un periodo."
        : "El DSN no estima bytes. Se exige un periodo antes de leer."} Las fechas usan UTC.</small>
    </>}
    <div className="acciones-fila">
      <button type="submit" className="btn" disabled={ocupado}>Guardar límites</button>
      <button type="button" className="btn" disabled={ocupado} onClick={alCancelar}>Cancelar</button>
    </div>
  </form>;
}
