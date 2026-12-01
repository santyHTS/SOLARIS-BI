import { AccesoModelo } from "./vistas/AccesoModelo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api, type Catalogo, type DefinicionModelo, type EstadoActualizacion, type Medida, type ModeloCompleto, type RegistroActualizacion, type RenombreModelo, type RolEspacio,
} from "./api";
import { fechaHora } from "./Modelos";
import { EditorRelaciones } from "./EditorRelaciones";
import { VistaMedidas } from "./vistas/VistaMedidas";
import { VistaTablas } from "./vistas/VistaTablas";
import { cambiarCampos, catalogoConNombres, errorNombreTabla, estadoConNombres, renombrarColumna, renombrarTabla } from "./relaciones/renombrar";
import { BarraEditor, CarrilVistas, VISTAS, type ModoInforme, type VistaEditor } from "./editor/BarraEditor";
import { leerInforme, type Informe } from "./editor/informe";
import { ObtenerDatos } from "./editor/ObtenerDatos";
import { tablasNuevas, type ClaveOrigen, type ElementoCarga } from "./editor/origenes";
import { VistaInforme } from "./editor/VistaInforme";
import { vistaVacia, type Vista } from "./visuales/pagina";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const enMarcha = (e?: string) => e === "en cola" || e === "en curso";

export type Contexto = { titulo: string; migas: string[]; sinGuardar?: boolean } | null;
type Props = {
  /** Lo que permite el espacio; solo se usa si no se puede leer el acceso a este informe. */
  id: number; puedeEditar: boolean; alCerrar: () => void; alContexto: (c: Contexto) => void;
  /** Pestaña con la que se abre; por defecto el informe. */
  vistaInicial?: VistaEditor;
};

