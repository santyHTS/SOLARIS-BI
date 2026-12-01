import { useEffect, useRef, type ReactNode } from "react";

/** Ventana modal del navegador: atrapa el foco y se cierra con Escape. */
export function Dialogo({ titulo, cerrar, children, ancho }: { titulo: string; cerrar: () => void; children: ReactNode; ancho?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`asistente dialogo ${ancho ? "ancho" : ""}`} aria-label={titulo} onCancel={e => { e.preventDefault(); cerrar(); }}>
      <header className="asistente-cab">
        <h2>{titulo}</h2>
        <button type="button" className="btn compacto" aria-label="Cerrar" onClick={cerrar}>✕</button>
      </header>
      <div className="asistente-cuerpo">{children}</div>
    </dialog>
  );
}
