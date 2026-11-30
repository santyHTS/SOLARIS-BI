import { useEffect, useState } from "react";
import { api, type ColumnaInfo, type Conexion, type ObjetoDatos, type VistaPrevia } from "./api";
import { lecturaConCoste } from "./editor/origenes";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

/** Explora lo que hay en la conexión: tablas, colecciones u hojas, sus campos y las primeras filas. */
export function Explorador({ conexion, alCerrar }: { conexion: Conexion; alCerrar: () => void }) {
  const [objetos, setObjetos] = useState<ObjetoDatos[] | null>(null);
  const [filtro, setFiltro] = useState("");
  const [sel, setSel] = useState<ObjetoDatos | null>(null);
  const [cols, setCols] = useState<ColumnaInfo[]>([]);
  const [vista, setVista] = useState<VistaPrevia | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setObjetos(null); setSel(null); setError("");
    api.objetos(conexion.id).then(setObjetos).catch(e => { setError(msj(e)); setObjetos([]); });
  }, [conexion.id]);

  // En BigQuery por ODBC, leer filas se factura: solo se hace si la persona lo pide.
  const conCoste = lecturaConCoste(conexion);

  async function elegir(o: ObjetoDatos) {
    setSel(o); setCols([]); setVista(null); setError(""); setCargando(true);
    try {
      setCols(await api.columnas(conexion.id, o));
      if (!conCoste) setVista(await api.vistaPrevia(conexion.id, o, 100));
    } catch (x) { setError(msj(x)); }
    setCargando(false);
  }

  async function verFilas(o: ObjetoDatos) {
    setError(""); setCargando(true);
    try { setVista(await api.vistaPrevia(conexion.id, o, 100)); }
    catch (x) { setError(msj(x)); }
    setCargando(false);
  }

  const visibles = (objetos ?? []).filter(o => `${o.esquema}.${o.nombre}`.toLowerCase().includes(filtro.toLowerCase()));

  return (
    <section className="seccion tarjeta">
      <h2>Explorar · {conexion.nombre} <button className="btn" onClick={alCerrar}>Cerrar</button></h2>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {objetos === null ? <p className="suave">Leyendo la conexión…</p> : (
        <div className="explorador">
          <div>
            <div className="campo">
              <label htmlFor="ex-filtro">Buscar ({objetos.length})</label>
              <input id="ex-filtro" value={filtro} onChange={e => setFiltro(e.target.value)} />
            </div>
            <ul className="lista-objetos">
              {visibles.slice(0, 500).map(o => (
                <li key={`${o.esquema}.${o.nombre}`}>
                  <button className={`objeto ${sel === o ? "activo" : ""}`} onClick={() => elegir(o)}>
                    {o.esquema ? `${o.esquema}.` : ""}{o.nombre} <span className="suave">· {o.tipo}</span>
                  </button>
                </li>
              ))}
            </ul>
            {visibles.length > 500 && <p className="suave">Mostrando 500 de {visibles.length}: afina la búsqueda.</p>}
          </div>
          <div>
            {!sel && <p className="suave">Elige un objeto para ver sus campos y las primeras filas.</p>}
            {sel && cargando && <p className="suave">Cargando…</p>}
            {cols.length > 0 && (
              <>
                <h3>Campos ({cols.length})</h3>
                <table className="datos"><thead><tr><th>Campo</th><th>Tipo</th><th>Nulos</th></tr></thead>
                  <tbody>{cols.map(c => <tr key={c.nombre}><td>{c.nombre}</td><td>{c.tipoDato}</td><td>{c.nulable ? "sí" : "no"}</td></tr>)}</tbody>
                </table>
              </>
            )}
            {sel && conCoste && !vista && !cargando && (
              <div className="aviso atencion">
                Ver filas ejecuta <code>SELECT *</code> y BigQuery factura el escaneo de la tabla.{" "}
                <button type="button" className="btn compacto" onClick={() => verFilas(sel)}>Ver primeras filas con coste</button>
              </div>
            )}
            {vista && (
              <>
                <h3>Primeras filas {vista.truncado ? "(hay más)" : ""}</h3>
                <div className="tabla-scroll">
                  <table className="datos">
                    <thead><tr>{vista.columnas.map(c => <th key={c.nombre}>{c.nombre}</th>)}</tr></thead>
                    <tbody>{vista.filas.map((f, i) => (
                      <tr key={i}>{f.map((v, j) => <td key={j}>{v === null ? <span className="suave">∅</span> : String(v)}</td>)}</tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
