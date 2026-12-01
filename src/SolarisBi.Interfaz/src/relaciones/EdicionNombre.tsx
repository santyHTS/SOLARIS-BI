import { useEffect, useRef, useState } from "react";

type Props = {
  valor: string;
  /** Devuelve el motivo si el nombre no vale; null si se aplicó. */
  aplicar: (nuevo: string) => string | null;
  cerrar: () => void;
  etiqueta: string;
  className?: string;
};

/** Campo para cambiar un nombre en su sitio: Intro confirma, Escape cancela y el error sale junto al campo. */
export function EdicionNombre({ valor, aplicar, cerrar, etiqueta, className }: Props) {
  const [texto, setTexto] = useState(valor);
  const [error, setError] = useState("");
  const [procesando, setProcesando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  // Al cerrar se desmonta el campo y el navegador puede avisar de que pierde el foco: no se aplica dos veces.
  const terminado = useRef(false);
  useEffect(() => { campo.current?.focus(); campo.current?.select(); }, []);

  const salir = () => { terminado.current = true; cerrar(); };
  function confirmar() {
    if (terminado.current) return;
    if (texto.trim() === valor) { salir(); return; }
    setProcesando(true);
    const e = aplicar(texto.trim());
    setProcesando(false);
    if (e) setError(e); else salir();
  }

  return (
    <span className={`edicion-nombre ${className ?? ""}`}>
      <input ref={campo} aria-label={etiqueta} value={texto} aria-invalid={!!error} aria-describedby={error ? "edicion-error" : undefined}
        onChange={e => { setTexto(e.target.value); setError(""); }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); confirmar(); }
          if (e.key === "Escape") { e.preventDefault(); salir(); }
        }}
        onBlur={() => { if (!error) confirmar(); }} onPointerDown={e => e.stopPropagation()} disabled={procesando} />
      {procesando && <span className="suave" role="status">Aplicando…</span>}
      {error && <span id="edicion-error" className="edicion-error" role="alert">{error}</span>}
    </span>
  );
}
