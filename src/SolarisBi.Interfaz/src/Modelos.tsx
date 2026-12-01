import { useEffect, useState } from "react";
import { api, type ModeloResumen } from "./api";
import { EditorModelo, type Contexto } from "./EditorModelo";
import type { VistaEditor } from "./editor/BarraEditor";

type Props = {
  /** Si puede crear modelos en el espacio; lo que puede hacer en cada uno lo dice su acceso («rol»). */
  puedeEditar: boolean; abrirAlEntrar?: number | null; alContexto: (c: Contexto) => void;
  /** Pestaña con la que se abre el modelo que llega en «abrirAlEntrar». */
  vistaAlEntrar?: VistaEditor;
};
const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
export const fechaHora = (s?: string | null) => (s ? new Date(s.endsWith("Z") ? s : s + "Z").toLocaleString("es-ES") : "—");

export function Modelos({ puedeEditar, abrirAlEntrar, alContexto, vistaAlEntrar }: Props) {
  const [lista, setLista] = useState<ModeloResumen[]>([]);
  const [abierto, setAbierto] = useState<number | null>(abrirAlEntrar ?? null);
  // Solo el modelo con el que se entró se abre en esa pestaña; los demás, en el informe.
  const [entrada, setEntrada] = useState(abrirAlEntrar ?? null);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState("");

  const cargar = () => api.modelos().then(setLista).catch(e => setError(msj(e)));
  useEffect(() => { cargar(); }, []);

  async function crear(e: React.FormEvent) {
    e.preventDefault(); setError("");
    try { const m = await api.crearModelo(nombre); setNombre(""); await cargar(); setAbierto(m.id); }
    catch (x) { setError(msj(x)); }
  }
  async function actualizar(id: number) {
    setError("");
    try { if (await api.actualizarModelo(id)) setAbierto(id); } catch (x) { setError(msj(x)); }
  }
  async function borrar(m: ModeloResumen) {
    if (!confirm(`¿Borrar el modelo «${m.nombre}»? No se puede deshacer.`)) return;
    try { await api.borrarModelo(m.id); if (abierto === m.id) setAbierto(null); cargar(); } catch (x) { setError(msj(x)); }
  }

  if (abierto !== null)
    return <EditorModelo id={abierto} puedeEditar={puedeEditar} alContexto={alContexto} alCerrar={() => { setAbierto(null); setEntrada(null); cargar(); }}
      vistaInicial={abierto === entrada ? vistaAlEntrar : undefined} />;

  return (
    <div className="cuerpo">
      <h1>Modelos de datos</h1>
      <p className="suave">Un modelo une tablas de varias conexiones, las transforma, las relaciona y define las medidas que usarán los tableros.</p>
      {error && <div className="aviso error" role="alert">{error}</div>}

      {puedeEditar && (
        <form className="tarjeta" onSubmit={crear}>
          <div className="campo">
            <label htmlFor="mod-nombre">Nombre del modelo nuevo</label>
            <input id="mod-nombre" value={nombre} onChange={e => setNombre(e.target.value)} required minLength={2} maxLength={80} />
          </div>
          <button className="btn principal">Crear modelo</button>
        </form>
      )}

      <div className="seccion tarjeta">
        <h2>Modelos</h2>
        {lista.length ? (
          <table className="datos">
            <thead><tr><th>Nombre</th><th>Tu acceso</th><th>Datos</th><th>Última actualización</th><th>Tablas</th><th>Medidas</th><th></th></tr></thead>
            <tbody>{lista.map(m => (
              <tr key={m.id}>
                <td>{m.nombre}</td>
                <td><span className={`chip-acceso acceso-${m.rol.toLowerCase()}`}>{m.rol}</span></td>
                <td>{m.cargado ? "En memoria" : "Sin cargar"}{m.intervaloMinutos ? ` · cada ${m.intervaloMinutos} min` : ""}</td>
                <td>{fechaHora(m.ultimaActualizacion)} <span className={`estado ${m.ultimoEstado}`}>{m.ultimoEstado}</span></td>
                <td>{m.tablas}</td><td>{m.medidas}</td>
                <td className="acciones-fila">
                  <button className="btn" onClick={() => setAbierto(m.id)}>{m.rol === "Lector" ? "Ver" : "Abrir"}</button>{" "}
                  {m.rol !== "Lector" && <button className="btn" onClick={() => actualizar(m.id)}>Actualizar datos</button>}{" "}
                  {m.rol === "Propietario" && <button className="btn" onClick={() => borrar(m)}>Borrar</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="suave">Todavía no hay modelos.</p>}
      </div>
    </div>
  );
}
