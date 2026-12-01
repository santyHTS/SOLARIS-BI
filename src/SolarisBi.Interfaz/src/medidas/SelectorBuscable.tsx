import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type Opcion = { valor: string; etiqueta: string; grupo?: string; detalle?: string };

type Props = {
  valor: string; opciones: Opcion[]; alElegir: (valor: string) => void;
  /** Lo que se ve en el botón cuando ya hay algo elegido (por defecto, su etiqueta). */
  ficha?: ReactNode;
  marcador: string; etiqueta: string; className?: string;
  /** Las opciones se piden al abrir (por ejemplo, los valores de un campo). */
  cargar?: () => Promise<Opcion[]>;
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Un botón que abre una lista con buscador: se escribe para filtrar y se elige con el ratón o con las flechas e Intro. */
export function SelectorBuscable({ valor, opciones, alElegir, ficha, marcador, etiqueta, className, cargar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [activa, setActiva] = useState(0);
  const [cargadas, setCargadas] = useState<Opcion[] | null>(null);
  const [error, setError] = useState("");
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  function abrir() {
    setAbierto(true); setTexto(""); setActiva(0);
    if (cargar && cargadas === null) cargar().then(setCargadas).catch(e => setError(e instanceof Error ? e.message : "No se pudo leer la lista."));
  }
  const todas = cargar ? cargadas ?? [] : opciones;
  const lista = todas.filter(o => sinTildes(`${o.etiqueta} ${o.grupo ?? ""}`).includes(sinTildes(texto.trim()))).slice(0, 300);
  const elegida = todas.find(o => o.valor === valor) ?? opciones.find(o => o.valor === valor);
  const tomar = (o: Opcion) => { alElegir(o.valor); setAbierto(false); };

  return (
    <div className={`selector-buscable ${className ?? ""}`} ref={caja}>
      <button type="button" className={`selector-boton ${valor ? "" : "vacio"}`} aria-haspopup="listbox" aria-expanded={abierto} aria-label={`${etiqueta}: ${elegida?.etiqueta ?? (valor || "sin elegir")}`}
        onClick={() => (abierto ? setAbierto(false) : abrir())}>
        {valor ? ficha ?? elegida?.etiqueta ?? valor : marcador}<span className="flecha" aria-hidden="true">▾</span>
      </button>
      {abierto && (
        <div className="selector-panel">
          <input autoFocus aria-label={`Buscar: ${etiqueta}`} placeholder="Escribe para buscar…" value={texto} aria-controls={id}
            onChange={e => { setTexto(e.target.value); setActiva(0); }}
            onKeyDown={e => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActiva(i => Math.min(i + 1, lista.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActiva(i => Math.max(i - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); if (lista[activa]) tomar(lista[activa]); }
              else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setAbierto(false); }
            }} />
          <ul id={id} role="listbox" aria-label={etiqueta}>
            {lista.map((o, i) => (
              <li key={o.valor} role="option" aria-selected={i === activa} className={o.valor === valor ? "elegida" : ""}
                onPointerEnter={() => setActiva(i)} onClick={() => tomar(o)}>
                <span className="nombre">{o.etiqueta}</span>{(o.grupo || o.detalle) && <small>{o.grupo ?? o.detalle}</small>}
              </li>
            ))}
            {cargar && cargadas === null && !error && <li className="suave nada">Cargando…</li>}
            {error && <li className="nada nivel-error">{error}</li>}
            {(!cargar || cargadas !== null) && !lista.length && <li className="suave nada">{texto.trim() ? `Nada coincide con «${texto.trim()}».` : "No hay nada que elegir."}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
