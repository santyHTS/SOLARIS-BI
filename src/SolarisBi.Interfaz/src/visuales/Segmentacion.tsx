import { useEffect, useRef, useState } from "react";
import type { ResultadoConsulta } from "../api";
import { claveValor } from "./consulta";

type Props = { titulo: string; res: ResultadoConsulta; elegidos: (string | null)[]; cambiar: (v: (string | null)[]) => void };

/** Segmentación en cascada: solo ofrece los valores que existen con el resto de filtros aplicados. */
export function Segmentacion({ titulo, res, elegidos, cambiar }: Props) {
  const [buscar, setBuscar] = useState("");
  const disponibles = res.filas.map(f => claveValor(f[0]));
  // Lo ya elegido se sigue mostrando aunque otro filtro lo haya dejado sin datos, para poder quitarlo.
  const sinDatos = elegidos.filter(e => !disponibles.includes(e));
  const todos = [...disponibles, ...sinDatos];
  const visibles = todos.filter(x => (x ?? "(vacío)").toLowerCase().includes(buscar.toLowerCase()));

  function alternar(x: string | null) {
    if (elegidos.includes(x)) cambiar(elegidos.filter(e => e !== x));
    // «(vacío)» se filtra con otro operador: no se combina con otros valores.
    else if (x === null || elegidos.includes(null)) cambiar([x]);
    else cambiar([...elegidos, x]);
  }

  return (
    <div className="segmentacion">
      {todos.length > 8 && <input aria-label={`Buscar en ${titulo}`} placeholder="Buscar…" value={buscar} onChange={e => setBuscar(e.target.value)} />}
      <div className="segmentacion-lista" role="group" aria-label={titulo}>
        {visibles.slice(0, 200).map(x => (
          <label key={x ?? "\u0000vacio"} className={sinDatos.includes(x) ? "suave" : ""}>
            <input type="checkbox" checked={elegidos.includes(x)} onChange={() => alternar(x)} /> {x ?? "(vacío)"}{sinDatos.includes(x) ? " (sin datos)" : ""}
          </label>
        ))}
        {visibles.length === 0 && <span className="suave">Sin valores.</span>}
      </div>
      {visibles.length > 200 && <small className="suave">Se muestran 200 de {visibles.length}: usa el buscador.</small>}
      {res.truncado && <small className="suave">Hay más de 1000 valores distintos.</small>}
      {elegidos.length > 0 && <button type="button" className="btn compacto" onClick={() => cambiar([])}>Borrar selección ({elegidos.length})</button>}
    </div>
  );
}

export const resumenElegidos = (elegidos: (string | null)[]) =>
  elegidos.length === 0 ? "Todos" : elegidos.length === 1 ? elegidos[0] ?? "(vacío)" : `${elegidos.length} seleccionados`;

/** Desplegable con varios valores. Se abre dentro del panel (no flota) para que el panel no lo recorte. */
export function Desplegable(p: Props) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);
  return (
    <div className="desplegable" ref={caja} onKeyDown={e => { if (e.key === "Escape") setAbierto(false); }}>
      <button type="button" className="desplegable-boton" aria-expanded={abierto} aria-label={`${p.titulo}: ${resumenElegidos(p.elegidos)}`} onClick={() => setAbierto(!abierto)}>
        <span>{resumenElegidos(p.elegidos)}</span><span aria-hidden="true">{abierto ? "▴" : "▾"}</span>
      </button>
      {abierto && <Segmentacion {...p} />}
    </div>
  );
}

/** Dos fechas: desde y hasta (las dos incluidas). */
export function RangoFechas({ titulo, elegidos, cambiar }: Omit<Props, "res">) {
  const desde = elegidos[0] ?? "", hasta = elegidos[1] ?? "";
  const poner = (d: string, h: string) => cambiar(d || h ? [d, h] : []);
  return (
    <div className="rango-fechas" role="group" aria-label={titulo}>
      <input type="date" aria-label={`${titulo}: desde`} value={desde} max={hasta || undefined} onChange={e => poner(e.target.value, hasta)} />
      <input type="date" aria-label={`${titulo}: hasta`} value={hasta} min={desde || undefined} onChange={e => poner(desde, e.target.value)} />
    </div>
  );
}
