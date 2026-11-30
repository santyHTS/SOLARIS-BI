import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type Espacio, type MiembroEspacio, type OrigenCompartido, type RolEspacio } from "./api";

export const rolesEspacio: RolEspacio[] = ["Lector", "Editor", "Propietario"];
const mensaje = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

type Props = {
  espacio: Espacio | null;
  esAdmin: boolean;
  puedeCrear: boolean;
  alCrear: (espacio: Espacio) => void;
  alArchivar: () => void;
};

export function Espacios({ espacio, esAdmin, puedeCrear, alCrear, alArchivar }: Props) {
  const [miembros, setMiembros] = useState<MiembroEspacio[]>([]);
  const [origenes, setOrigenes] = useState<OrigenCompartido[]>([]);
  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [cuenta, setCuenta] = useState("");
  const [rol, setRol] = useState<RolEspacio>("Lector");
  const [cuentaNueva, setCuentaNueva] = useState("");
  const [contrasenaNueva, setContrasenaNueva] = useState("");
  const [rolGlobalNuevo, setRolGlobalNuevo] = useState("Lector");
  const [rolNuevo, setRolNuevo] = useState<RolEspacio>("Lector");
  const [clave, setClave] = useState("");
  const [valor, setValor] = useState("");
  const [persona, setPersona] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const id = espacio?.id;
  const propietario = espacio?.rol === "Propietario";
  const cargar = useCallback(async () => {
    if (id === undefined || !propietario) return;
    const lista = await api.miembros(id);
    setMiembros(lista);
    if (esAdmin && id !== 2) setOrigenes(await api.origenesCompartidos(id));
  }, [id, propietario, esAdmin]);
  useEffect(() => { cargar().catch(e => setError(mensaje(e))); }, [cargar]);

  async function ejecutar(accion: () => Promise<void>, confirmacion: string) {
    setOcupado(true);
    setError("");
    setAviso("");
    try { await accion(); await cargar(); setAviso(confirmacion); }
    catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }

  function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void ejecutar(async () => alCrear(await api.crearEspacio(nombre, descripcion)), "Espacio creado.");
  }
  function agregar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (id === undefined) return;
    void ejecutar(async () => { await api.guardarMiembro(id, cuenta, rol); setCuenta(""); }, "Miembro guardado.");
  }

  return <main className="cuerpo">
    <h1>Espacios de trabajo</h1>
    {error && <p className="aviso error" role="alert">{error}</p>}
    {aviso && <p className="aviso ok" role="status">{aviso}</p>}
    {puedeCrear && <form className="tarjeta" onSubmit={crear}>
      <h2>Crear espacio</h2>
      <label className="campo">Nombre<input required minLength={2} maxLength={80} value={nombre} onChange={e => setNombre(e.target.value)} /></label>
      <label className="campo">Descripción<input maxLength={500} value={descripcion} onChange={e => setDescripcion(e.target.value)} /></label>
      <button className="btn principal" disabled={ocupado}>Crear espacio</button>
    </form>}
    {propietario && id !== undefined && <section className="tarjeta">
      <h2>Miembros de {espacio?.nombre}</h2>
      <form onSubmit={agregar}>
        <label className="campo">Nombre de cuenta<input required value={cuenta} onChange={e => setCuenta(e.target.value)} /></label>
        <label className="campo">Rol<select value={rol} onChange={e => setRol(e.target.value as RolEspacio)}>
          {rolesEspacio.map(r => <option key={r}>{r}</option>)}
        </select></label>
        <button className="btn principal" disabled={ocupado}>Añadir miembro</button>
      </form>
      {esAdmin && <details>
        <summary>Crear cuenta para este espacio</summary>
        <form onSubmit={e => {
          e.preventDefault();
          void ejecutar(async () => {
            await api.crearCuentaEspacio(id, cuentaNueva, contrasenaNueva, rolGlobalNuevo, rolNuevo);
            setCuentaNueva("");
            setContrasenaNueva("");
          }, "Cuenta creada.");
        }}>
          <label className="campo">Cuenta<input required minLength={3} maxLength={80} value={cuentaNueva}
            onChange={e => setCuentaNueva(e.target.value)} /></label>
          <label className="campo">Contraseña inicial<input type="password" autoComplete="new-password" required
            minLength={12} maxLength={512} value={contrasenaNueva} onChange={e => setContrasenaNueva(e.target.value)} /></label>
          <label className="campo">Rol global<select value={rolGlobalNuevo} onChange={e => setRolGlobalNuevo(e.target.value)}>
            <option>Lector</option><option>Editor</option><option>Aprobador</option>
          </select></label>
          <label className="campo">Rol en el espacio<select value={rolNuevo} onChange={e => setRolNuevo(e.target.value as RolEspacio)}>
            {rolesEspacio.map(r => <option key={r}>{r}</option>)}
          </select></label>
          <button className="btn principal" disabled={ocupado}>Crear cuenta</button>
        </form>
      </details>}
      <div className="tabla-scroll"><table className="datos">
        <thead><tr><th>Cuenta</th><th>Rol</th><th>Acciones</th></tr></thead>
        <tbody>{miembros.map(m => <tr key={m.usuarioId}>
          <td>{m.cuenta}</td>
          <td><select aria-label={`Rol de ${m.cuenta}`} value={m.rol} disabled={ocupado} onChange={e => {
            const nuevo = e.target.value as RolEspacio;
            void ejecutar(() => api.guardarMiembro(id, m.cuenta, nuevo), "Rol actualizado.");
          }}>{rolesEspacio.map(r => <option key={r}>{r}</option>)}</select></td>
          <td><button className="btn" disabled={ocupado} onClick={() => {
            if (confirm(`¿Quitar a ${m.cuenta} de este espacio?`))
              void ejecutar(() => api.guardarMiembro(id, m.cuenta, null), "Miembro retirado.");
          }}>Quitar</button></td>
        </tr>)}</tbody>
      </table></div>
      {id > 2 && <button className="btn" disabled={ocupado} onClick={() => {
        if (confirm(`¿Archivar «${espacio?.nombre}»?`)) void ejecutar(async () => {
          await api.archivarEspacio(id);
          alArchivar();
        }, "Espacio archivado.");
      }}>Archivar espacio</button>}
    </section>}
    {esAdmin && id !== undefined && origenes.length > 0 && <section className="tarjeta">
      <h2>Orígenes del equipo</h2>
      {origenes.map(o => <label className="campo" key={o.id}>
        <input type="checkbox" checked={o.compartido} disabled={ocupado} onChange={e => {
          const compartir = e.target.checked;
          void ejecutar(() => api.compartirOrigen(id, o.id, compartir), "Acceso actualizado.");
        }} /> {o.etiqueta}
      </label>)}
    </section>}
    {esAdmin && miembros.length > 0 && <form className="tarjeta" onSubmit={e => {
      e.preventDefault();
      void ejecutar(() => api.atributoUsuario(Number(persona), clave, valor || null), "Atributo actualizado.");
    }}>
      <h2>Atributos de usuario</h2>
      <label className="campo">Cuenta<select required value={persona} onChange={e => setPersona(e.target.value)}>
        <option value="">Seleccionar cuenta</option>
        {miembros.map(m => <option key={m.usuarioId} value={m.usuarioId}>{m.cuenta}</option>)}
      </select></label>
      <label className="campo">Clave<input required value={clave} onChange={e => setClave(e.target.value)} maxLength={80} /></label>
      <label className="campo">Valor<input value={valor} onChange={e => setValor(e.target.value)} maxLength={500} /></label>
      <p className="suave">Deja el valor vacío para quitar el atributo.</p>
      <button className="btn principal" disabled={ocupado}>Guardar atributo</button>
    </form>}
  </main>;
}
