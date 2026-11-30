import { useEffect, useRef, useState } from "react";

type Accion = { texto: string; hacer: () => void };

/** El menú «⋯» de un visual. Se cierra al pulsar fuera o con Escape. */
export function MenuVisual({ titulo, acciones }: { titulo: string; acciones: Accion[] }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  return (
    // Lo que se pulsa en el menú no selecciona el visual.
    <div className={`menu-visual ${abierto ? "abierto" : ""}`} ref={caja} onClick={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setAbierto(false); } }}>
      <button type="button" className="menu-boton" aria-label={`Opciones de «${titulo}»`} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>⋯</button>
      {abierto && (
        <ul>
          {acciones.map(a => <li key={a.texto}><button type="button" onClick={() => { setAbierto(false); a.hacer(); }}>{a.texto}</button></li>)}
        </ul>
      )}
    </div>
  );
}
