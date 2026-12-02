import { useEffect, useMemo, useRef, useState } from "react";
import type { Catalogo, DefinicionModelo, Medida } from "../api";
import { consultaDe } from "../visuales/consulta";
import { MarcoVisual } from "../visuales/MarcoVisual";
import { cambianCampos, filtrosPara, filtrosQueAlcanzan, hayFiltros, moverEnZona, olvidar, vistaVacia, type EstadoLienzo, type Vista } from "../visuales/pagina";
import { tituloDe } from "../visuales/titulo";
import type { TipoVisual, Visual } from "../visuales/tipos";
import { alFondo, alFrente, alinear, alternarSeleccion, distribuir, igualar } from "./alinear";
import { BarraHerramientas } from "./BarraHerramientas";
import { BarraOrganizar } from "./BarraOrganizar";
import { descargarCsv } from "./descargas";
import { Franja } from "./Franja";
import { altoFila, medidasHoja, type FormatoHoja } from "./hoja";
import { IconoOrigen } from "./Iconos";
import {
  agrupar, cajaAlCambiarTipo, cajasDe, cambiarCaja, colocar, desagrupar, duplicarPagina, enLienzo, grupoDe, organizar, paginaNueva, ponerCajas,
  siguienteNombre, visualNuevo, type Informe,
} from "./informe";
import { LienzoLibre } from "./LienzoLibre";
import { ORIGENES, type ClaveOrigen } from "./origenes";
import { Paginas } from "./Paginas";
import { PanelConfiguracion, type TrabajoFormula } from "./PanelConfiguracion";
import { PanelDatos } from "./PanelDatos";
import { MasFiltros, PanelFiltros } from "./PanelFiltros";
import { ajustarSegmento, alternarElemento, elementosDe, leerArrastre, tipoPara, visualEfectivo, type Elemento } from "./pozos";
import { ajustar, cajaInicial, compactar, FILA, type Caja, type Cajas } from "./rejilla";
import { usePlegado } from "./usePlegado";

type Props = {
  modeloId: number;
  /** Sube al guardar el modelo: así los gráficos se recalculan cuando cambia una medida. */
  versionModelo: number;
  def: DefinicionModelo; catalogo: Catalogo | null; cargado: boolean; sucio: boolean; ocupado: boolean;
  informe: Informe; cambiarInforme: (f: (i: Informe) => Informe) => void;
  paginaId: string; elegirPagina: (id: string) => void;
  vistas: Record<string, Vista>; cambiarVista: (paginaId: string, f: (v: Vista) => Vista) => void;
  puedeEditar: boolean;
  /** Vista publicada: el informe tal y como lo ve un lector, sin nada de edición. */
  publicado?: boolean;
  alObtenerDatos: (origen?: ClaveOrigen) => void; alActualizar: () => void;
  aplicarMedida: (m: Medida, esNueva: boolean, asignar?: () => void) => Promise<void>;
};

const FORMATO_ARRASTRE = "application/x-solaris-elemento";

