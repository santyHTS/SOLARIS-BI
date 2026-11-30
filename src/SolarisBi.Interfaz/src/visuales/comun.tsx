import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ConsultaModelo, type ResultadoConsulta } from "../api";
import type { Valor } from "./tipos";

/** Propiedades comunes de las marcas pulsables. */
export type Interaccion = {
  estado: (punto: Valor[]) => "" | "elegido" | "atenuado";
  alPulsar: (punto: Valor[], sumar: boolean) => void;
};

/** Tamaño real del contenedor, para que los SVG se adapten a la caja del visual (también en el móvil). */
export function useTamano() {
  const [tam, setTam] = useState({ ancho: 0, alto: 0 });
  const obs = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    obs.current?.disconnect();
    if (!el) return;
    const medir = (ancho: number, alto: number) => setTam(t => (t.ancho === ancho && t.alto === alto ? t : { ancho, alto }));
    medir(el.clientWidth, el.clientHeight);
    obs.current = new ResizeObserver(e => medir(Math.floor(e[0].contentRect.width), Math.floor(e[0].contentRect.height)));
    obs.current.observe(el);
  }, []);
  return { ref, ...tam };
}

export type Pista = { x: number; y: number; lineas: string[] } | null;

/** Ficha flotante al pasar el ratón o al enfocar con el teclado. */
export function usePista() {
  const caja = useRef<HTMLDivElement>(null);
  const [pista, setPista] = useState<Pista>(null);
  const mostrar = useCallback((e: React.MouseEvent | React.FocusEvent, lineas: string[]) => {
    const c = caja.current?.getBoundingClientRect();
    if (!c) return;
    const o = (e.target as Element).getBoundingClientRect();
    const x = "clientX" in e ? e.clientX - c.left : o.left - c.left + o.width / 2;
    const y = "clientY" in e ? e.clientY - c.top : o.top - c.top;
    setPista({ x: Math.min(x + 12, Math.max(0, c.width - 190)), y: y + 12, lineas });
  }, []);
  const ocultar = useCallback(() => setPista(null), []);
  const nodo = pista && (
    <div className="pista" role="tooltip" style={{ left: pista.x, top: pista.y }}>
      {pista.lineas.map((l, i) => <div key={i}>{l}</div>)}
    </div>
  );
  return { caja, mostrar, ocultar, nodo };
}

/** Atributos de una marca: ratón, teclado (Enter o espacio), ficha y selección. */
export function marca(
  i: Interaccion, punto: Valor[], texto: string[], pista: ReturnType<typeof usePista>, clase: string,
) {
  return {
    className: `marca ${clase} ${i.estado(punto)}`,
    tabIndex: 0,
    role: "button",
    "aria-label": texto.join(". "),
    onClick: (e: React.MouseEvent) => i.alPulsar(punto, e.ctrlKey || e.metaKey),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); i.alPulsar(punto, e.ctrlKey || e.metaKey); } },
    onMouseMove: (e: React.MouseEvent) => pista.mostrar(e, texto),
    onFocus: (e: React.FocusEvent) => pista.mostrar(e, texto),
    onMouseLeave: pista.ocultar,
    onBlur: pista.ocultar,
  };
}

export function Leyenda({ elementos, ocultas, alternar }: {
  elementos: { nombre: string; clase: string; linea?: boolean }[]; ocultas?: Set<string>; alternar?: (nombre: string) => void;
}) {
  return (
    <div className="leyenda">
      {elementos.map(e => (
        <button key={e.nombre} type="button" className={`leyenda-item ${ocultas?.has(e.nombre) ? "oculta" : ""}`}
          aria-pressed={!ocultas?.has(e.nombre)} onClick={() => alternar?.(e.nombre)} disabled={!alternar}>
          <svg width="12" height="12" aria-hidden="true"><rect x="0" y={e.linea ? 5 : 0} width="12" height={e.linea ? 3 : 12} rx="2" className={`relleno ${e.clase}`} /></svg>
          {e.nombre}
        </button>
      ))}
    </div>
  );
}

export type Datos = { res: ResultadoConsulta | null; cargando: boolean; error: string };

/** Ejecuta una consulta y la repite cuando cambia (o cuando se recargan los datos del modelo). Ignora respuestas atrasadas. */
export function useConsulta(modeloId: number, consulta: ConsultaModelo | null, version: string): Datos {
  const clave = consulta ? JSON.stringify(consulta) : "";
  const [d, setD] = useState<Datos>({ res: null, cargando: false, error: "" });
  useEffect(() => {
    if (!clave) { setD({ res: null, cargando: false, error: "" }); return; }
    let vigente = true;
    setD(x => ({ ...x, cargando: true, error: "" }));
    api.consultar(modeloId, JSON.parse(clave) as ConsultaModelo)
      .then(res => { if (vigente) setD({ res, cargando: false, error: "" }); })
      .catch(e => { if (vigente) setD({ res: null, cargando: false, error: e instanceof Error ? e.message : "Error al consultar." }); });
    return () => { vigente = false; };
  }, [modeloId, clave, version]);
  return d;
}
