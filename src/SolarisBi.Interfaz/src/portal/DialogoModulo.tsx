import { useEffect, useRef, useState } from "react";
import { api, type AreaPortal, type DefinicionModelo, type ModeloResumen, type ModuloArea } from "../api";
import type { VistaEditor } from "../editor/BarraEditor";
import { ICONOS_MODULO, IconoBuscar, IconoModulo } from "../editor/Iconos";
import { ObtenerDatos } from "../editor/ObtenerDatos";
import { tablasNuevas, type ElementoCarga } from "../editor/origenes";
import { Dialogo } from "./Dialogo";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
/** Valor del desplegable «Modelo» para crear uno nuevo a partir de datos. */
const NUEVO = -1;
/** Valor del desplegable «Modelo» para crear un informe en blanco, sin datos: se abre su lienzo y los datos se traen después. */
const EN_BLANCO = -2;

type Props = {
  area: AreaPortal; areas: AreaPortal[];
  /** El módulo que se edita; null para añadir uno. */
  modulo: ModuloArea | null;
  cerrar: () => void; alGuardar: () => Promise<void>;
  /** Un modelo nuevo ya creado, con sus tablas y como módulo del área: se abre en la parte del modelo de datos. */
  alCrearDesdeDatos: (modeloId: number, pestana: VistaEditor) => void;
};

/** Lo que ya se hizo al crear un modelo nuevo, para no repetirlo si hay que reintentar tras un error. */
type Avance = { id: number; version: number; def: DefinicionModelo; tablas: boolean };

