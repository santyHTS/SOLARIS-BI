import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTamano } from "../visuales/comun";
import { tituloDe } from "../visuales/titulo";
import type { Visual } from "../visuales/tipos";
import { enMarco, moverJuntas } from "./alinear";
import { cajasDe } from "./informe";
import {
  ASAS, COLUMNAS, compactar, desplazar, enPixeles, FILA, fondo, HUECO, moverA, moverConTeclado, redimensionar,
  type Asa, type Caja, type Cajas, type Flecha,
} from "./rejilla";

/** Por debajo de este ancho los visuales se apilan, en orden, y no se pueden mover. */
const ANCHO_APILADO = 560;
const MARGEN_DESPLAZAR = 56;

type Gesto = { id: string; asa: Asa | null; x: number; y: number; origen: Caja; actual: Caja; dx: number; dy: number; juntos: string[]; movido: boolean };
/** Recuadro de selección, en píxeles dentro del lienzo. */
type Recuadro = { x0: number; y0: number; x1: number; y1: number };

type Props = {
  /** Los visuales que se ven (sin los filtros), en el orden en que se pintan: el último, encima. */
  visuales: Visual[];
  editable: boolean;
  seleccionados: string[];
  /** Colocación libre: nadie se aparta al mover otro, pueden solaparse y se mueven varios a la vez. */
  libre: boolean;
  /** Posiciones nuevas tras mover o redimensionar `id`. */
  alColocar: (id: string, cajas: Cajas) => void;
  /** Pulsar un visual; con Ctrl o Mayús se suma (o se quita) de la selección. */
  alElegir: (id: string, sumar: boolean) => void;
  /** Selección con el recuadro (arrastrando sobre el lienzo vacío). */
  alSeleccionar: (ids: string[]) => void;
  /** Los visuales que se mueven con `id` (él y su grupo). */
  grupoDe: (id: string) => string[];
  /** Alto de una fila según el ancho del lienzo (en una hoja fija se escala con ella). Por defecto, 8 px. */
  altoFila?: (ancho: number) => number;
  children: (v: Visual) => ReactNode;
};

/**
 * El lienzo: cada visual en su caja. Se mueven arrastrando la cabecera y se estiran desde bordes y esquinas.
 * En colocación automática los demás se apartan; en libre, cada uno se queda donde se suelta.
 */
