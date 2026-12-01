import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Relacion } from "../api";
import { Icono } from "../editor/Iconos";
import { EdicionNombre } from "../relaciones/EdicionNombre";
import { Indicador } from "../relaciones/Indicador";
import { claveRelacion, extremos, ICONO_NIVEL, parColumnas } from "../relaciones/modelo";
import type { Entorno, Seleccion } from "../relaciones/tipos";
import { altoDe, ANCHO_TABLA, centroDeFila, columnasVisibles, disponer, trazar, type Posicion } from "./geometria";

type Props = {
  entorno: Entorno;
  seleccion: Seleccion;
  /** Pulsar con Ctrl o Mayús suma tablas a la selección (para unificarlas). */
  alSeleccionar: (s: Seleccion, sumar?: boolean) => void;
  /** Al soltar una columna sobre otra no se crea nada: se propone la relación para revisarla. */
  alProponer: (r: { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string }) => void;
  alto: number;
  /** Ficha que se abre sobre la línea elegida (o sobre la relación propuesta). */
  ficha?: ReactNode;
  /** El botón «+ Relación»: elegir las dos columnas en una ventana. */
  alNuevaRelacion?: () => void;
};

type Gesto =
  | { tipo: "tabla"; nombre: string; x: number; y: number; origen: Posicion; actual: Posicion }
  | { tipo: "union"; tabla: string; columna: string; inicio: Posicion; punta: Posicion };

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** El modelo como diagrama: cada tabla es una tarjeta con su estado y cada relación una línea con el suyo. */
export function DiagramaRelaciones({ entorno, seleccion, alSeleccionar, alProponer, alto: altoMarco, ficha, alNuevaRelacion }: Props) {
  const { def, cambiar, catalogo, puedeEditar, estadosTablas, estadosRel } = entorno;
  const [zoom, setZoom] = useState(1);
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const capa = useRef<HTMLDivElement>(null);
  const actual = useRef<Gesto | null>(null);

  const elegidas = seleccion.tipo === "tablas" ? seleccion.tablas : [];
  const relElegida = seleccion.tipo === "relacion" ? seleccion.indice : -1;
  const columnaElegida = seleccion.tipo === "tablas" && seleccion.tablas.length === 1 && seleccion.columna ? { tabla: seleccion.tablas[0], columna: seleccion.columna } : null;
  // Columnas que conviene ver resaltadas: las de la relación elegida o propuesta.
  const resaltadas = new Set<string>();
  const marcar = (t: string, c: string) => resaltadas.add(`${t}[${c}]`.toLowerCase());
  if (seleccion.tipo === "relacion" && def.relaciones[seleccion.indice]) {
    const r = def.relaciones[seleccion.indice];
    marcar(r.desdeTabla, r.desdeColumna); marcar(r.haciaTabla, r.haciaColumna);
  }
  if (seleccion.tipo === "nueva") { marcar(seleccion.desdeTabla, seleccion.desdeColumna); marcar(seleccion.haciaTabla, seleccion.haciaColumna); }
  if (columnaElegida) marcar(columnaElegida.tabla, columnaElegida.columna);

  // Clave «uno» (sin repetidos según la última carga) y clave que apunta a otra tabla (lado «muchos»).
  const claves = new Map<string, "PK" | "FK">();
  for (const r of def.relaciones) {
    claves.set(`${r.haciaTabla}[${r.haciaColumna}]`.toLowerCase(), r.cardinalidad === "muchos-muchos" ? "FK" : "PK");
    const k = `${r.desdeTabla}[${r.desdeColumna}]`.toLowerCase();
    if (!claves.has(k)) claves.set(k, r.cardinalidad === "uno-uno" ? "PK" : "FK");
  }

  // Cada tabla con sus columnas: las cargadas o, si no hay datos, al menos las que usan las relaciones.
  const tablas = def.tablas.map(t => {
    const usadas = new Set(def.relaciones.flatMap(r => [
      ...(igual(r.desdeTabla, t.nombre) ? [r.desdeColumna] : []), ...(igual(r.haciaTabla, t.nombre) ? [r.haciaColumna] : []),
    ]));
    if (columnaElegida && igual(columnaElegida.tabla, t.nombre)) usadas.add(columnaElegida.columna);
    const cargadas = catalogo?.tablas.find(x => igual(x.nombre, t.nombre));
    const todas = cargadas?.cargada ? cargadas.columnas.map(c => c.nombre) : [...usadas];
    const { visibles, ocultas } = columnasVisibles(todas, usadas, abiertas.has(t.nombre));
    const conBoton = ocultas > 0 || abiertas.has(t.nombre);
    return { ...t, usadas, total: todas.length, columnas: visibles, ocultas, conBoton, alto: altoDe(Math.max(1, visibles.length), conBoton), cargada: !!cargadas?.cargada };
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

  function soltarSobre(desdeTabla: string, desdeColumna: string, haciaTabla: string, haciaColumna: string) {
    const nueva: Relacion = { desdeTabla, desdeColumna, haciaTabla, haciaColumna, cardinalidad: "muchos-uno", direccion: "simple", activa: true };
    if (def.relaciones.some(r => parColumnas(r) === parColumnas(nueva))) { setAviso("Esas dos columnas ya están relacionadas."); return; }
    setAviso("");
    alProponer({ desdeTabla, desdeColumna, haciaTabla, haciaColumna });
  }

  const datos = useRef({ enCapa, soltarSobre, guardarPosiciones, zoom });
  useEffect(() => { datos.current = { enCapa, soltarSobre, guardarPosiciones, zoom }; });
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
      if (destino && destino.dataset.tabla !== g.tabla) datos.current.soltarSobre(g.tabla, g.columna, destino.dataset.tabla!, destino.dataset.columna!);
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
    if (!puedeEditar || e.button !== 0 || editando) return;
    e.preventDefault();
    actual.current = g;
    setGesto(g);
  }

  function teclaCabecera(e: React.KeyboardEvent, nombre: string) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alSeleccionar({ tipo: "tablas", tablas: [nombre] }, e.ctrlKey || e.metaKey || e.shiftKey); return; }
    if (e.key === "F2" && puedeEditar) { e.preventDefault(); setEditando(nombre); return; }
    const paso = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (!paso || !puedeEditar) return;
    e.preventDefault();
    const p = posicionDe(nombre);
    guardarPosiciones({ [nombre]: redondear({ x: p.x + paso[0], y: p.y + paso[1] }) });
  }

  const organizar = () => guardarPosiciones(disponer(tablas.map(t => ({ nombre: t.nombre, alto: t.alto })), def.relaciones));

  const lineas = def.relaciones.flatMap((r, indice) => {
    const a = tablas.find(t => igual(t.nombre, r.desdeTabla)), b = tablas.find(t => igual(t.nombre, r.haciaTabla));
    if (!a || !b) return [];
    const par = (x: Relacion) => [x.desdeTabla, x.haciaTabla].map(s => s.toLowerCase()).sort().join("\u0000");
    const anteriores = def.relaciones.slice(0, indice).filter(x => par(x) === par(r)).length;
    const fila = (t: typeof a, c: string) => t.columnas.findIndex(x => igual(x, c));
    const trazo = trazar(posicionDe(a.nombre), fila(a, r.desdeColumna), posicionDe(b.nombre), fila(b, r.haciaColumna), anteriores * 16);
    return [{ r, indice, trazo, estado: estadosRel[indice] }];
  });

  const ancho = Math.max(900, ...tablas.map(t => posicionDe(t.nombre).x + ANCHO_TABLA + 80));
  const alto = Math.max(400, ...tablas.map(t => posicionDe(t.nombre).y + t.alto + 60));

  // Dónde se abre la ficha: en el centro de la línea elegida o entre las dos columnas de la relación propuesta.
  let ancla: Posicion | null = null;
  if (seleccion.tipo === "relacion") ancla = lineas.find(l => l.indice === seleccion.indice)?.trazo.medio ?? null;
  if (seleccion.tipo === "nueva") {
    const a = tablas.find(t => igual(t.nombre, seleccion.desdeTabla)), b = tablas.find(t => igual(t.nombre, seleccion.haciaTabla));
    if (a && b) ancla = trazar(posicionDe(a.nombre), a.columnas.findIndex(x => igual(x, seleccion.desdeColumna)), posicionDe(b.nombre), b.columnas.findIndex(x => igual(x, seleccion.haciaColumna))).medio;
  }

  if (!def.tablas.length) return <div className="tarjeta vacio"><strong>El modelo no tiene tablas</strong><span className="suave">Añádelas con «Obtener datos».</span></div>;

  return (
    <div className="diagrama">
      {aviso && <p className="aviso atencion" role="status">{aviso}</p>}
      <div className="diagrama-contenedor">
      {puedeEditar && columnaElegida && (
        <p className="pista-conectar" role="status">
          <b>{columnaElegida.tabla}[{columnaElegida.columna}]</b> elegida: pulsa una columna de otra tabla para relacionarlas.
          <button type="button" className="enlace" onClick={() => alSeleccionar({ tipo: "nada" })}>Cancelar</button>
        </p>
      )}
      {puedeEditar && alNuevaRelacion && (
        <button type="button" className="btn principal boton-nueva-relacion" onClick={alNuevaRelacion} title="Crear una relación eligiendo las dos columnas">
          <Icono n="mas" /> Relación</button>
      )}
      <div className="diagrama-acciones flotantes">
        {puedeEditar && <button type="button" className="btn compacto" onClick={organizar} title="Organizar automáticamente"><Icono n="organizar" /> Organizar</button>}
        <button type="button" className="btn compacto" aria-label="Alejar" disabled={zoom <= 0.5} onClick={() => setZoom(z => Math.round((z - 0.1) * 10) / 10)}>−</button>
        <button type="button" className="btn compacto" aria-label="Tamaño real" onClick={() => setZoom(1)}>{Math.round(zoom * 100)} %</button>
        <button type="button" className="btn compacto" aria-label="Acercar" disabled={zoom >= 1.5} onClick={() => setZoom(z => Math.round((z + 0.1) * 10) / 10)}>+</button>
      </div>
      <div className="diagrama-marco" style={{ height: altoMarco }} onClick={e => { if (e.target === e.currentTarget) alSeleccionar({ tipo: "nada" }); }}>
        <div className="diagrama-lienzo" style={{ width: ancho * zoom, height: alto * zoom }}>
          {ficha && ancla && (
            // Debajo del centro de la línea, para no tapar las tablas que une.
            <div className="ficha-flotante" style={{ left: Math.max(8, Math.min(ancla.x * zoom - 146, ancho * zoom - 300)), top: ancla.y * zoom + 18 }}
              onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>{ficha}</div>
          )}
          <div className="diagrama-capa" ref={capa} style={{ width: ancho, height: alto, transform: `scale(${zoom})` }}
            onClick={e => { if (e.target === e.currentTarget) alSeleccionar({ tipo: "nada" }); }}>
            <svg width={ancho} height={alto} className="diagrama-lineas">
              {lineas.map(l => {
                const [ld, lh] = extremos(l.r.cardinalidad);
                const nivel = l.estado?.nivel ?? "neutro";
                return (
                  <g key={claveRelacion(l.r) + l.indice} className={`union nivel-${nivel} ${l.r.activa ? "" : "inactiva"} ${relElegida === l.indice ? "elegida" : ""}`}
                    role="button" tabIndex={0}
                    aria-label={`Relación de ${l.r.desdeTabla}[${l.r.desdeColumna}] a ${l.r.haciaTabla}[${l.r.haciaColumna}], ${ld} a ${lh}${l.r.activa ? "" : ", inactiva"}: ${l.estado?.texto ?? "sin comprobar"}`}
                    onClick={() => alSeleccionar({ tipo: "relacion", indice: l.indice })}
                    onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alSeleccionar({ tipo: "relacion", indice: l.indice }); } }}>
                    <title>{`${l.estado?.texto ?? "Sin comprobar"}${l.estado?.detalles.length ? `: ${l.estado.detalles[0]}` : ""}`}</title>
                    <path d={l.trazo.d} className="union-zona" />
                    <path d={l.trazo.d} className="union-linea" />
                    <circle cx={l.trazo.medio.x} cy={l.trazo.medio.y} r={8} className="union-punto" />
                    <text x={l.trazo.medio.x} y={l.trazo.medio.y + 3.5} textAnchor="middle" className="union-icono">{ICONO_NIVEL[nivel]}</text>
                    <text x={l.trazo.desde.x + l.trazo.desde.sentido * 11} y={l.trazo.desde.y - 6} textAnchor="middle" className="union-lado">{ld}</text>
                    <text x={l.trazo.hasta.x + l.trazo.hasta.sentido * 11} y={l.trazo.hasta.y - 6} textAnchor="middle" className="union-lado">{lh}</text>
                  </g>
                );
              })}
              {gesto?.tipo === "union" && <path className="union-nueva" d={`M ${gesto.inicio.x} ${gesto.inicio.y} L ${gesto.punta.x} ${gesto.punta.y}`} />}
            </svg>

            {tablas.map(t => {
              const p = posicionDe(t.nombre);
              const estado = estadosTablas[t.nombre];
              const elegida = elegidas.some(x => igual(x, t.nombre));
              return (
                <section key={t.nombre} className={`tabla-diagrama nivel-${estado?.nivel ?? "neutro"} ${elegida ? "elegida" : ""} ${gesto?.tipo === "tabla" && gesto.nombre === t.nombre ? "moviendo" : ""}`}
                  style={{ left: p.x, top: p.y, width: ANCHO_TABLA }} aria-label={`Tabla ${t.nombre}: ${estado?.texto ?? ""}`}>
                  <div className="tabla-diagrama-cab">
                    {editando === t.nombre ? (
                      <EdicionNombre valor={t.nombre} etiqueta={`Nuevo nombre de la tabla ${t.nombre}`} cerrar={() => setEditando(null)}
                        aplicar={n => { const e = entorno.renombrarTabla(t.nombre, n); if (!e) alSeleccionar({ tipo: "tablas", tablas: [n] }); return e; }} />
                    ) : (
                      <button type="button" className="tabla-diagrama-nombre" aria-pressed={elegida}
                        title={puedeEditar ? "Pulsa para ver la tabla · arrastra para moverla · doble clic o F2 para renombrar" : t.nombre}
                        onPointerDown={e => arrancar({ tipo: "tabla", nombre: t.nombre, x: e.clientX, y: e.clientY, origen: p, actual: p }, e)}
                        onClick={e => alSeleccionar({ tipo: "tablas", tablas: [t.nombre] }, e.ctrlKey || e.metaKey || e.shiftKey)}
                        onDoubleClick={() => { if (puedeEditar) setEditando(t.nombre); }}
                        onKeyDown={e => teclaCabecera(e, t.nombre)}>
                        {t.unificacion && <span className="marca-unificada" title={`Unificada: ${t.unificacion.principal} + ${t.unificacion.secundaria}`} aria-label="Tabla unificada">⧉</span>}
                        <span className="nombre">{t.nombre}</span>
                      </button>
                    )}
                    <span className="tabla-diagrama-info">
                      <span className="suave" title={`${t.total} columnas`}>{t.total}</span>
                      {estado && <Indicador nivel={estado.nivel} texto={estado.texto} titulo={[estado.texto, ...estado.detalles].join("\n")} compacto />}
                    </span>
                  </div>
                  <ul>
                    {t.columnas.map((c, i) => {
                      const ref = `${t.nombre}[${c}]`.toLowerCase();
                      const clave = claves.get(ref);
                      return (
                        <li key={c} data-tabla={t.nombre} data-columna={c} className={`${t.usadas.has(c) ? "usada" : ""} ${resaltadas.has(ref) ? "resaltada" : ""}`}
                          // Con una columna ya elegida, pulsar otra de otra tabla propone la relación entre las dos.
                          onClick={() => puedeEditar && columnaElegida && !igual(columnaElegida.tabla, t.nombre)
                            ? soltarSobre(columnaElegida.tabla, columnaElegida.columna, t.nombre, c)
                            : alSeleccionar({ tipo: "tablas", tablas: [t.nombre], columna: c })}
                          onPointerDown={e => {
                            const derecha = { x: p.x + ANCHO_TABLA, y: centroDeFila(p, i) };
                            arrancar({ tipo: "union", tabla: t.nombre, columna: c, inicio: derecha, punta: derecha }, e);
                          }}>
                          {clave ? <abbr className={`clave ${clave}`} title={clave === "PK" ? "Clave: lado «uno» de una relación (cada valor una sola vez)" : "Clave que apunta a otra tabla (lado «muchos»)"}>{clave}</abbr> : <span className="clave" />}
                          <span className="nombre">{c}</span>{puedeEditar && <i aria-hidden="true" />}
                        </li>
                      );
                    })}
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
      </div>
      <p className="suave pie-vista">{puedeEditar
        ? "Pulsa una línea para ver si su cardinalidad es correcta y cambiarla. Para relacionar: pulsa una columna y luego otra de otra tabla, arrástrala sobre la otra o usa «+ Relación». Doble clic en el nombre de una tabla para renombrarla."
        : "Pulsa una línea para ver su cardinalidad."}</p>
    </div>
  );
}