export function EditorModelo({ id, puedeEditar, alCerrar, alContexto, vistaInicial = "informe" }: Props) {
  const [verAcceso, setVerAcceso] = useState(false);
  // El acceso a este informe: Propietario (del espacio) y Editor lo cambian; Lector solo lo ve publicado.
  const [rol, setRol] = useState<RolEspacio | null>(null);
  const [modo, setModo] = useState<ModoInforme>("editor");
  const [modelo, setModelo] = useState<ModeloCompleto | null>(null);
  const [def, setDef] = useState<DefinicionModelo | null>(null);
  const [nombre, setNombre] = useState("");
  const [intervalo, setIntervalo] = useState(0);
  const [sucio, setSucio] = useState(false);
  const [vista, setVista] = useState<VistaEditor>(vistaInicial);
  // El informe y lo que se está mirando viven aquí para que no se pierdan al cambiar de vista.
  const [informe, setInforme] = useState<Informe | null>(null);
  const [versionInforme, setVersionInforme] = useState(0);
  const [informeSucio, setInformeSucio] = useState(false);
  const informeActual = useRef<Informe | null>(null);
  useEffect(() => { informeActual.current = informe; }, [informe]);
  const [paginaId, setPaginaId] = useState("");
  const [vistas, setVistas] = useState<Record<string, Vista>>({});
  const [asistente, setAsistente] = useState<{ origen?: ClaveOrigen } | null>(null);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [estado, setEstado] = useState<EstadoActualizacion | null>(null);
  const [historial, setHistorial] = useState<RegistroActualizacion[] | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  // Cambios de nombre sin guardar (al guardar se aplican a los datos en memoria) y lo que se puede deshacer antes de guardar.
  const [renombres, setRenombres] = useState<RenombreModelo[]>([]);
  const [historia, setHistoria] = useState<{ def: DefinicionModelo; informe: Informe | null; renombres: RenombreModelo[] }[]>([]);
  const temporizador = useRef<number | undefined>(undefined);
  const presentacion = useRef<HTMLDivElement>(null);
  const hayCambios = sucio || informeSucio;
  const catalogoVisto = useMemo(() => catalogoConNombres(catalogo, renombres), [catalogo, renombres]);
  const estadoVisto = useMemo(() => estadoConNombres(estado, renombres), [estado, renombres]);
  const editable = rol === "Propietario" || rol === "Editor";
  const publicado = !editable || modo === "publicado";

  useEffect(() => {
    api.miAcceso(id).then(r => setRol(r.rol)).catch(() => setRol(puedeEditar ? "Editor" : "Lector"));
  }, [id, puedeEditar]);

  useEffect(() => {
    if (nombre) alContexto({ titulo: nombre, migas: [nombre, publicado ? "Publicado" : VISTAS.find(v => v[0] === vista)![1]], sinGuardar: hayCambios });
    return () => alContexto(null);
  }, [nombre, vista, publicado, hayCambios, alContexto]);

  // El navegador avisa antes de cerrar o recargar si hay algo sin guardar.
  useEffect(() => {
    if (!hayCambios) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [hayCambios]);

  const recargarCatalogo = useCallback(() => api.catalogo(id).then(setCatalogo).catch(e => setError(msj(e))), [id]);
  const recargarEstado = useCallback(async () => {
    try { const e = await api.estadoModelo(id); setEstado(e); return e; } catch (x) { setError(msj(x)); return null; }
  }, [id]);

  useEffect(() => {
    api.modelo(id).then(m => { setModelo(m); setDef(m.definicion); setNombre(m.nombre); setIntervalo(m.intervaloMinutos); }).catch(e => setError(msj(e)));
    api.informe(id).then(r => {
      const leido = leerInforme(r.definicion);
      setInforme(leido); setVersionInforme(r.version); setPaginaId(leido.paginas[0].id);
    }).catch(e => setError(msj(e)));
    recargarEstado();
  }, [id, recargarEstado]);

  // El catálogo (tablas y columnas) se vuelve a leer cada vez que hay datos nuevos en memoria.
  useEffect(() => { recargarCatalogo(); }, [recargarCatalogo, estado?.cargadoEn]);

  // Mientras hay una actualización en cola o en curso se consulta el estado cada 2 s.
  useEffect(() => {
    if (!enMarcha(estado?.actualizacion?.estado)) return;
    temporizador.current = window.setTimeout(async () => {
      const e = await recargarEstado();
      if (e?.actualizacion && !enMarcha(e.actualizacion.estado)) {
        recargarCatalogo();
        if (historial) api.historialModelo(id).then(setHistorial).catch(() => undefined);
      }
    }, 2000);
    return () => window.clearTimeout(temporizador.current);
  }, [estado, id, historial, recargarEstado, recargarCatalogo]);

  const recordar = () => { if (def) setHistoria(h => [...h.slice(-49), { def, informe, renombres }]); };
  const cambiar = (d: DefinicionModelo) => { recordar(); setDef(d); setSucio(true); setAviso(""); };
  const cambiarInforme = (f: (i: Informe) => Informe) => { setInforme(i => (i ? f(i) : i)); setInformeSucio(true); setAviso(""); };
  const cambiarVista = (pagina: string, f: (v: Vista) => Vista) => setVistas(v => ({ ...v, [pagina]: f(v[pagina] ?? vistaVacia()) }));

  /** Deshace el último cambio del modelo (y del informe, si el cambio era un nombre) mientras no se haya guardado. */
  function deshacer() {
    const ultimo = historia[historia.length - 1];
    if (!ultimo) return;
    setHistoria(h => h.slice(0, -1));
    setDef(ultimo.def); setInforme(ultimo.informe); setRenombres(ultimo.renombres); setSucio(true); setAviso("Cambio deshecho.");
  }

  /**
   * Cambia el nombre de una tabla o columna en el modelo: relaciones, medidas, jerarquías, unificaciones y campos del informe.
   * La fuente de datos no se toca. Devuelve el motivo si el nombre no vale.
   */
  function renombrar(r: RenombreModelo): string | null {
    if (!def) return "El modelo no está cargado.";
    const a = r.a.trim();
    if (a === r.de) return null;
    if (r.tipo === "tabla") { const e = errorNombreTabla(def, a, r.de); if (e) return e; }
    const res = r.tipo === "tabla" ? renombrarTabla(def, r.de, a) : renombrarColumna(def, r.tabla, r.de, a);
    const cambio = r.tipo === "tabla" ? { tabla: [r.de, a] as [string, string] } : { columna: { tabla: r.tabla, de: r.de, a } };
    recordar();
    setDef(res.def); setSucio(true);
    if (informe) { const nuevo = cambiarCampos(informe, cambio); if (JSON.stringify(nuevo) !== JSON.stringify(informe)) { setInforme(nuevo); setInformeSucio(true); } }
    setRenombres(rs => [...rs, { ...r, a }]);
    setAviso(`${r.tipo === "tabla" ? "Tabla" : "Columna"} «${r.de}» renombrada a «${a}»; sus referencias se actualizaron.${res.avisos.length ? " " + res.avisos.join(" ") : ""}`);
    return null;
  }

  /** Guarda la definición del modelo indicada. Lanza si el servidor la rechaza. */
  async function guardarDefinicion(definicion: DefinicionModelo) {
    const m = await api.guardarModelo(id, { nombre, definicion, intervaloMinutos: intervalo, version: modelo!.version, renombres });
    setModelo(m); setDef(m.definicion); setSucio(false); setRenombres([]); setHistoria([]);
    recargarCatalogo(); recargarEstado();
  }

  async function guardar() {
    if (!modelo || !def) return;
    setError(""); setAviso("");
    try {
      if (sucio) await guardarDefinicion(def);
      if (informeSucio && informe) {
        const r = await api.guardarInforme(id, informe, versionInforme);
        setVersionInforme(r.version);
        // Si se cambió algo mientras se guardaba, sigue habiendo cambios.
        setInformeSucio(informeActual.current !== informe);
      }
      setAviso("Guardado.");
    } catch (x) { setError(msj(x)); }
  }

  async function lanzarCarga() {
    await api.actualizarModelo(id);
    await recargarEstado();
  }

  async function actualizar() {
    setError("");
    try {
      if (sucio && def) await guardarDefinicion(def);
      await lanzarCarga();
    } catch (x) { setError(msj(x)); }
  }

  /** Lo que se elige en «Obtener datos» (de una o varias conexiones): se añaden las tablas, se guarda el modelo y se cargan. */
  async function cargarTablas(elementos: ElementoCarga[]) {
    if (!def) return;
    const nuevas = tablasNuevas(def.tablas, elementos);
    await guardarDefinicion({ ...def, tablas: [...def.tablas, ...nuevas] }); // si falla, el asistente muestra el motivo
    setAsistente(null); setError("");
    // Con varias tablas lo siguiente es relacionarlas: se abre el diagrama.
    const total = def.tablas.length + nuevas.length;
    if (nuevas.length > 1) setVista("relaciones");
    setAviso(`Se ${nuevas.length === 1 ? "añadió la tabla" : "añadieron las tablas"} ${nuevas.map(t => `«${t.nombre}»`).join(", ")}.` +
      (total > 1 ? " En «Relaciones» une las tablas por sus columnas comunes." : ""));
    try { await lanzarCarga(); } catch (x) { setError(msj(x)); }
  }

  /** Crear o cambiar una medida desde el panel de configuración: se guarda al momento para que los gráficos cambien. */
  async function aplicarMedida(medida: Medida, esNueva: boolean, asignar?: () => void) {
    if (!def) return;
    const medidas = esNueva ? [...def.medidas, medida] : def.medidas.map(m => (m.nombre === medida.nombre ? medida : m));
    await guardarDefinicion({ ...def, medidas });
    asignar?.(); // antes del aviso: cambiar el informe borra los avisos anteriores
    setError(""); setAviso(`Medida «${medida.nombre}» ${esNueva ? "creada" : "actualizada"} y modelo guardado.`);
  }

  async function verHistorial() {
    if (historial) { setHistorial(null); return; }
    try { setHistorial(await api.historialModelo(id)); } catch (x) { setError(msj(x)); }
  }

  function volver() {
    if (hayCambios && !window.confirm("Hay cambios sin guardar. ¿Salir y perderlos?")) return;
    alContexto(null); alCerrar();
  }

  if (!modelo || !def || !informe || !rol) return <div className="cuerpo"><p className="suave">{error || "Cargando el modelo…"}</p></div>;
  const ocupado = enMarcha(estado?.actualizacion?.estado);
  const vistaInforme = (
    <VistaInforme modeloId={id} versionModelo={modelo.version} def={def} catalogo={catalogoVisto} cargado={!!estado?.cargado} sucio={sucio} ocupado={ocupado}
      informe={informe} cambiarInforme={cambiarInforme} paginaId={paginaId} elegirPagina={setPaginaId}
      vistas={vistas} cambiarVista={cambiarVista} puedeEditar={!publicado} publicado={publicado}
      alObtenerDatos={origen => setAsistente({ origen })} alActualizar={actualizar} aplicarMedida={aplicarMedida} />
  );

  return (
    <div className={`cuerpo editor${publicado ? " editor-publicado" : ""}`}>
      <BarraEditor nombre={nombre} cambiarNombre={n => { setNombre(n); setSucio(true); }}
        intervalo={intervalo} cambiarIntervalo={n => { setIntervalo(n); setSucio(true); }}
        puedeEditar={editable} sucio={hayCambios} ocupado={ocupado} estado={estado} historialAbierto={!!historial}
        modo={publicado ? "publicado" : "editor"} cambiarModo={editable ? setModo : undefined}
        alPresentar={() => { presentacion.current?.requestFullscreen().catch(() => setError("El navegador no deja poner el informe a pantalla completa.")); }}
        alVolver={volver} alObtenerDatos={() => setAsistente({})} alActualizar={actualizar} alGuardar={guardar} alHistorial={verHistorial} />

      {error && <div className="aviso error" role="alert">{error.split("\n").map((l, i) => <div key={i}>{l}</div>)}</div>}
      {aviso && <div className="aviso ok" role="status">{aviso}</div>}

      {publicado ? (
        <>
          {editable && (
            <div className="aviso-publicado" role="note">
              <b>Vista publicada:</b> así verán este informe los lectores; pueden cambiar de página, filtrar y exportar, pero no editarlo.
              {hayCambios && <> Incluye cambios que aún no has guardado: los lectores no los verán hasta que guardes.</>}
            </div>
          )}
          <div ref={presentacion} className="presentacion">{vistaInforme}</div>
        </>
      ) : (
        <>
          {estado?.tablas && estado.tablas.some(t => t.avisos.length > 0 || t.truncada) &&
            <div className="aviso atencion">{estado.tablas.filter(t => t.avisos.length).map(t => <div key={t.nombre}><b>{t.nombre}:</b> {t.avisos.join(" ")}</div>)}</div>}

          {rol === "Propietario" && <button type="button" className="btn" aria-expanded={verAcceso}
            onClick={() => setVerAcceso(!verAcceso)}>Acceso</button>}
          {rol === "Propietario" && verAcceso && <AccesoModelo modeloId={id} nombre={nombre} />}
          {historial && (
            <div className="tarjeta">
              <h2>Últimas actualizaciones</h2>
              <div className="tabla-scroll">
                <table className="datos"><thead><tr><th>Inicio</th><th>Origen</th><th>Estado</th><th>Filas</th><th>Mensaje</th></tr></thead>
                  <tbody>{historial.map(h => (
                    <tr key={h.id}><td>{fechaHora(h.inicio)}</td><td>{h.origen}{h.usuario ? ` · ${h.usuario}` : ""}</td>
                      <td><span className={`estado ${h.estado.replace(" ", "")}`}>{h.estado}</span></td><td>{h.filas.toLocaleString("es-ES")}</td><td>{h.mensaje}</td></tr>
                  ))}</tbody></table>
              </div>
            </div>
          )}

          <div className="editor-con-carril">
            <CarrilVistas vista={vista} cambiar={setVista} />
            <div className="editor-vista">
              {vista === "informe" && vistaInforme}
              {vista === "tablas" && <VistaTablas id={id} def={def} cambiar={cambiar} catalogo={catalogoVisto} estado={estadoVisto} puedeEditar
                renombres={renombres} renombrar={renombrar} />}
              {vista === "relaciones" && <EditorRelaciones id={id} def={def} cambiar={cambiar} catalogo={catalogoVisto} estado={estadoVisto} puedeEditar
                renombres={renombres} renombrar={renombrar} deshacer={historia.length ? deshacer : null} />}
              {vista === "medidas" && <VistaMedidas id={id} def={def} cambiar={cambiar} catalogo={catalogoVisto} puedeEditar />}
            </div>
          </div>
        </>
      )}

      {asistente && <ObtenerDatos inicial={asistente.origen} alCargar={cargarTablas} alCerrar={() => setAsistente(null)} />}
    </div>
  );
}
