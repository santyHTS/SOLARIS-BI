import { useEffect, useState } from "react";
import { api, type Conexion, type OrigenEquipo, type ResultadoPrueba } from "./api";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

/**
 * Los orígenes que este equipo declara con variables de entorno: cuáles están listos, qué falta y una prueba de cada uno.
 * Nunca se enseña el valor de una variable.
 */
export function OrigenesEquipo({ conexiones, alBorrar }: { conexiones: Conexion[]; alBorrar?: (c: Conexion) => void }) {
  const [origenes, setOrigenes] = useState<OrigenEquipo[]>([]);
  const [pruebas, setPruebas] = useState<Record<string, ResultadoPrueba | "probando">>({});
  const [error, setError] = useState("");

  useEffect(() => { api.origenesEquipo().then(setOrigenes).catch(e => setError(msj(e))); }, []);

  async function probar(clave: string, c: Conexion) {
    setPruebas(p => ({ ...p, [clave]: "probando" }));
    let r: ResultadoPrueba;
    // No se envía ningún parámetro: el servidor usa solo las variables de ese origen.
    try { r = await api.probarConexion(c.id); }
    catch (x) { r = { ok: false, mensaje: msj(x), milisegundos: 0 }; }
    setPruebas(p => ({ ...p, [clave]: r }));
  }

  return (
    <div className="seccion tarjeta">
      <h2>Orígenes de este equipo</h2>
      <p className="suave">
        Salen de las variables de entorno <code>SOLARIS_…</code>. Sus valores se leen al conectar y no se guardan en SOLARIS BI.
        Si cambias una variable, reinicia la aplicación.
      </p>
      {error && <div className="aviso error" role="alert">{error}</div>}
      {origenes.map(o => {
        // El origen en sí, no una consulta SQL guardada sobre él.
        const conexion = conexiones.find(c => c.entorno === o.clave && !c.parametros.consulta);
        const prueba = pruebas[o.clave];
        return (
          <div key={o.clave} className="seccion">
            <h3>{o.nombre}</h3>
            <p>
              {o.listo
                ? conexion ? "Listo." : "Variables completas. Reinicia la aplicación para crear la conexión."
                : "Faltan variables."}{" "}
              {o.listo && conexion && (
                <button type="button" className="btn compacto" disabled={prueba === "probando"} onClick={() => probar(o.clave, conexion)}>
                  {prueba === "probando" ? "Probando…" : `Probar «${conexion.nombre}»`}
                </button>
              )}
              {/* Solo se puede borrar cuando ya no están sus variables. */}
              {!o.listo && conexion && alBorrar && (
                <button type="button" className="btn compacto" onClick={() => alBorrar(conexion)}>Borrar «{conexion.nombre}»</button>
              )}
            </p>
            <ul>{o.variables.map(v => <li key={v.nombre}><code>{v.nombre}</code> · {v.definida ? "puesta" : <b>falta</b>}</li>)}</ul>
            {prueba && prueba !== "probando" && (
              <div className={`aviso ${prueba.ok ? "ok" : "error"}`} role="status">
                {prueba.mensaje} {prueba.version ? `(${prueba.version})` : ""} · {prueba.milisegundos} ms
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
