import { useState } from "react";
import { FormatoPagina } from "./FormatoPagina";
import type { FormatoHoja } from "./hoja";
import type { Pagina } from "./informe";

type Props = {
  paginas: Pagina[]; activa: string; puedeEditar: boolean;
  elegir: (id: string) => void; anadir: () => void; renombrar: (id: string, nombre: string) => void;
  duplicar: (id: string) => void; eliminar: (id: string) => void;
  /** Cambia la hoja de una página o, con `todas`, la de todo el informe. */
  cambiarFormato: (id: string, f: FormatoHoja, todas?: boolean) => void;
};

/** Pestañas de las páginas del informe. */
export function Paginas({ paginas, activa, puedeEditar, elegir, anadir, renombrar, duplicar, eliminar, cambiarFormato }: Props) {
  const [editando, setEditando] = useState<{ id: string; nombre: string } | null>(null);

  const confirmar = () => {
    if (editando && editando.nombre.trim()) renombrar(editando.id, editando.nombre.trim());
    setEditando(null);
  };

  function quitar(p: Pagina) {
    if (p.visuales.length === 0 || window.confirm(`¿Eliminar la página «${p.nombre}» con sus ${p.visuales.length} visuales?`)) eliminar(p.id);
  }

  return (
    <nav className="paginas" aria-label="Páginas del informe">
      <div className="paginas-lista">
        {paginas.map(p => editando?.id === p.id ? (
          <input key={p.id} className="pagina-nombre" aria-label="Nombre de la página" autoFocus maxLength={60} value={editando.nombre}
            onChange={e => setEditando({ id: p.id, nombre: e.target.value })} onBlur={confirmar}
            onKeyDown={e => { if (e.key === "Enter") confirmar(); if (e.key === "Escape") setEditando(null); }} />
        ) : (
          <button key={p.id} type="button" className="pagina" aria-current={p.id === activa ? "page" : undefined}
            onClick={() => elegir(p.id)} onDoubleClick={() => { if (puedeEditar) setEditando({ id: p.id, nombre: p.nombre }); }}>
            {p.nombre}
          </button>
        ))}
        {puedeEditar && <button type="button" className="pagina pagina-mas" aria-label="Añadir página" title="Añadir página" onClick={anadir}>+</button>}
      </div>
      {puedeEditar && (() => {
        const p = paginas.find(x => x.id === activa);
        if (!p) return null;
        return (
          <div className="paginas-acciones" role="group" aria-label={`Acciones de la página ${p.nombre}`}>
            <FormatoPagina formato={p.formato} cambiar={f => cambiarFormato(p.id, f)} aplicarATodas={() => cambiarFormato(p.id, p.formato, true)}
              variasPaginas={paginas.length > 1} />
            <button type="button" className="btn compacto" onClick={() => setEditando({ id: p.id, nombre: p.nombre })}>Renombrar</button>
            <button type="button" className="btn compacto" onClick={() => duplicar(p.id)}>Duplicar</button>
            <button type="button" className="btn compacto" disabled={paginas.length < 2} onClick={() => quitar(p)}>Eliminar</button>
          </div>
        );
      })()}
    </nav>
  );
}