/** La vista «Informe»: configuración a la izquierda, herramientas y lienzo en el centro, y filtros y datos a la derecha. */
export function VistaInforme(p: Props) {
  const pagina = p.informe.paginas.find(x => x.id === p.paginaId) ?? p.informe.paginas[0];
  const vista = p.vistas[pagina.id] ?? vistaVacia();
  const estado: EstadoLienzo = { visuales: pagina.visuales, ...vista };
  // Lo seleccionado en el lienzo (uno, un grupo o varios con Ctrl). La configuración se ve cuando hay uno solo.
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const editando = seleccion.length === 1 ? seleccion[0] : null;
  const [formula, setFormula] = useState<TrabajoFormula | null>(null);
  // Configuración y Datos van a la izquierda y empiezan plegados, para que el lienzo tenga todo el ancho.
  const [sinConfig, plegarConfig, abrirConfig] = usePlegado("configuracion-izq", 1100, true);
  const [sinDatos, plegarDatos] = usePlegado("datos-izq", 1100, true);
  // La tarjeta de filtros es parte del informe (en el editor y publicado) y empieza abierta.
  const [sinFiltros, plegarFiltros] = usePlegado("filtros-informe", 760);
  const elementos = useMemo(() => elementosDe(p.catalogo, p.def), [p.catalogo, p.def]);
  const seleccionado = p.puedeEditar ? pagina.visuales.find(v => v.id === editando) ?? null : null;
  const version = `${p.catalogo?.cargado ?? ""}|${p.versionModelo}`;
  // El lienzo se ve siempre, también en un informe en blanco: se puede maquetar antes de tener datos.
  const sinTablas = p.def.tablas.length === 0;
  const hoja = medidasHoja(pagina.formato);
  const filtrosArriba = pagina.formato.filtros === "arriba";
  const libre = pagina.formato.colocacion === "libre";
  /** En colocación automática los demás se apartan y suben; en libre, nadie se mueve. */
  const asentar = (cajas: Cajas, id?: string) => (libre ? cajas : compactar(cajas, id));

  const cambiarVisuales = (f: (l: Visual[]) => Visual[]) =>
    p.cambiarInforme(i => ({ paginas: i.paginas.map(x => (x.id === pagina.id ? { ...x, visuales: f(x.visuales) } : x)) }));
  const cambiarFormato = (f: Partial<FormatoHoja>) =>
    p.cambiarInforme(i => ({ paginas: i.paginas.map(x => (x.id === pagina.id ? { ...x, formato: { ...x.formato, ...f } } : x)) }));
  const ver = (f: (v: Vista) => Vista) => p.cambiarVista(pagina.id, f);
  const grupo = (id: string) => grupoDe(pagina.visuales, id);

  /** Selecciona un visual (o nada). Con uno solo, el panel de configuración se abre y muestra el suyo. */
  function elegir(id: string | null) {
    if (id !== editando) setFormula(null);
    setSeleccion(id ? [id] : []);
    if (id) abrirConfig();
  }
  /**
   * Pulsar un visual del lienzo: él y su grupo; con Ctrl o Mayús se suma o se quita. Pulsar de nuevo dentro de un grupo
   * ya seleccionado elige solo ese visual, para poder configurarlo.
   */
  function elegirVisual(id: string, sumar: boolean) {
    const suyos = grupo(id);
    const dentroDeGrupo = !sumar && suyos.length > 1 && suyos.every(x => seleccion.includes(x)) && seleccion.length === suyos.length;
    const nueva = dentroDeGrupo ? [id] : alternarSeleccion(seleccion, id, sumar, grupo);
    setFormula(null);
    setSeleccion(nueva);
    if (nueva.length === 1) abrirConfig();
  }
  /** Las herramientas de organizar trabajan en colocación libre: si la página estaba en automática, pasa a libre. */
  function organizarSeleccion(f: (cajas: Cajas) => Cajas) {
    if (!libre) cambiarFormato({ colocacion: "libre" });
    cambiarVisuales(l => ponerCajas(l, f(cajasDe(l))));
  }
  function quitarVarios(ids: string[]) {
    cambiarVisuales(l => { const resto = l.filter(x => !ids.includes(x.id)); return ponerCajas(resto, asentar(cajasDe(resto))); });
    for (const id of ids) ver(x => olvidar(x, id));
    elegir(null);
  }
  function trabajarFormula(t: TrabajoFormula | null) {
    setFormula(t);
    if (t) abrirConfig();
  }

  /** Al cambiar los campos de un visual, su selección, segmentación y nivel dejan de tener sentido. */
  function actualizar(nuevo: Visual) {
    const antes = pagina.visuales.find(x => x.id === nuevo.id);
    if (!antes) return;
    const v = ajustarSegmento(antes, nuevo, elementos);
    if (cambianCampos(antes, v)) ver(x => olvidar(x, v.id));
    cambiarVisuales(l => {
      const resto = l.map(x => (x.id === v.id ? v : x));
      if (antes.tipo === v.tipo || !enLienzo(v)) return resto;
      // De filtro a gráfico no tenía sitio: se le busca uno.
      if (!enLienzo(antes)) return colocar(resto.filter(x => x.id !== v.id), { ...v, caja: cajaInicial(v.tipo) });
      return cambiarCaja(resto, v.id, cajaAlCambiarTipo(antes, v.tipo), libre);
    });
  }
  function anadir(v: Visual) {
    cambiarVisuales(l => colocar(l, v));
    elegir(v.id);
  }
  const nuevoCon = (tipo: TipoVisual, e: Elemento) => {
    const vacio = visualNuevo(tipo);
    return ajustarSegmento(vacio, alternarElemento(vacio, e), elementos);
  };
  const elegirElemento = (e: Elemento) => (seleccionado ? actualizar(alternarElemento(seleccionado, e)) : anadir(nuevoCon(tipoPara(e), e)));
  function quitar(id: string) {
    cambiarVisuales(l => ponerCajas(l.filter(x => x.id !== id), asentar(cajasDe(l.filter(x => x.id !== id)))));
    ver(x => olvidar(x, id));
    if (seleccion.includes(id)) setSeleccion(s => s.filter(x => x !== id));
  }
  const colocarCajas = (id: string, cajas: Cajas) => cambiarVisuales(l => ponerCajas(l, asentar({ ...cajasDe(l), ...cajas }, id)));
  const ponerCaja = (v: Visual, c: Caja) => cambiarVisuales(l => cambiarCaja(l, v.id, ajustar(c, v.tipo), libre));

  // Teclado del editor, en toda la ventana (el foco no tiene por qué estar dentro del informe): Esc deselecciona y
  // Supr quita lo seleccionado. No actúa mientras se escribe en un campo, con un diálogo abierto o editando una fórmula.
  const teclado = useRef({ seleccion, formula, puedeEditar: p.puedeEditar && !p.publicado, quitar: quitarVarios, soltar: () => elegir(null) });
  useEffect(() => { teclado.current = { seleccion, formula, puedeEditar: p.puedeEditar && !p.publicado, quitar: quitarVarios, soltar: () => elegir(null) }; });
  useEffect(() => {
    const pulsar = (e: KeyboardEvent) => {
      const t = teclado.current;
      if (!t.puedeEditar || !t.seleccion.length || t.formula || e.defaultPrevented) return;
      const destino = e.target instanceof Element ? e.target : null;
      if (destino?.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") t.soltar();
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); t.quitar(t.seleccion); }
    };
    window.addEventListener("keydown", pulsar);
    return () => window.removeEventListener("keydown", pulsar);
  }, []);

  const efectivo = (v: Visual) => visualEfectivo(v, vista.elecciones[v.id] ?? 0);

  /** La lista de un filtro solo recibe los filtros que pueden llegar a su tabla. */
  const filtrosDe = (v: Visual) => (v.tipo === "segmentacion" && v.categorias[0]
    ? filtrosQueAlcanzan(filtrosPara(v.id, estado), v.categorias[0], p.def.relaciones)
    : filtrosPara(v.id, estado));

  const marco = (v: Visual) => (
    <MarcoVisual key={v.id} modeloId={p.modeloId} version={version} def={p.def} v={v} filtros={filtrosDe(v)}
      seleccion={vista.seleccion} alSeleccionar={s => ver(x => ({ ...x, seleccion: s }))}
      elegidos={vista.segmentos[v.id] ?? []} alElegir={e => ver(x => ({ ...x, segmentos: { ...x.segmentos, [v.id]: e } }))}
      ruta={vista.rutas[v.id] ?? []} alExplorar={r => ver(x => ({ ...x, rutas: { ...x.rutas, [v.id]: r } }))}
      eleccion={vista.elecciones[v.id] ?? 0}
      alElegirCampo={i => ver(x => ({ ...x, elecciones: { ...x.elecciones, [v.id]: i }, rutas: { ...x.rutas, [v.id]: [] }, seleccion: x.seleccion?.visualId === v.id ? null : x.seleccion }))}
      puedeEditar={p.puedeEditar} editando={seleccionado?.id === v.id} alElegirVisual={sumar => elegirVisual(v.id, sumar)}
      alQuitar={() => quitar(v.id)} alSubir={d => cambiarVisuales(l => moverEnZona(l, v.id, d))} alSoltar={n => { actualizar(n); elegir(n.id); }} />
  );

  const delLienzo = pagina.visuales.filter(enLienzo);
  const enPantalla = delLienzo.filter(v => !vista.ocultos.includes(v.id));
  const segmentos = pagina.visuales.filter(v => !enLienzo(v));
  const origen = vista.seleccion && pagina.visuales.find(v => v.id === vista.seleccion!.visualId);

  const consultaDeVisual = (v: Visual) => consultaDe(efectivo(v), filtrosPara(v.id, estado), vista.rutas[v.id] ?? []);
  const exportables = enPantalla.filter(v => v.tipo !== "texto" && consultaDeVisual(v)).map(v => ({ id: v.id, titulo: tituloDe(efectivo(v)) }));
  async function exportar(id: string) {
    const v = pagina.visuales.find(x => x.id === id);
    const consulta = v && consultaDeVisual(v);
    if (v && consulta) await descargarCsv(p.modeloId, consulta, tituloDe(efectivo(v)));
  }

  // Los filtros, separados cuando cambia la tabla de su campo; los marcados van plegados en «Más filtros».
  const tablaDe = (v: Visual) => (v.categorias[0] ?? "").split("[")[0];
  const conSeparadores = (l: Visual[]) => l.flatMap((v, i) =>
    i > 0 && tablaDe(v) !== tablaDe(l[i - 1]) ? [<hr key={`separador-${v.id}`} className="separador-filtros" />, marco(v)] : [marco(v)]);
  const masFiltros = segmentos.filter(v => v.opciones.masFiltros);
  const filtros = (
    <PanelFiltros cuantos={segmentos.length} hayFiltros={hayFiltros(vista)} alBorrar={() => ver(x => ({ ...x, seleccion: null, segmentos: {} }))}
      exportables={exportables} alExportar={exportar}
      ocultables={delLienzo.map(v => ({ id: v.id, titulo: tituloDe(efectivo(v)), visible: !vista.ocultos.includes(v.id) }))}
      alAlternar={id => ver(x => ({ ...x, ocultos: x.ocultos.includes(id) ? x.ocultos.filter(y => y !== id) : [...x.ocultos, id] }))}
      alAnadir={p.puedeEditar ? () => anadir(visualNuevo("segmentacion")) : undefined} plegar={plegarFiltros}>
      {conSeparadores(segmentos.filter(v => !v.opciones.masFiltros))}
      {masFiltros.length > 0 && (
        <MasFiltros activos={masFiltros.some(v => (vista.segmentos[v.id] ?? []).length > 0)}>{conSeparadores(masFiltros)}</MasFiltros>
      )}
    </PanelFiltros>
  );

  const paginas = (
    <Paginas paginas={p.informe.paginas} activa={pagina.id} puedeEditar={p.puedeEditar}
      elegir={id => { elegir(null); p.elegirPagina(id); }}
      anadir={() => { const n = paginaNueva(siguienteNombre(p.informe.paginas), pagina.formato); p.cambiarInforme(i => ({ paginas: [...i.paginas, n] })); elegir(null); p.elegirPagina(n.id); }}
      cambiarFormato={(id, formato, todas) => p.cambiarInforme(i => ({ paginas: i.paginas.map(x => (todas || x.id === id ? { ...x, formato: { ...formato } } : x)) }))}
      renombrar={(id, nombre) => p.cambiarInforme(i => ({ paginas: i.paginas.map(x => (x.id === id ? { ...x, nombre } : x)) }))}
      duplicar={id => {
        const original = p.informe.paginas.find(x => x.id === id);
        if (!original) return;
        const copia = duplicarPagina(original, p.informe.paginas);
        p.cambiarInforme(i => ({ paginas: i.paginas.flatMap(x => (x.id === id ? [x, copia] : [x])) }));
        elegir(null); p.elegirPagina(copia.id);
      }}
      eliminar={id => {
        const quedan = p.informe.paginas.filter(x => x.id !== id);
        if (!quedan.length) return;
        p.cambiarInforme(() => ({ paginas: quedan }));
        elegir(null); p.elegirPagina(quedan[0].id);
      }} />
  );

  // Lo que falta para que los visuales tengan datos va en una franja encima de la hoja; la hoja se ve igual.
  const avisoDatos = sinTablas ? <SinTablas alObtenerDatos={p.puedeEditar ? p.alObtenerDatos : undefined} />
    : !p.cargado ? (
      <div className="aviso-datos" role="status">
        <strong>{p.ocupado ? "Cargando los datos…" : p.publicado ? "Este informe todavía no tiene datos" : "El modelo no tiene datos en memoria"}</strong>
        <span className="suave">{p.publicado ? "Aparecerán cuando se actualicen sus datos." : "Los visuales se calculan con los datos cargados."}</span>
        {p.puedeEditar && <button type="button" className="btn principal" onClick={p.alActualizar} disabled={p.ocupado}>Actualizar datos</button>}
      </div>
    ) : null;

  const lienzo = (
      <>
        {avisoDatos}
        {p.sucio && !p.publicado && <div className="aviso atencion">Hay cambios sin guardar en el modelo: los visuales calculan con la última versión guardada.</div>}
        <div className={hoja ? `informe-lienzo hoja hoja-${pagina.formato.orientacion}` : "informe-lienzo ancho-completo"}
          style={hoja ? { aspectRatio: `${hoja.ancho} / ${hoja.alto}` } : undefined}
          onDragOver={e => { if (p.puedeEditar && e.dataTransfer.types.includes(FORMATO_ARRASTRE)) e.preventDefault(); }}
          onDrop={e => {
            const x = p.puedeEditar ? leerArrastre(e.dataTransfer) : null;
            if (x) { e.preventDefault(); anadir(nuevoCon(tipoPara(x), x)); }
          }}>
          {origen && (
            <span className="chip-filtro" role="status">
              Filtrando por lo pulsado en «{tituloDe(efectivo(origen))}»
              <button type="button" className="btn compacto" aria-label="Quitar la selección" onClick={() => ver(x => ({ ...x, seleccion: null }))}>✕</button>
            </span>
          )}
          <LienzoLibre visuales={enPantalla} editable={p.puedeEditar} seleccionados={seleccion} libre={libre} alColocar={colocarCajas}
            alElegir={elegirVisual} alSeleccionar={ids => { setFormula(null); setSeleccion(ids); if (ids.length === 1) abrirConfig(); }} grupoDe={grupo}
            altoFila={ancho => altoFila(pagina.formato, ancho, FILA)}>
            {marco}
          </LienzoLibre>
          {delLienzo.length === 0 && (
            <div className="vacio tarjeta lienzo-vacio">
              <strong>Esta página está vacía</strong>
              <span className="suave">{p.puedeEditar ? "Añade un gráfico o un texto con la barra de arriba, marca un campo en «Datos» o arrástralo hasta aquí." : "Todavía no tiene visuales."}</span>
            </div>
          )}
        </div>
      </>
  );

  // El informe: la tarjeta de filtros (a la izquierda o arriba, según la hoja) y el lienzo. Es igual en el editor y
  // publicado; en el editor, los filtros se añaden, se ordenan y se eligen para configurarlos desde la misma tarjeta.
  const cuerpo = (
    <div className={`informe-cuerpo${filtrosArriba ? " filtros-arriba" : ""}`}>
      {sinFiltros
        ? <Franja titulo="Filtros" lado="izquierda" filtro aviso={hayFiltros(vista)} abrir={plegarFiltros} />
        : filtros}
      <div className="informe-lienzo-columna">{lienzo}</div>
    </div>
  );

  // Vista publicada: las páginas arriba, como pestañas, y debajo el informe.
  if (p.publicado) return <div className="informe-publicado">{paginas}{cuerpo}</div>;

  /**
   * Un clic en el informe fuera de cualquier gráfico lo deselecciona todo. No cuentan las barras, los filtros, los menús
   * ni los botones (las herramientas de alinear necesitan lo seleccionado).
   */
  function clicFuera(e: React.MouseEvent) {
    const t = e.target as Element;
    if (!seleccion.length || t.closest(".caja, .barra-herramientas, .paginas, .tarjeta-filtros, .franja, .formato-pagina-panel, .aviso-datos, button, input, select, textarea, a, label, dialog")) return;
    elegir(null);
  }
  const ids = seleccion.filter(id => delLienzo.some(v => v.id === id));
  const organizarBarra = (
    <BarraOrganizar cuantos={ids.length} libre={libre} cambiarColocacion={c => cambiarFormato({ colocacion: c })}
      alinear={modo => organizarSeleccion(c => alinear(c, ids, modo))} distribuir={eje => organizarSeleccion(c => distribuir(c, ids, eje))}
      igualar={que => organizarSeleccion(c => igualar(c, ids, que, ids[0]))}
      agrupado={ids.length > 1 && ids.every(id => grupo(id).length > 1 && grupo(id).every(x => ids.includes(x)))}
      agrupar={() => { if (!libre) cambiarFormato({ colocacion: "libre" }); cambiarVisuales(l => agrupar(l, ids)); }}
      desagrupar={() => cambiarVisuales(l => desagrupar(l, ids))}
      alFrente={() => cambiarVisuales(l => alFrente(l, ids))} alFondo={() => cambiarVisuales(l => alFondo(l, ids))}
      quitar={() => quitarVarios(ids)} />
  );

  // Editor: Configuración fija a la izquierda y Datos fija a la derecha; el informe en medio, sin que nada lo tape.
  // Plegados, cada uno es una pestaña estrecha en su lado.
  return (
    <div className="informe informe-flotantes">
      {p.puedeEditar && <div className={`flotante flotante-izq${sinConfig ? " plegado" : ""}`}>{sinConfig
        ? <Franja titulo="Configuración" lado="izquierda" abrir={plegarConfig} />
        : <PanelConfiguracion modeloId={p.modeloId} version={version} def={p.def} elementos={elementos} informe={p.informe}
            visual={seleccionado} efectivo={seleccionado ? efectivo(seleccionado) : null}
            filtrosPagina={seleccionado ? filtrosPara(seleccionado.id, estado) : []} ruta={seleccionado ? vista.rutas[seleccionado.id] ?? [] : []}
            visualesPagina={pagina.visuales} cambiar={actualizar} cambiarCaja={c => { if (seleccionado) ponerCaja(seleccionado, c); }}
            elegirVisual={elegir} formula={formula} trabajarFormula={trabajarFormula} aplicarMedida={p.aplicarMedida} plegar={plegarConfig} />}</div>}
      {p.puedeEditar && <div className={`flotante flotante-der${sinDatos ? " plegado" : ""}`}>{sinDatos
        ? <Franja titulo="Datos" lado="derecha" abrir={plegarDatos} />
        : <PanelDatos def={p.def} catalogo={p.catalogo} elementos={elementos} seleccionado={seleccionado} alElegir={elegirElemento}
            alObtenerDatos={() => p.alObtenerDatos()} alNuevaMedida={() => trabajarFormula({ modo: "crear" })} plegar={plegarDatos} />}</div>}

      <div className="informe-centro" onClick={clicFuera}>
        {p.puedeEditar && (
          <BarraHerramientas anadir={t => anadir(visualNuevo(t))} nuevaMedida={() => trabajarFormula({ modo: "crear" })}
            organizar={() => cambiarVisuales(organizar)} hayVisuales={delLienzo.length > 0}>{organizarBarra}</BarraHerramientas>
        )}
        {paginas}
        {cuerpo}
      </div>
    </div>
  );
}

/** Un informe en blanco: se puede maquetar ya y traer los datos cuando se quiera. */
function SinTablas({ alObtenerDatos }: { alObtenerDatos?: (o?: ClaveOrigen) => void }) {
  if (!alObtenerDatos) return <div className="aviso-datos" role="status"><strong>Este informe todavía no tiene datos</strong></div>;
  return (
    <div className="aviso-datos empezar" role="status">
      <strong>Informe en blanco</strong>
      <span className="suave">Maqueta la hoja (textos, títulos, huecos para gráficos) y trae los datos cuando quieras:</span>
      <div className="origenes origenes-compactos">
        {ORIGENES.filter(o => o.principal).map(o => (
          <button key={o.clave} type="button" className="origen" onClick={() => alObtenerDatos(o.clave)}>
            <IconoOrigen origen={o.clave} /><strong>{o.nombre}</strong><span className="suave">{o.descripcion}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={() => alObtenerDatos()}>Más orígenes y conexiones guardadas…</button>
    </div>
  );
}
