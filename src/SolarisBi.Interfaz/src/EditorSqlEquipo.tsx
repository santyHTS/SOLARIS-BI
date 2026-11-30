import { useState, type FormEvent } from "react";
import { api, type Conexion, type EstadoOrigen } from "./api";

type Props = { conexion: Conexion; alGuardar: (estado: EstadoOrigen) => void; alCancelar: () => void };

export function EditorSqlEquipo({ conexion, alGuardar, alCancelar }: Props) {
  const [sql, setSql] = useState(conexion.parametros.consulta ?? "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (conexion.revision == null) { setError("Vuelve a abrir el origen para cargar su revisión."); return; }
    setGuardando(true);
    try { alGuardar((await api.editarSqlEquipo(conexion.id, conexion.revision, sql)).estado); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar el SQL."); }
    finally { setGuardando(false); }
  }

  return <form className="seccion tarjeta" onSubmit={guardar}>
    <h2>Editar SQL de {conexion.nombre}</h2>
    {error && <p className="aviso error" role="alert">{error}</p>}
    <label htmlFor="sql-equipo">Instrucción SQL de solo lectura</label>
    <textarea id="sql-equipo" rows={8} maxLength={8000} value={sql} onChange={e => setSql(e.target.value)} />
    <p className="suave">Deja la instrucción vacía para volver al catálogo de tablas del equipo.</p>
    <button type="submit" className="btn" disabled={guardando}>Guardar SQL</button>
    <button type="button" className="btn" disabled={guardando} onClick={alCancelar}>Cancelar</button>
  </form>;
}