export function LienzoLibre(p: Props) {
  const { visuales, editable, seleccionados, libre } = p;
  const { ref, ancho } = useTamano();
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const [recuadro, setRecuadro] = useState<Recuadro | null>(null);
  const actual = useRef<Gesto | null>(null);
  const marco = useRef<Recuadro | null>(null);
  // Hasta cuándo se ignora el clic que llega al soltar (un arrastre o un recuadro no es un clic).
  const ignorarHasta = useRef(0);
  const ignorando = () => Date.now() < ignorarHasta.current;
  const apilado = ancho > 0 && ancho < ANCHO_APILADO;
  const movible = editable && !apilado;
  const columna = ancho / COLUMNAS;
  const fila = p.altoFila ? p.altoFila(ancho) : FILA;

  const base = libre ? cajasDe(visuales) : compactar(cajasDe(visuales));
  const resultado = (cajas: Cajas, g: Gesto): Cajas => {
    if (g.asa) return libre ? { ...cajas, [g.id]: g.actual } : compactar({ ...cajas, [g.id]: g.actual }, g.id);
    return libre ? moverJuntas(cajas, g.juntos, g.dx, g.dy) : moverA(cajas, g.id, g.actual);
  };
  const vista = gesto?.movido ? resultado(base, gesto) : base;

  // Los escuchadores van en la ventana para no perder el gesto si el puntero sale de la caja.
  const datos = useRef({ base, columna, fila, visuales, props: p, resultado });
  useEffect(() => { datos.current = { base, columna, fila, visuales, props: p, resultado }; });
  const enGesto = gesto !== null;
  useEffect(() => {
    if (!enGesto) return;
    const mover = (e: PointerEvent) => {
      const g = actual.current;
      if (!g) return;
      const dx = e.pageX - g.x, dy = e.pageY - g.y;
      const movido = g.movido || Math.abs(dx) > 4 || Math.abs(dy) > 4;
      if (!movido) return;
      const v = datos.current.visuales.find(x => x.id === g.id)!;
      const enCols = Math.round(dx / datos.current.columna), enFilas = Math.round(dy / datos.current.fila);
      const caja = g.asa ? redimensionar(g.origen, g.asa, enCols, enFilas, v.tipo, v.opciones.mantenerProporcion || e.shiftKey) : desplazar(g.origen, enCols, enFilas);
      actual.current = { ...g, actual: caja, dx: enCols, dy: enFilas, movido };
      setGesto(actual.current);
      if (e.clientY > window.innerHeight - MARGEN_DESPLAZAR) window.scrollBy(0, 12);
    };
    const terminar = (guardar: boolean) => {
      const g = actual.current;
      actual.current = null;
      setGesto(null);
      if (!g?.movido) return;
      // El clic que llega al soltar no cuenta como pulsación dentro del visual.
      ignorarHasta.current = Date.now() + 400;
      if (guardar) datos.current.props.alColocar(g.id, datos.current.resultado(datos.current.base, g));
    };
    const soltar = () => terminar(true);
    const cancelar = () => terminar(false);
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") terminar(false); };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", cancelar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", cancelar);
      window.removeEventListener("keydown", tecla);
    };
  }, [enGesto]);

  /** Empieza a mover (sin tirador) o a estirar (con él). En libre, lo seleccionado se mueve junto. */
  function arrancar(e: React.PointerEvent, v: Visual, asa: Asa | null) {
    if (!movible || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const sumar = e.ctrlKey || e.metaKey || e.shiftKey;
    // Arrastrar algo que no estaba seleccionado lo selecciona (con su grupo) antes de moverlo.
    if (!seleccionados.includes(v.id)) p.alElegir(v.id, sumar);
    const juntos = libre && seleccionados.includes(v.id) ? seleccionados : p.grupoDe(v.id);
    const origen = vista[v.id];
    actual.current = { id: v.id, asa, x: e.pageX, y: e.pageY, origen, actual: origen, dx: 0, dy: 0, juntos, movido: false };
    setGesto(actual.current);
  }

  /** Desde la cabecera también se mueve; sus botones (menú y selector de campo) siguen funcionando. */
  function desdeCabecera(e: React.PointerEvent, v: Visual) {
    const destino = e.target as Element;
    if (destino.closest(".visual-cab") && !destino.closest("button:not(.boton-titulo), select, input, .menu-visual")) arrancar(e, v, null);
  }

  /**
   * Arrastrar sobre el lienzo vacío dibuja un recuadro y va seleccionando, en vivo, lo que toque (con su grupo).
   * Con Ctrl o Mayús se suma a lo que ya había. Un clic sin arrastrar en el lienzo vacío lo deselecciona todo.
   */
  const previa = useRef<string[]>([]);
  function empezarRecuadro(e: React.PointerEvent<HTMLDivElement>) {
    if (!movible || e.button !== 0 || e.target !== e.currentTarget) return;
    e.preventDefault(); // que el arrastre no marque el texto de los gráficos
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    marco.current = { x0: x, y0: y, x1: x, y1: y };
    previa.current = e.ctrlKey || e.metaKey || e.shiftKey ? seleccionados : [];
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  const tocados = (m: Recuadro) => {
    const ids = enMarco(vista, {
      x: Math.min(m.x0, m.x1) / columna, y: Math.min(m.y0, m.y1) / fila, w: Math.abs(m.x1 - m.x0) / columna, h: Math.abs(m.y1 - m.y0) / fila,
    });
    return [...new Set([...previa.current, ...ids.flatMap(p.grupoDe)])];
  };
  const arrastrado = (m: Recuadro) => Math.abs(m.x1 - m.x0) > 4 || Math.abs(m.y1 - m.y0) > 4;
  function moverRecuadro(e: React.PointerEvent<HTMLDivElement>) {
    const m = marco.current;
    if (!m) return;
    const r = e.currentTarget.getBoundingClientRect();
    marco.current = { ...m, x1: e.clientX - r.left, y1: e.clientY - r.top };
    if (!arrastrado(marco.current)) return;
    setRecuadro(marco.current);
    const ids = tocados(marco.current);
    if (ids.join() !== seleccionados.join()) p.alSeleccionar(ids);
  }
  function terminarRecuadro() {
    const m = marco.current;
    marco.current = null;
    setRecuadro(null);
    if (!m) return;
    p.alSeleccionar(arrastrado(m) ? tocados(m) : previa.current);
    ignorarHasta.current = Date.now() + 400;
  }

  function teclado(e: React.KeyboardEvent, v: Visual) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const flecha = e.key as Flecha;
    const dx = flecha === "ArrowRight" ? 1 : flecha === "ArrowLeft" ? -1 : 0;
    const dy = flecha === "ArrowDown" ? 1 : flecha === "ArrowUp" ? -1 : 0;
    if (e.shiftKey) {
      const caja = redimensionar(vista[v.id], "se", dx, dy * 2, v.tipo, v.opciones.mantenerProporcion);
      p.alColocar(v.id, libre ? { ...vista, [v.id]: caja } : compactar({ ...vista, [v.id]: caja }, v.id));
      return;
    }
    if (libre) p.alColocar(v.id, moverJuntas(vista, seleccionados.includes(v.id) ? seleccionados : p.grupoDe(v.id), dx, dy));
    else p.alColocar(v.id, moverConTeclado(vista, v.id, flecha));
  }

  const orden = [...visuales].sort((a, b) => vista[a.id].y - vista[b.id].y || vista[a.id].x - vista[b.id].x).map(v => v.id);
  const alto = fondo([...Object.values(vista), ...(gesto ? [gesto.actual] : [])]) * fila + (movible ? 96 : 0);
  const sombraDestino = gesto?.movido && !libre;

  return (
    <div ref={ref} className={`lienzo-libre ${apilado ? "apilado" : ""} ${gesto?.movido ? "en-gesto" : ""} ${libre ? "colocacion-libre" : ""} ${recuadro ? "con-recuadro" : ""}`}
      style={apilado ? undefined : { height: alto }}
      onPointerDown={empezarRecuadro} onPointerMove={moverRecuadro} onPointerUp={terminarRecuadro} onPointerCancel={terminarRecuadro}
      // El navegador empieza a marcar texto en el «mousedown», no en el «pointerdown»: se evita en el lienzo vacío.
      onMouseDown={e => { if (movible && e.target === e.currentTarget) e.preventDefault(); }}
      // El clic que llega al terminar un recuadro o un arrastre no debe llegar al informe (que lo tomaría por «clic fuera»).
      onClickCapture={e => { if (ignorando()) { e.stopPropagation(); e.preventDefault(); } }}>
      {ancho > 0 && sombraDestino && <div className="caja-destino" style={enPixeles(vista[gesto.id], columna, fila)} aria-hidden="true" />}
      {ancho > 0 && visuales.map((v, i) => {
        const arrastrando = gesto?.movido && (gesto.id === v.id || (libre && !gesto.asa && gesto.juntos.includes(v.id)));
        // El orden en el documento no cambia al mover (así no se pierde el foco); apilado, se ordena con «order».
        const sitio = !libre && gesto?.movido && gesto.id === v.id ? gesto.actual : vista[v.id];
        const estilo = apilado
          ? { order: orden.indexOf(v.id), height: v.caja.h * FILA - HUECO }
          : { ...enPixeles(sitio, columna, fila), ...(libre ? { zIndex: i + 1 } : {}) };
        const elegido = seleccionados.includes(v.id);
        return (
          <div key={v.id} className={`caja ${elegido ? "seleccionada" : ""} ${elegido && seleccionados.length > 1 ? "en-seleccion" : ""} ${v.grupo ? "en-grupo" : ""} ${arrastrando ? "arrastrando" : ""} ${movible ? "movible" : ""}`}
            style={estilo} onPointerDown={e => desdeCabecera(e, v)}
            onClickCapture={e => { if (ignorando()) { e.stopPropagation(); e.preventDefault(); } }}>
            {p.children(v)}
            {movible && (
              <>
                <button type="button" className="asa-mover" onFocus={() => { if (!elegido) p.alElegir(v.id, false); }} onKeyDown={e => teclado(e, v)}
                  onPointerDown={e => arrancar(e, v, null)}
                  aria-label={`Mover «${tituloDe(v)}» con las flechas; con Mayús, cambiar su tamaño`} title="Arrastra para mover · Ctrl+clic para seleccionar varios">
                  <span aria-hidden="true">⠿</span>
                </button>
                {ASAS.map(a => <span key={a} className={`asa asa-${a}`} aria-hidden="true" onPointerDown={e => arrancar(e, v, a)} />)}
              </>
            )}
            {arrastrando && gesto.id === v.id && <span className="medida-caja" aria-hidden="true">{gesto.actual.w}/60 × {gesto.actual.h * FILA} px</span>}
          </div>
        );
      })}
      {recuadro && (
        <div className="recuadro-seleccion" aria-hidden="true" style={{
          left: Math.min(recuadro.x0, recuadro.x1), top: Math.min(recuadro.y0, recuadro.y1),
          width: Math.abs(recuadro.x1 - recuadro.x0), height: Math.abs(recuadro.y1 - recuadro.y0),
        }} />
      )}
    </div>
  );
}
