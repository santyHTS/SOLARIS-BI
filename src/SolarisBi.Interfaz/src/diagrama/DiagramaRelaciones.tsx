import { useEffect, useMemo, useRef, useState } from "react";
import type { Catalogo, DefinicionModelo, EstadoActualizacion, Relacion } from "../api";
import { altoDe, ANCHO_TABLA, centroDeFila, columnasVisibles, disponer, trazar, type Posicion } from "./geometria";
import { FichaRelacion } from "./FichaRelacion";

type Props = {
  def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void; catalogo: Catalogo | null;
  estado: EstadoActualizacion | null; puedeEditar: boolean;
};

export const claveRelacion = (r: { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string }) =>
  `${r.desdeTabla}[${r.desdeColumna}]→${r.haciaTabla}[${r.haciaColumna}]`.toLowerCase();

type Gesto =
  | { tipo: "tabla"; nombre: string; x: number; y: number; origen: Posicion; actual: Posicion }
  | { tipo: "union"; tabla: string; columna: string; inicio: Posicion; punta: Posicion };

/** El modelo como diagrama: cada tabla es una tarjeta y cada relación una línea entre dos columnas. */
export function DiagramaRelaciones({ def, cambiar, catalogo, estado, puedeEditar }: Props) {
  const [zoom, setZoom] = useState(1);
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [elegida, setElegida] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const capa = useRef<HTMLDivElement>(null);
  const actual = useRef<Gesto | null>(null);

  // Cada tabla con sus columnas: las cargadas o, si no hay datos, al menos las que usan las relaciones.
  const tablas = def.tablas.map(t => {
    const usadas = new Set(def.relaciones.flatMap(r => [
      ...(r.desdeTabla === t.nombre ? [r.desdeColumna] : []), ...(r.haciaTabla === t.nombre ? [r.haciaColumna] : []),
    ]));
    const cargadas = catalogo?.tablas.find(x => x.nombre === t.nombre);
    const todas = cargadas?.cargada ? cargadas.columnas.map(c => c.nombre) : [...usadas];
    const { visibles, ocultas } = columnasVisibles(todas, usadas, abiertas.has(t.nombre));
    const conBoton = ocultas > 0 || abiertas.has(t.nombre);
    return { ...t, usadas, columnas: visibles, ocultas, conBoton, alto: altoDe(Math.max(1, visibles.length), conBoton), cargada: !!cargadas?.cargada };
  });
  // La colocación automática solo se calcula para lo que todavía no tiene sitio.
  const automatica = useMemo(() => disponer(tablas.map(t => ({ nombre: t.nombre, alto: t.alto })), def.relaciones),
    [def, catalogo?.cargado]); // eslint-disable-line react-hooks/exhaustive-deps
  const posicionDe = (nombre: string): Posicion => {
    if (gesto?.tipo === "tabla" && gesto.nombre === nombre) return gesto.actual;
    return def.tablas.find(t => t.nombre === nombre)?.posicion ?? automatica[nombre] ?? { x: 40, y: 40 };
  };

  /** Al guardar una posición se guardan todas, para que las demás no salten al recalcular. */
  const guardarPosiciones = (cambios: Record<string, Posicion>) =>
    cambiar({ ...def, tablas: def.tablas.map(t => ({ ...t, posicion: cambios[t.nombre] ?? posicionDe(t.nombre) })) });
  const redondear = (p: Posicion) => ({ x: Math.max(0, Math.min(20000, Math.round(p.x))), y: Math.max(0, Math.min(20000, Math.round(p.y))) });

  const enCapa = (e: { clientX: number; clientY: number }): Posicion => {
    const r = capa.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };

  function unir(desdeTabla: string, desdeColumna: string, haciaTabla: string, haciaColumna: string) {
    const nueva: Relacion = { desdeTabla, desdeColumna, haciaTabla, haciaColumna, cardinalidad: "muchos-uno", direccion: "simple", activa: true };
    const contraria = { desdeTabla: haciaTabla, desdeColumna: haciaColumna, haciaTabla: desdeTabla, haciaColumna: desdeColumna };
    if (def.relaciones.some(r => claveRelacion(r) === claveRelacion(nueva) || claveRelacion(r) === claveRelacion(contraria))) {
      setAviso("Esas dos columnas ya están relacionadas.");
      return;
    }
    setAviso("");
    cambiar({ ...def, relaciones: [...def.relaciones, nueva], tablas: def.tablas.map(t => ({ ...t, posicion: posicionDe(t.nombre) })) });
    setElegida(claveRelacion(nueva));
  }

  const datos = useRef({ enCapa, unir, guardarPosiciones, zoom });
  useEffect(() => { datos.current = { enCapa, unir, guardarPosiciones, zoom }; });
  const enGesto = gesto !== null;
  useEffect(() => {
    if (!enGesto) return;
    const mover = (e: PointerEvent) => {
      const g = actual.current;
      if (!g) return;
      actual.current = g.tipo === "tabla"
        ? { ...g, actual: redondear({ x: g.origen.x + (e.clientX - g.x) / datos.current.zoom, y: g.origen.y + (e.clientY - g.y) / datos.current.zoom }) }
        : { ...g, punta: datos.current.enCapa(e) };
      setGesto(actual.current);
    };
    const soltar = (e: PointerEvent) => {
      const g = actual.current;
      actual.current = null;
      setGesto(null);
      if (!g) return;
      if (g.tipo === "tabla") {
        if (g.actual.x !== g.origen.x || g.actual.y !== g.origen.y) datos.current.guardarPosiciones({ [g.nombre]: g.actual });
        return;
      }
      const destino = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-columna]");
      if (destino && destino.dataset.tabla !== g.tabla) datos.current.unir(g.tabla, g.columna, destino.dataset.tabla!, destino.dataset.columna!);
    };
    const cancelar = () => { actual.current = null; setGesto(null); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") cancelar(); };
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
  }, [enGesto]); // eslint-disable-line react-hooks/exhaustive-deps

  function arrancar(g: Gesto, e: React.PointerEvent) {
    if (!puedeEditar || e.button !== 0) return;
    e.preventDefault();
    actual.current = g;
    setGesto(g);
  }

  function moverConTeclas(e: React.KeyboardEvent, nombre: string) {
    const paso = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!paso || !puedeEditar) return;
    e.preventDefault();
    const p = posicionDe(nombre);
    guardarPosiciones({ [nombre]: redondear({ x: p.x + paso[0], y: p.y + paso[1] }) });
  }

  const organizar = () => guardarPosiciones(disponer(tablas.map(t => ({ nombre: t.nombre, alto: t.alto })), def.relaciones));

  const estados = new Map((estado?.relaciones ?? []).map(r => [claveRelacion(r), r]));
  const lineas = def.relaciones.flatMap((r, indice) => {
    const a = tablas.find(t => t.nombre === r.desdeTabla), b = tablas.find(t => t.nombre === r.haciaTabla);
    if (!a || !b) return [];
    const par = (x: Relacion) => [x.desdeTabla, x.haciaTabla].sort().join("\u0000");
    const anteriores = def.relaciones.slice(0, indice).filter(x => par(x) === par(r)).length;
    const trazo = trazar(posicionDe(a.nombre), a.columnas.indexOf(r.desdeColumna), posicionDe(b.nombre), b.columnas.indexOf(r.haciaColumna), anteriores * 16);
    return [{ r, indice, trazo, clave: claveRelacion(r), estado: estados.get(claveRelacion(r)) }];
  });
  const ficha = lineas.find(l => l.clave === elegida);

  const ancho = Math.max(900, ...tablas.map(t => posicionDe(t.nombre).x + ANCHO_TABLA + 80));
  const alto = Math.max(520, ...tablas.map(t => posicionDe(t.nombre).y + t.alto + 60));

  if (!def.tablas.length) return <div className="tarjeta vacio"><strong>El modelo no tiene tablas</strong><span className="suave">Añádelas con «Obtener datos».</span></div>;

  return (
    <div className="diagrama">
      <div className="diagrama-barra">
        <span className="suave">{puedeEditar ? "Arrastra una tabla por su nombre para moverla. Para relacionar, arrastra de la columna del lado «muchos» a la del lado «uno»." : "Pulsa una línea para ver la relación."}</span>
        <div className="diagrama-acciones">
          {puedeEditar && <button type="button" className="btn" onClick={organizar}>Organizar automáticamente</button>}
          <button type="button" className="btn" aria-label="Alejar" disabled={zoom <= 0.5} onClick={() => setZoom(z => Math.round((z - 0.1) * 10) / 10)}>−</button>
          <button type="button" className="btn" aria-label="Tamaño real" onClick={() => setZoom(1)}>{Math.round(zoom * 100)} %</button>
          <button type="button" className="btn" aria-label="Acercar" disabled={zoom >= 1.5} onClick={() => setZoom(z => Math.round((z + 0.1) * 10) / 10)}>+</button>
        </div>
      </div>
      {aviso && <p className="aviso atencion" role="status">{aviso}</p>}
      {tablas.some(t => !t.cargada) && <p className="aviso atencion">Las tablas sin datos cargados solo enseñan las columnas que ya están relacionadas.</p>}

      <div className="diagrama-zona">
        <div className="diagrama-marco">
          <div style={{ width: ancho * zoom, height: alto * zoom }}>
            <div className="diagrama-capa" ref={capa} style={{ width: ancho, height: alto, transform: `scale(${zoom})` }}>
              <svg width={ancho} height={alto} className="diagrama-lineas">
                {lineas.map(l => (
                  <g key={l.clave} className={`union ${l.r.activa ? "" : "inactiva"} ${elegida === l.clave ? "elegida" : ""} ${l.estado && !l.estado.valida ? "invalida" : ""}`}
                    role="button" tabIndex={0} aria-label={`Relación de ${l.r.desdeTabla}[${l.r.desdeColumna}] a ${l.r.haciaTabla}[${l.r.haciaColumna}]${l.r.activa ? "" : ", inactiva"}`}
                    onClick={() => setElegida(l.clave)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setElegida(l.clave); } }}>
                    <path d={l.trazo.d} className="union-zona" />
                    <path d={l.trazo.d} className="union-linea" />
                    <circle cx={l.trazo.medio.x} cy={l.trazo.medio.y} r={6} className="union-punto" />
                    <text x={l.trazo.desde.x + l.trazo.desde.sentido * 11} y={l.trazo.desde.y - 6} textAnchor="middle" className="union-lado">{l.r.cardinalidad === "uno-uno" ? "1" : "∗"}</text>
                    <text x={l.trazo.hasta.x + l.trazo.hasta.sentido * 11} y={l.trazo.hasta.y - 6} textAnchor="middle" className="union-lado">1</text>
                  </g>
                ))}
                {gesto?.tipo === "union" && <path className="union-nueva" d={`M ${gesto.inicio.x} ${gesto.inicio.y} L ${gesto.punta.x} ${gesto.punta.y}`} />}
              </svg>

              {tablas.map(t => {
                const p = posicionDe(t.nombre);
                return (
                  <section key={t.nombre} className={`tabla-diagrama ${gesto?.tipo === "tabla" && gesto.nombre === t.nombre ? "moviendo" : ""}`}
                    style={{ left: p.x, top: p.y, width: ANCHO_TABLA }} aria-label={`Tabla ${t.nombre}`}>
                    <button type="button" className="tabla-diagrama-cab" title={puedeEditar ? "Arrastra para mover · flechas del teclado" : t.nombre}
                      onPointerDown={e => arrancar({ tipo: "tabla", nombre: t.nombre, x: e.clientX, y: e.clientY, origen: p, actual: p }, e)}
                      onKeyDown={e => moverConTeclas(e, t.nombre)}>
                      {t.nombre}
                    </button>
                    <ul>
                      {t.columnas.map((c, i) => (
                        <li key={c} data-tabla={t.nombre} data-columna={c} className={t.usadas.has(c) ? "usada" : ""}
                          onPointerDown={e => {
                            const derecha = { x: p.x + ANCHO_TABLA, y: centroDeFila(p, i) };
                            arrancar({ tipo: "union", tabla: t.nombre, columna: c, inicio: derecha, punta: derecha }, e);
                          }}>
                          <span>{c}</span>{puedeEditar && <i aria-hidden="true" />}
                        </li>
                      ))}
                      {t.columnas.length === 0 && <li className="suave">Sin columnas cargadas</li>}
                    </ul>
                    {t.conBoton && (
                      <button type="button" className="tabla-diagrama-mas" aria-expanded={abiertas.has(t.nombre)}
                        onClick={() => setAbiertas(a => { const x = new Set(a); if (x.has(t.nombre)) x.delete(t.nombre); else x.add(t.nombre); return x; })}>
                        {abiertas.has(t.nombre) ? "▴ Ver menos" : `▾ ${t.ocultas} columnas más`}
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        </div>
        {ficha && (
          <FichaRelacion r={ficha.r} estado={ficha.estado} puedeEditar={puedeEditar} cerrar={() => setElegida(null)}
            cambiar={r => { cambiar({ ...def, relaciones: def.relaciones.map((x, i) => (i === ficha.indice ? r : x)) }); setElegida(claveRelacion(r)); }}
            eliminar={() => { cambiar({ ...def, relaciones: def.relaciones.filter((_, i) => i !== ficha.indice) }); setElegida(null); }} />
        )}
      </div>
    </div>
  );
}
