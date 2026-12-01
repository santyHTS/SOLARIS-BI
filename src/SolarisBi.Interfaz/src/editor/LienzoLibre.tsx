import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTamano } from "../visuales/comun";
import { tituloDe } from "../visuales/titulo";
import type { Visual } from "../visuales/tipos";
import { cajasDe } from "./informe";
import {
  ASAS, COLUMNAS, compactar, desplazar, enPixeles, FILA, fondo, HUECO, moverA, moverConTeclado, redimensionar,
  type Asa, type Caja, type Cajas, type Flecha,
} from "./rejilla";

/** Por debajo de este ancho los visuales se apilan, en orden, y no se pueden mover. */
const ANCHO_APILADO = 560;
const MARGEN_DESPLAZAR = 56;

type Gesto = { id: string; asa: Asa | null; x: number; y: number; origen: Caja; actual: Caja; movido: boolean };

type Props = {
  /** Los visuales que se ven (sin los filtros). */
  visuales: Visual[];
  editable: boolean;
  seleccionado: string | null;
  /** Posiciones nuevas tras mover o redimensionar `id`. */
  alColocar: (id: string, cajas: Cajas) => void;
  alElegir: (id: string) => void;
  /** Alto de una fila según el ancho del lienzo (en una hoja fija se escala con ella). Por defecto, 8 px. */
  altoFila?: (ancho: number) => number;
  children: (v: Visual) => ReactNode;
};

/** El lienzo: cada visual en su caja. Se mueven arrastrando la cabecera y se estiran desde bordes y esquinas. */
export function LienzoLibre({ visuales, editable, seleccionado, alColocar, alElegir, altoFila, children }: Props) {
  const { ref, ancho } = useTamano();
  const fila = altoFila ? altoFila(ancho) : FILA;
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const actual = useRef<Gesto | null>(null);
  const ignorarClic = useRef(false);
  const apilado = ancho > 0 && ancho < ANCHO_APILADO;
  const movible = editable && !apilado;
  const columna = ancho / COLUMNAS;

  const base = compactar(cajasDe(visuales));
  const resultado = (cajas: Cajas, g: Gesto) => (g.asa ? compactar({ ...cajas, [g.id]: g.actual }, g.id) : moverA(cajas, g.id, g.actual));
  const vista = gesto?.movido ? resultado(base, gesto) : base;

  // Los escuchadores van en la ventana para no perder el gesto si el puntero sale de la caja.
  const datos = useRef({ base, columna, fila, visuales, alColocar, alElegir, resultado });
  useEffect(() => { datos.current = { base, columna, fila, visuales, alColocar, alElegir, resultado }; });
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
      actual.current = { ...g, actual: caja, movido };
      setGesto(actual.current);
      if (e.clientY > window.innerHeight - MARGEN_DESPLAZAR) window.scrollBy(0, 12);
    };
    const terminar = (guardar: boolean) => {
      const g = actual.current;
      actual.current = null;
      setGesto(null);
      if (!g?.movido) return;
      // El clic que llega al soltar no cuenta como pulsación dentro del visual.
      ignorarClic.current = true;
      window.setTimeout(() => { ignorarClic.current = false; }, 0);
      if (guardar) {
        datos.current.alColocar(g.id, datos.current.resultado(datos.current.base, g));
        datos.current.alElegir(g.id);
      }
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

  /** Empieza a mover (sin tirador) o a estirar (con él). */
  function arrancar(e: React.PointerEvent, v: Visual, asa: Asa | null) {
    if (!movible || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const origen = vista[v.id];
    actual.current = { id: v.id, asa, x: e.pageX, y: e.pageY, origen, actual: origen, movido: false };
    setGesto(actual.current);
  }

  /** Desde la cabecera también se mueve; sus botones (menú y selector de campo) siguen funcionando. */
  function desdeCabecera(e: React.PointerEvent, v: Visual) {
    const destino = e.target as Element;
    if (destino.closest(".visual-cab") && !destino.closest("button:not(.boton-titulo), select, input, .menu-visual")) arrancar(e, v, null);
  }

  function teclado(e: React.KeyboardEvent, v: Visual) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const flecha = e.key as Flecha;
    if (!e.shiftKey) { alColocar(v.id, moverConTeclado(vista, v.id, flecha)); return; }
    const dx = flecha === "ArrowRight" ? 1 : flecha === "ArrowLeft" ? -1 : 0;
    const dy = flecha === "ArrowDown" ? 2 : flecha === "ArrowUp" ? -2 : 0;
    const caja = redimensionar(vista[v.id], "se", dx, dy, v.tipo, v.opciones.mantenerProporcion);
    alColocar(v.id, compactar({ ...vista, [v.id]: caja }, v.id));
  }

  const orden = [...visuales].sort((a, b) => vista[a.id].y - vista[b.id].y || vista[a.id].x - vista[b.id].x).map(v => v.id);
  const alto = fondo([...Object.values(vista), ...(gesto ? [gesto.actual] : [])]) * fila + (movible ? 96 : 0);

  return (
    <div ref={ref} className={`lienzo-libre ${apilado ? "apilado" : ""} ${gesto?.movido ? "en-gesto" : ""}`} style={apilado ? undefined : { height: alto }}>
      {ancho > 0 && gesto?.movido && <div className="caja-destino" style={enPixeles(vista[gesto.id], columna, fila)} aria-hidden="true" />}
      {ancho > 0 && visuales.map(v => {
        const arrastrando = gesto?.movido && gesto.id === v.id;
        // El orden en el documento no cambia al mover (así no se pierde el foco); apilado, se ordena con «order».
        const estilo = apilado
          ? { order: orden.indexOf(v.id), height: v.caja.h * FILA - HUECO }
          : enPixeles(arrastrando ? gesto.actual : vista[v.id], columna, fila);
        return (
          <div key={v.id} className={`caja ${seleccionado === v.id ? "seleccionada" : ""} ${arrastrando ? "arrastrando" : ""} ${movible ? "movible" : ""}`}
            style={estilo} onPointerDown={e => desdeCabecera(e, v)}
            onClickCapture={e => { if (ignorarClic.current) { e.stopPropagation(); e.preventDefault(); } }}>
            {children(v)}
            {movible && (
              <>
                <button type="button" className="asa-mover" onFocus={() => alElegir(v.id)} onKeyDown={e => teclado(e, v)} onPointerDown={e => arrancar(e, v, null)}
                  aria-label={`Mover «${tituloDe(v)}» con las flechas; con Mayús, cambiar su tamaño`} title="Arrastra para mover · flechas del teclado">
                  <span aria-hidden="true">⠿</span>
                </button>
                {ASAS.map(a => <span key={a} className={`asa asa-${a}`} aria-hidden="true" onPointerDown={e => arrancar(e, v, a)} />)}
              </>
            )}
            {arrastrando && <span className="medida-caja" aria-hidden="true">{gesto.actual.w}/60 × {gesto.actual.h * FILA} px</span>}
          </div>
        );
      })}
    </div>
  );
}
