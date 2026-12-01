import { useId, useLayoutEffect, useRef, useState } from "react";
import { aplicar, colorear, contextoEn, llamadaEn, sugerencias, type Contexto, type Datos, type Sugerencia } from "./autocompletado";
import { funcion } from "./funciones";

type Props = {
  valor: string;
  cambiar: (v: string) => void;
  datos: Datos;
  /** Intro (con la lista de sugerencias cerrada): dar la medida por terminada. Mayús+Intro hace salto de línea. */
  alConfirmar?: () => void;
  etiqueta: string;
  marcador?: string;
  foco?: boolean;
};

const ICONO: Record<Sugerencia["tipo"], string> = { funcion: "ƒ", campo: "▦", medida: "Σ", tabla: "▤" };

/**
 * Cuadro para escribir una fórmula: colorea cálculos, campos y medidas, propone funciones, campos y medidas mientras se escribe
 * (Intro o Tab para completar, flechas para elegir, Ctrl+Espacio para abrir la lista) y enseña la estructura de la función en la que se está.
 */
export function CampoFormula({ valor, cambiar, datos, alConfirmar, etiqueta, marcador, foco }: Props) {
  const id = useId().replace(/:/g, "");
  const area = useRef<HTMLTextAreaElement>(null);
  const color = useRef<HTMLPreElement>(null);
  const marca = useRef<HTMLSpanElement>(null);
  const [cursor, setCursor] = useState(valor.length);
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [indice, setIndice] = useState(0);
  const [posLista, setPosLista] = useState({ x: 0, y: 0 });
  const lista = ctx ? sugerencias(ctx, datos) : [];
  const abierta = lista.length > 0;
  const elegida = abierta ? lista[Math.min(indice, lista.length - 1)] : null;

  useLayoutEffect(() => { if (foco) area.current?.focus(); }, [foco]);
  // Tras completar, el cursor se coloca en cuanto cambia el texto (antes de la siguiente tecla), no un fotograma después.
  const cursorPendiente = useRef<number | null>(null);
  useLayoutEffect(() => {
    const p = cursorPendiente.current;
    if (p !== null && area.current) { area.current.focus(); area.current.setSelectionRange(p, p); cursorPendiente.current = null; }
  }, [valor]);
  // La lista sale bajo el cursor: se mide con una copia invisible del texto hasta el cursor.
  useLayoutEffect(() => {
    const m = marca.current, a = area.current;
    if (m && a) setPosLista({ x: Math.min(m.offsetLeft, a.clientWidth - 260), y: m.offsetTop + 20 - a.scrollTop });
  }, [cursor, valor, abierta]);

  function actualizar(texto: string, pos: number, forzado = false) {
    setCursor(pos);
    const c = contextoEn(texto, pos, forzado);
    // Solo se abre sola cuando hay algo escrito (o dentro de un corchete); con Ctrl+Espacio, siempre.
    setCtx(c && (forzado || c.prefijo.length > 0 || c.tipo !== "nombre") ? c : null);
    setIndice(0);
  }

  function completar(s: Sugerencia) {
    if (!ctx) return;
    const r = aplicar(valor, ctx, s);
    cursorPendiente.current = r.cursor;
    setCursor(r.cursor);
    setCtx(null);
    cambiar(r.texto);
  }

  function tecla(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const pos = e.currentTarget.selectionStart;
    if (abierta) {
      if (e.key === "ArrowDown") { e.preventDefault(); setIndice(i => (i + 1) % lista.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setIndice(i => (i - 1 + lista.length) % lista.length); return; }
      if ((e.key === "Enter" || e.key === "Tab") && elegida) { e.preventDefault(); completar(elegida); return; }
      if (e.key === "Escape") { e.preventDefault(); setCtx(null); return; }
    }
    if (e.key === " " && e.ctrlKey) { e.preventDefault(); actualizar(valor, pos, true); return; }
    if (e.key === "Enter" && !e.shiftKey && alConfirmar) { e.preventDefault(); alConfirmar(); return; }
  }

  // Si el siguiente carácter ya es el «)» que se escribe (el que puso el autocompletado), se salta en vez de duplicarlo.
  // Se mira en «beforeinput» para que valga también con teclados del móvil y texto dictado, que no envían la tecla.
  const datosTecla = useRef({ valor, actualizar });
  useLayoutEffect(() => { datosTecla.current = { valor, actualizar }; });
  useLayoutEffect(() => {
    const a = area.current;
    if (!a) return;
    const antes = (e: InputEvent) => {
      const pos = a.selectionStart;
      if (e.inputType === "insertText" && e.data === ")" && a.selectionEnd === pos && datosTecla.current.valor[pos] === ")") {
        e.preventDefault();
        a.setSelectionRange(pos + 1, pos + 1);
        datosTecla.current.actualizar(datosTecla.current.valor, pos + 1);
      }
    };
    a.addEventListener("beforeinput", antes);
    return () => a.removeEventListener("beforeinput", antes);
  }, []);

  const llamada = llamadaEn(valor, cursor);
  const f = elegida?.tipo === "funcion" ? funcion(elegida.etiqueta) : llamada ? funcion(llamada.funcion) : undefined;

  return (
    <div className="campo-formula">
      <div className="formula-caja">
        <pre className="formula-color" ref={color} aria-hidden="true">
          {colorear(valor).map((s, i) => <span key={i} className={`tk-${s.clase}`}>{s.texto}</span>)}{"\n"}
        </pre>
        <pre className="formula-color formula-espejo" aria-hidden="true">{valor.slice(0, cursor)}<span ref={marca}>|</span></pre>
        <textarea ref={area} className="formula-texto" rows={4} spellCheck={false} autoComplete="off" value={valor} placeholder={marcador}
          aria-label={etiqueta} role="combobox" aria-autocomplete="list" aria-expanded={abierta} aria-controls={`sug-${id}`}
          aria-activedescendant={abierta ? `sug-${id}-${Math.min(indice, lista.length - 1)}` : undefined}
          onChange={e => { cambiar(e.target.value); actualizar(e.target.value, e.target.selectionStart); }}
          onKeyDown={tecla}
          onKeyUp={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) || (!abierta && ["ArrowUp", "ArrowDown"].includes(e.key))) actualizar(valor, e.currentTarget.selectionStart); }}
          onClick={e => actualizar(valor, e.currentTarget.selectionStart)}
          onBlur={() => window.setTimeout(() => setCtx(null), 150)}
          onScroll={e => { if (color.current) { color.current.scrollTop = e.currentTarget.scrollTop; color.current.scrollLeft = e.currentTarget.scrollLeft; } }} />
        {abierta && (
          <ul className="sugerencias" id={`sug-${id}`} role="listbox" aria-label="Sugerencias" style={{ left: Math.max(0, posLista.x), top: posLista.y }}>
            {lista.map((s, i) => (
              <li key={`${s.tipo}${s.etiqueta}`} id={`sug-${id}-${i}`} role="option" aria-selected={s === elegida}
                className={`sugerencia tipo-${s.tipo}`} onMouseDown={e => { e.preventDefault(); completar(s); }} onMouseEnter={() => setIndice(i)}>
                <span className="icono-sug" aria-hidden="true">{ICONO[s.tipo]}</span>
                <span className="etiqueta-sug">{s.etiqueta}</span>
                <span className="detalle-sug">{s.tipo === "funcion" ? s.detalle.slice(s.etiqueta.length) : s.detalle}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="ayuda-formula" aria-live="polite">
        {f ? (
          <>
            <code className="firma">
              <span className="tk-funcion">{f.nombre}</span>(
              {f.args.map((a, i) => <span key={i}>{i > 0 && ", "}<span className={!elegida && llamada?.argumento === i ? "arg-actual" : ""}>{a}</span></span>)})
            </code>
            <span>{f.descripcion}</span>
            <span className="suave">Ejemplo: <code>{f.ejemplo}</code></span>
          </>
        ) : elegida ? (
          <><b>{elegida.etiqueta}</b><span className="suave">{elegida.detalle}{elegida.descripcion ? ` · ${elegida.descripcion}` : ""}</span></>
        ) : (
          <span className="suave">Escribe y elige con <kbd>Intro</kbd> o <kbd>Tab</kbd> · <kbd>Ctrl</kbd>+<kbd>Espacio</kbd> abre la lista · <kbd>Intro</kbd> termina la medida · <kbd>Mayús</kbd>+<kbd>Intro</kbd> salto de línea.</span>
        )}
      </div>
    </div>
  );
}
