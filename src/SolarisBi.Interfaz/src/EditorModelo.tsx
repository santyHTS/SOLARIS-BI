import { SeguridadModelo } from "./SeguridadModelo";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  api, type Catalogo, type DefinicionModelo, type EstadoActualizacion, type Medida, type ModeloCompleto, type RegistroActualizacion,
} from "./api";
import { fechaHora } from "./Modelos";
import { EditorTablas } from "./EditorTablas";
import { EditorRelaciones } from "./EditorRelaciones";
import { EditorMedidas } from "./EditorMedidas";
import { ConsultaPrueba } from "./ConsultaPrueba";
import { BarraEditor, VISTAS, type VistaEditor } from "./editor/BarraEditor";
import { leerInforme, type Informe } from "./editor/informe";
import { ObtenerDatos } from "./editor/ObtenerDatos";
import { tablasNuevas, type ClaveOrigen, type ElementoCarga } from "./editor/origenes";
import { VistaInforme } from "./editor/VistaInforme";
import { vistaVacia, type Vista } from "./visuales/pagina";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const enMarcha = (e?: string) => e === "en cola" || e === "en curso";

export type Contexto = { titulo: string; migas: string[]; sinGuardar?: boolean } | null;
type Props = {
  id: number; puedeEditar: boolean; propietario: boolean; esAdmin: boolean; espacioId: number; alCerrar: () => void; alContexto: (c: Contexto) => void;
  /** Pestaña con la que se abre; por defecto el informe. */
  vistaInicial?: VistaEditor;
};

export function EditorModelo({ id, puedeEditar, propietario, esAdmin, espacioId, alCerrar, alContexto, vistaInicial = "informe" }: Props) {
  const [seguridad, setSeguridad] = useState(false);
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
  const temporizador = useRef<number | undefined>(undefined);
  const hayCambios = sucio || informeSucio;

  useEffect(() => {
    if (nombre) alContexto({ titulo: nombre, migas: [nombre, VISTAS.find(v => v[0] === vista)![1]], sinGuardar: hayCambios });
    return () => alContexto(null);
  }, [nombre, vista, hayCambios, alContexto]);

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

  const cambiar = (d: DefinicionModelo) => { setDef(d); setSucio(true); setAviso(""); };
  const cambiarInforme = (f: (i: Informe) => Informe) => { setInforme(i => (i ? f(i) : i)); setInformeSucio(true); setAviso(""); };
  const cambiarVista = (pagina: string, f: (v: Vista) => Vista) => setVistas(v => ({ ...v, [pagina]: f(v[pagina] ?? vistaVacia()) }));

  /** Guarda la definición del modelo indicada. Lanza si el servidor la rechaza. */
  async function guardarDefinicion(definicion: DefinicionModelo) {
    const m = await api.guardarModelo(id, { nombre, definicion, intervaloMinutos: intervalo, version: modelo!.version });
    setModelo(m); setDef(m.definicion); setSucio(false);
    recargarCatalogo();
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

  if (!modelo || !def || !informe) return <div className="cuerpo"><p className="suave">{error || "Cargando el modelo…"}</p></div>;
  const ocupado = enMarcha(estado?.actualizacion?.estado);

  return (
    <div className="cuerpo editor">
      <BarraEditor nombre={nombre} cambiarNombre={n => { setNombre(n); setSucio(true); }}
        intervalo={intervalo} cambiarIntervalo={n => { setIntervalo(n); setSucio(true); }}
        puedeEditar={puedeEditar} sucio={hayCambios} ocupado={ocupado} estado={estado} historialAbierto={!!historial}
        alVolver={volver} alObtenerDatos={() => setAsistente({})} alActualizar={actualizar} alGuardar={guardar} alHistorial={verHistorial}
        vista={vista} cambiarVista={setVista} />

      {error && <div className="aviso error" role="alert">{error.split("\n").map((l, i) => <div key={i}>{l}</div>)}</div>}
      {aviso && <div className="aviso ok" role="status">{aviso}</div>}
      {estado?.tablas && estado.tablas.some(t => t.avisos.length > 0 || t.truncada) &&
        <div className="aviso atencion">{estado.tablas.filter(t => t.avisos.length).map(t => <div key={t.nombre}><b>{t.nombre}:</b> {t.avisos.join(" ")}</div>)}</div>}

      {propietario && <button type="button" className="btn" aria-expanded={seguridad}
        onClick={() => setSeguridad(!seguridad)}>Seguridad por filas</button>}
      {propietario && seguridad && <SeguridadModelo id={id} espacioId={espacioId} esAdmin={esAdmin} catalogo={catalogo} />}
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

      {vista === "informe" ? (
        <VistaInforme modeloId={id} versionModelo={modelo.version} def={def} catalogo={catalogo} cargado={!!estado?.cargado} sucio={sucio} ocupado={ocupado}
          informe={informe} cambiarInforme={cambiarInforme} paginaId={paginaId} elegirPagina={setPaginaId}
          vistas={vistas} cambiarVista={cambiarVista} puedeEditar={puedeEditar}
          alObtenerDatos={origen => setAsistente({ origen })} alActualizar={actualizar} aplicarMedida={aplicarMedida} />
      ) : (
        <div className="vista-modelo">
          {vista === "tablas" && <EditorTablas id={id} def={def} cambiar={cambiar} catalogo={catalogo} puedeEditar={puedeEditar} />}
          {vista === "relaciones" && <EditorRelaciones id={id} def={def} cambiar={cambiar} catalogo={catalogo} estado={estado} puedeEditar={puedeEditar} />}
          {vista === "medidas" && <EditorMedidas id={id} def={def} cambiar={cambiar} catalogo={catalogo} puedeEditar={puedeEditar} />}
          {vista === "consulta" && <ConsultaPrueba id={id} def={def} catalogo={catalogo} cargado={!!estado?.cargado} sucio={sucio} />}
        </div>
      )}

      {asistente && <ObtenerDatos inicial={asistente.origen} alCargar={cargarTablas} alCerrar={() => setAsistente(null)} />}
    </div>
  );
}
