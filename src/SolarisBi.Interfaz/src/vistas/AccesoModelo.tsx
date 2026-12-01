import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ErrorApi, type AccesoVista, type CuentaVista, type ReglaFilas, type RolEspacio } from "../api";
import { Mensaje } from "../relaciones/Indicador";
import { SelectorCuenta } from "./SelectorCuenta";

const mensaje = (e: unknown) => (e instanceof Error ? e.message : "No se pudo completar la operación.");
/** Solo dos opciones: quien edita y quien solo mira. */
const OPCIONES: [RolEspacio, string][] = [["Editor", "Editor · puede cambiarlo"], ["Lector", "Lector · solo lo ve publicado"]];

type Props = { modeloId: number; nombre: string };

/** Quién puede abrir este informe (y su modelo) y si es Editor o Lector. El acceso es solo para este informe. */
export function AccesoModelo({ modeloId, nombre }: Props) {
  const [accesos, setAccesos] = useState<AccesoVista[]>([]);
  const [reglas, setReglas] = useState<ReglaFilas[]>([]);
  const [cuenta, setCuenta] = useState<CuentaVista | null>(null);
  const [rol, setRol] = useState<RolEspacio>("Lector");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const [a, r] = await Promise.all([api.accesos(modeloId), api.reglasFilas(modeloId).catch(() => [])]);
    setAccesos(a); setReglas(r.filter(x => x.activa));
  }, [modeloId]);
  useEffect(() => { cargar().catch(x => setError(mensaje(x))); }, [cargar]);

  async function ejecutar(accion: () => Promise<void>, hecho: string) {
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); await cargar(); setAviso(hecho); } catch (x) { setError(mensaje(x)); } finally { setOcupado(false); }
  }

  const existente = cuenta ? accesos.find(a => a.cuenta === cuenta.cuenta) : undefined;
  /** Al elegir a alguien que ya tiene acceso, se propone su acceso actual para cambiarlo. */
  function elegir(c: CuentaVista | null) {
    setCuenta(c);
    const ya = c && accesos.find(a => a.cuenta === c.cuenta);
    if (ya && !ya.fijo) setRol(ya.rol);
  }

  function dar(e: FormEvent) {
    e.preventDefault();
    if (!cuenta || existente?.fijo) return;
    const c = cuenta.cuenta;
    void ejecutar(async () => {
      try { await api.guardarAcceso(modeloId, c, rol); }
      catch (x) {
        if (x instanceof ErrorApi && x.estado === 404) throw new Error(`La cuenta «${c}» ya no existe.`);
        throw x;
      }
      setCuenta(null);
    }, `«${c}» puede abrir «${nombre}» como ${rol}.`);
  }

  return (
    <section className="tarjeta acceso-modelo" aria-label="Acceso a este informe">
      <h2>Acceso a «{nombre}»</h2>
      <p className="suave">Elige quién puede abrir este informe: <b>Editor</b> lo cambia; <b>Lector</b> solo lo ve publicado.
        El acceso es solo para este informe: no da acceso a los demás modelos del espacio.</p>
      {error && <Mensaje nivel="error">{error}</Mensaje>}
      {aviso && <Mensaje nivel="ok">{aviso}</Mensaje>}

      <form className="dar-acceso" onSubmit={dar}>
        <div className="campo"><span>Cuenta</span>
          <SelectorCuenta modeloId={modeloId} elegida={cuenta} elegir={elegir} accesos={accesos} deshabilitado={ocupado} /></div>
        <label className="campo">Acceso<select value={rol} onChange={e => setRol(e.target.value as RolEspacio)} disabled={ocupado || !!existente?.fijo}>
          {OPCIONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <button className="btn principal" disabled={ocupado || !cuenta || !!existente?.fijo || existente?.rol === rol}>
          {existente && !existente.fijo ? "Cambiar acceso" : "Dar acceso"}</button>
      </form>
      {existente?.fijo && <p className="suave">«{existente.cuenta}» es propietario del espacio: ya puede hacerlo todo en este informe.</p>}

      <table className="datos tabla-acceso">
        <thead><tr><th>Cuenta</th><th>Acceso</th><th></th></tr></thead>
        <tbody>
          {accesos.map(a => (
            <tr key={a.usuarioId}>
              <td>{a.cuenta}{a.nombre && a.nombre !== a.cuenta && <span className="suave"> · {a.nombre}</span>}</td>
              <td>{a.fijo ? <span className="suave">Propietario del espacio (todo)</span> : (
                <select aria-label={`Acceso de ${a.cuenta}`} value={a.rol} disabled={ocupado}
                  onChange={e => { const r = e.target.value as RolEspacio; void ejecutar(() => api.guardarAcceso(modeloId, a.cuenta, r), `«${a.cuenta}» ahora es ${r} de este informe.`); }}>
                  {OPCIONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              )}</td>
              <td>{!a.fijo && (
                <button type="button" className="enlace" disabled={ocupado}
                  onClick={() => { if (confirm(`¿Quitar el acceso de «${a.cuenta}» a este informe?`)) void ejecutar(() => api.guardarAcceso(modeloId, a.cuenta, null), `«${a.cuenta}» ya no tiene acceso a este informe.`); }}>
                  Quitar acceso</button>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {reglas.length > 0 && (
        <Mensaje nivel="aviso">
          Este modelo tiene {reglas.length} {reglas.length === 1 ? "regla" : "reglas"} de seguridad por filas de antes: algunas personas solo ven parte de los datos.{" "}
          <button type="button" className="btn compacto" disabled={ocupado}
            onClick={() => { if (confirm("¿Quitar las reglas por filas? Todos verán todos los datos del modelo.")) void ejecutar(async () => { for (const r of reglas) await api.quitarReglaFilas(modeloId, r.id); }, "Reglas por filas quitadas."); }}>
            Quitarlas</button>
        </Mensaje>
      )}
    </section>
  );
}
