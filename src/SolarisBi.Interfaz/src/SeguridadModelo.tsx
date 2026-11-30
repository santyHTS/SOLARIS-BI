import { useEffect, useState, type FormEvent } from "react";
import { api, type Catalogo, type DatosReglaFilas, type MiembroEspacio, type ReglaFilas, type ResultadoConsulta } from "./api";
import { rolesEspacio } from "./Espacios";

const nueva: DatosReglaFilas = { tabla: "", expresion: "", rol: null, usuarioId: null, usuarios: [], activa: true };
const mensaje = (e: unknown) => e instanceof Error ? e.message : "No se pudo completar la operación.";

export function SeguridadModelo({ id, espacioId, esAdmin, catalogo }: {
  id: number; espacioId: number; esAdmin: boolean; catalogo: Catalogo | null;
}) {
  const [reglas, setReglas] = useState<ReglaFilas[]>([]);
  const [miembros, setMiembros] = useState<MiembroEspacio[]>([]);
  const [regla, setRegla] = useState<DatosReglaFilas>(nueva);
  const [editando, setEditando] = useState<number | undefined>();
  const [aplicaACuentas, setAplicaACuentas] = useState(false);
  const [perfil, setPerfil] = useState("");
  const [dimension, setDimension] = useState("");
  const [medida, setMedida] = useState("");
  const [resultado, setResultado] = useState<ResultadoConsulta | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let cancelado = false;
    Promise.all([api.reglasFilas(id), api.miembros(espacioId)]).then(([r, m]) => {
      if (!cancelado) { setReglas(r); setMiembros(m); }
    }).catch(e => { if (!cancelado) setError(mensaje(e)); });
    return () => { cancelado = true; };
  }, [id, espacioId]);

  async function ejecutar(accion: () => Promise<void>) {
    setError("");
    setOcupado(true);
    try { await accion(); }
    catch (e) { setError(mensaje(e)); }
    finally { setOcupado(false); }
  }

  function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void ejecutar(async () => {
      if (aplicaACuentas && regla.usuarios.length === 0)
        throw new Error("Elige al menos una cuenta destinataria.");
      await api.guardarReglaFilas(id, regla, editando);
      setReglas(await api.reglasFilas(id));
      setRegla(nueva);
      setAplicaACuentas(false);
      setEditando(undefined);
      setResultado(null);
    });
  }

  function ver(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dimension && !medida) { setError("Elige una dimensión o una medida."); return; }
    const omitir = perfil === "sin-filtro";
    void ejecutar(async () => setResultado(await api.consultarComo(id, {
      dimensiones: dimension ? [dimension] : [], medidas: medida ? [{ medida }] : [],
      filtros: [], orden: [], calculosRapidos: [], limite: 20, totalGeneral: !!medida && !!dimension,
    }, omitir ? null : Number(perfil), omitir)));
  }

  const columnas = (catalogo?.tablas ?? []).flatMap(t => t.columnas.map(c => `${t.nombre}[${c.nombre}]`));
  const destinatario = regla.rol ? "rol:" + regla.rol : aplicaACuentas ? "cuentas" : "";
  return <section className="tarjeta" aria-label="Seguridad por filas">
    <h2>Seguridad por filas</h2>
    {error && <p className="aviso error" role="alert">{error}</p>}
    {reglas.length > 0 && <div className="tabla-scroll"><table className="datos">
      <thead><tr><th>Tabla</th><th>Expresión</th><th>Aplica a</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{reglas.map(r => <tr key={r.id}>
        <td>{r.tabla}</td><td><code>{r.expresion}</code></td>
        <td>{r.rol ?? (r.usuarios.length ? r.usuarios.map(id => miembros.find(m => m.usuarioId === id)?.cuenta ?? "Cuenta retirada").join(", ") : "Todo el espacio")}</td>
        <td>{r.activa ? "Activa" : "Inactiva"}</td>
        <td><button className="btn" disabled={ocupado} onClick={() => { setEditando(r.id); setRegla(r); setAplicaACuentas(r.usuarios.length > 0); }}>Editar</button>{" "}
          <button className="btn" disabled={ocupado} onClick={() => {
            if (confirm("¿Quitar esta regla de seguridad por filas?")) void ejecutar(async () => {
              await api.quitarReglaFilas(id, r.id);
              setReglas(await api.reglasFilas(id));
              if (editando === r.id) { setEditando(undefined); setRegla(nueva); setAplicaACuentas(false); }
              setResultado(null);
            });
          }}>Quitar</button></td>
      </tr>)}</tbody>
    </table></div>}
    <form onSubmit={guardar}>
      <label className="campo">Tabla<select required value={regla.tabla} onChange={e => setRegla({ ...regla, tabla: e.target.value })}>
        <option value="">Seleccionar tabla</option>
        {(catalogo?.tablas ?? []).filter(t => t.cargada).map(t => <option key={t.nombre}>{t.nombre}</option>)}
      </select></label>
      <label className="campo">Expresión<textarea required maxLength={4000} value={regla.expresion}
        placeholder={'Ventas[Marca] = ATRIBUTO("Marca")'} onChange={e => setRegla({ ...regla, expresion: e.target.value })} /></label>
      <label className="campo">Aplicar a<select value={destinatario} onChange={e => {
        const valor = e.target.value;
        setAplicaACuentas(valor === "cuentas");
        setRegla({ ...regla, rol: rolesEspacio.find(r => valor === "rol:" + r) ?? null,
          usuarioId: null, usuarios: valor === "cuentas" ? regla.usuarios : [] });
      }}>
        <option value="">Todo el espacio</option>
        {rolesEspacio.map(r => <option key={r} value={"rol:" + r}>{r}</option>)}
        <option value="cuentas">Cuentas concretas</option>
      </select></label>
      {aplicaACuentas && <label className="campo">Cuentas destinatarias<select multiple required value={regla.usuarios.map(String)}
        onChange={e => setRegla({ ...regla, usuarios: Array.from(e.target.selectedOptions, o => Number(o.value)) })}>
        {miembros.map(m => <option key={m.usuarioId} value={m.usuarioId}>{m.cuenta}</option>)}
      </select></label>}
      <label><input type="checkbox" checked={regla.activa} onChange={e => setRegla({ ...regla, activa: e.target.checked })} /> Regla activa</label>{" "}
      <button className="btn principal" disabled={ocupado}>{editando ? "Guardar cambios" : "Añadir regla"}</button>{" "}
      {editando && <button type="button" className="btn" onClick={() => { setEditando(undefined); setRegla(nueva); setAplicaACuentas(false); }}>Cancelar</button>}
    </form>
    <form onSubmit={ver}>
      <h3>Ver como…</h3>
      <label className="campo">Perfil<select required value={perfil} onChange={e => { setPerfil(e.target.value); setResultado(null); }}>
        <option value="">Seleccionar perfil</option>
        {miembros.map(m => <option key={m.usuarioId} value={m.usuarioId}>{m.cuenta}</option>)}
        {esAdmin && <option value="sin-filtro">Administrador · omitir reglas en esta consulta</option>}
      </select></label>
      <label className="campo">Dimensión<select value={dimension} onChange={e => setDimension(e.target.value)}>
        <option value="">Sin dimensión</option>{columnas.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <label className="campo">Medida<select value={medida} onChange={e => setMedida(e.target.value)}>
        <option value="">Sin medida</option>{(catalogo?.medidas ?? []).map(m => <option key={m.nombre}>{m.nombre}</option>)}
      </select></label>
      <button className="btn" disabled={ocupado}>Consultar vista previa</button>
    </form>
    {resultado && <div className="tabla-scroll">
      <table className="datos">
        <thead><tr>{resultado.columnas.map((c, i) => <th key={i}>{c.nombre}</th>)}</tr></thead>
        <tbody>{resultado.filas.map((f, i) => <tr key={i}>{f.map((v, j) => <td key={j}>{String(v ?? "")}</td>)}</tr>)}</tbody>
        {resultado.total && <tfoot><tr>{resultado.total.map((v, j) => <td key={j}>{String(v ?? "")}</td>)}</tr></tfoot>}
      </table>
      {resultado.filas.length === 0 && <p className="suave">No hay filas para este perfil.</p>}
    </div>}
  </section>;
}