/** Presentar un modelo como módulo de un área. También permite crear el modelo desde sus datos (origen → conexión → vista previa → tablas). */
export function DialogoModulo({ area, areas, modulo, cerrar, alGuardar, alCrearDesdeDatos }: Props) {
  const [modelos, setModelos] = useState<ModeloResumen[] | null>(null);
  const [modeloId, setModeloId] = useState(modulo?.modeloId ?? 0);
  const [nombreModelo, setNombreModelo] = useState("");
  const [tipo, setTipo] = useState(modulo?.tipo ?? "Informe");
  const [descripcion, setDescripcion] = useState(modulo?.descripcion ?? "");
  const [origen, setOrigen] = useState(modulo?.origen ?? "");
  const [icono, setIcono] = useState(modulo?.icono ?? "grafico");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [asistente, setAsistente] = useState(false);
  const avance = useRef<Avance | null>(null);
  const esNuevo = !modulo && modeloId === NUEVO;
  const enBlanco = !modulo && modeloId === EN_BLANCO;
  const pideNombre = esNuevo || enBlanco;

  /** Crea el modelo vacío, lo pone como módulo del área y abre su informe (el lienzo). */
  async function crearEnBlanco() {
    setError(""); setOcupado(true);
    try {
      let m = avance.current;
      if (!m) {
        const n = await api.crearModelo(nombreModelo.trim());
        m = avance.current = { id: n.id, version: n.version, def: n.definicion, tablas: true };
      }
      await api.asignarModulo(m.id, { areaId: area.id, tipo, descripcion, icono, origen: origen.trim() || "Sin datos todavía" });
      alCrearDesdeDatos(m.id, "informe");
    } catch (x) { setError(msj(x)); setOcupado(false); }
  }

  useEffect(() => { api.modelos().then(setModelos).catch(e => setError(msj(e))); }, []);
  const dondeEsta = (id: number) => areas.find(a => a.modulos.some(m => m.modeloId === id));

  async function guardar(areaId: number | null) {
    setError(""); setOcupado(true);
    try { await api.asignarModulo(modeloId, { areaId, tipo, descripcion, icono, origen }); await alGuardar(); }
    catch (x) { setError(msj(x)); setOcupado(false); }
  }

  /** Lo que se elige en el asistente: se crea el modelo con esas tablas, se pone como módulo, se carga y se abre. */
  async function crearDesdeDatos(elementos: ElementoCarga[]) {
    const nombre = nombreModelo.trim();
    let m = avance.current;
    if (!m) {
      const nuevo = await api.crearModelo(nombre);
      m = avance.current = { id: nuevo.id, version: nuevo.version, def: nuevo.definicion, tablas: false };
    }
    if (!m.tablas) {
      const tablas = tablasNuevas(m.def.tablas, elementos);
      const guardado = await api.guardarModelo(m.id, { nombre, definicion: { ...m.def, tablas: [...m.def.tablas, ...tablas] }, intervaloMinutos: 0, version: m.version });
      m = avance.current = { id: guardado.id, version: guardado.version, def: guardado.definicion, tablas: true };
    }
    // El texto «Origen de los datos» de la tarjeta sale de las conexiones elegidas, salvo que se haya escrito otro.
    const usadas = new Set(elementos.map(e => e.conexionId));
    const nombres = (await api.conexiones()).filter(c => usadas.has(c.id)).map(c => c.nombre);
    await api.asignarModulo(m.id, { areaId: area.id, tipo, descripcion, icono, origen: (origen.trim() || nombres.join(" · ")).slice(0, 80) });
    try { await api.actualizarModelo(m.id); } catch { /* el editor deja pulsar «Actualizar datos» y muestra el motivo */ }
    setAsistente(false);
    // Con varias tablas se abre «Relaciones» para unirlas; con una, «Tablas».
    alCrearDesdeDatos(m.id, elementos.length > 1 ? "relaciones" : "tablas");
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault(); setError("");
    if (pideNombre && nombreModelo.trim().length < 2) { setError("Ponle un nombre al informe nuevo (mínimo 2 caracteres)."); return; }
    if (esNuevo) setAsistente(true);
    else if (enBlanco) crearEnBlanco();
    else if (modeloId) guardar(area.id);
    else setError("Elige un modelo.");
  }

  return (
    <Dialogo titulo={modulo ? `Editar el módulo «${modulo.nombre}»` : `Añadir un módulo a ${area.nombre}`} cerrar={cerrar}>
      <form onSubmit={enviar}>
        {error && <div className="aviso error" role="alert">{error}</div>}
        {!modulo && (
          <label className="campo">Modelo
            <select value={modeloId} onChange={e => setModeloId(Number(e.target.value))}>
              <option value={0}>— elige —</option>
              <option value={EN_BLANCO}>＋ Informe en blanco (sin datos; se traen después)</option>
              <option value={NUEVO}>＋ Crear uno nuevo a partir de datos…</option>
              {(modelos ?? []).filter(m => dondeEsta(m.id)?.id !== area.id).map(m => (
                <option key={m.id} value={m.id}>{m.nombre}{dondeEsta(m.id) ? ` (ahora en ${dondeEsta(m.id)!.nombre}: se moverá)` : ""}</option>
              ))}
            </select>
            {modelos?.length === 0 && <small className="suave">Todavía no hay modelos: crea uno nuevo desde sus datos o desde la sección «Modelos».</small>}
          </label>
        )}
        {pideNombre && (
          <label className="campo">Nombre del informe nuevo
            <input value={nombreModelo} maxLength={80} placeholder="Por ejemplo: Llamadas de Orange" onChange={e => setNombreModelo(e.target.value)} />
          </label>
        )}
        <label className="campo">Etiqueta de la esquina
          <input value={tipo} onChange={e => setTipo(e.target.value)} list="tipos-modulo" required maxLength={16} />
          <datalist id="tipos-modulo"><option value="Voz" /><option value="Informe" /></datalist>
        </label>
        <label className="campo">Descripción<textarea rows={3} value={descripcion} maxLength={300} onChange={e => setDescripcion(e.target.value)} /></label>
        {esNuevo ? (
          <div className="campo">
            <span className="rotulo">Origen de los datos</span>
            <button type="button" className="buscador-falso" onClick={() => {
              if (nombreModelo.trim().length < 2) { setError("Ponle primero un nombre al modelo nuevo."); return; }
              setError(""); setAsistente(true);
            }}>
              <IconoBuscar /> Buscar un origen de datos: SQL Server, BigQuery, Excel, CSV, ODBC…
            </button>
            <small className="suave">Elige el origen, conéctalo, mira la vista previa y carga: el modelo se crea con esas tablas y se abre en «Tablas».</small>
          </div>
        ) : (
          <label className="campo">Origen de los datos<input value={origen} maxLength={80} placeholder="SQL Server · BigQuery · Excel" onChange={e => setOrigen(e.target.value)} /></label>
        )}
        <div className="campo">
          <span className="rotulo">Icono</span>
          <div className="iconos-elegir" role="group" aria-label="Icono del módulo">
            {ICONOS_MODULO.map(i => (
              <button key={i} type="button" aria-label={i} aria-pressed={icono === i} onClick={() => setIcono(i)}><IconoModulo nombre={i} /></button>
            ))}
          </div>
        </div>
        <div className="dialogo-pie">
          {modulo ? <button type="button" className="btn" onClick={() => guardar(null)} disabled={ocupado}>Quitar del área</button> : <span />}
          <span />
          <button type="button" className="btn" onClick={cerrar} disabled={ocupado}>Cancelar</button>
          <button className="btn principal" disabled={ocupado}>{ocupado ? "Guardando…" : esNuevo ? "Elegir origen…" : enBlanco ? "Crear y abrir el lienzo" : "Guardar"}</button>
        </div>
      </form>
      {asistente && <ObtenerDatos alCargar={crearDesdeDatos} alCerrar={() => setAsistente(false)} />}
    </Dialogo>
  );
}
