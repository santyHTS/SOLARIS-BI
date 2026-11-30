import { useState, type ReactNode } from "react";

export type ElementoMenu = { id: string; titulo: string };

type Props = {
  children: ReactNode;
  cuantos: number;
  hayFiltros: boolean; alBorrar: () => void;
  exportables: ElementoMenu[]; alExportar: (id: string) => Promise<void>;
  ocultables: (ElementoMenu & { visible: boolean })[]; alAlternar: (id: string) => void;
  alAnadir?: () => void;
  plegar: () => void;
};

/** Panel «Filtros» de la página: las segmentaciones y, abajo, exportar, elegir qué se ve y borrar lo filtrado. */
export function PanelFiltros(p: Props) {
  const [menu, setMenu] = useState<"" | "exportar" | "visibles">("");
  const [error, setError] = useState("");

  async function exportar(id: string) {
    setError("");
    try { await p.alExportar(id); setMenu(""); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo exportar."); }
  }

  return (
    <aside className="panel-lateral panel-filtros-lateral" aria-label="Filtros">
      <header className="panel-cab">
        <h2>Filtros</h2>
        <button type="button" className="btn compacto" aria-label="Plegar el panel de filtros" onClick={p.plegar}>»</button>
      </header>
      <div className="panel-cuerpo panel-filtros">
        {p.cuantos === 0 && <p className="suave panel-nota">{p.alAnadir ? "Añade un filtro y elige su campo, o arrastra un campo hasta él." : "Esta página no tiene filtros."}</p>}
        {p.children}
        {p.alAnadir && <button type="button" className="btn btn-anadir-filtro" onClick={p.alAnadir}>+ Añadir filtro</button>}

        <div className="filtros-pie">
          <button type="button" className="btn principal" aria-expanded={menu === "exportar"} disabled={!p.exportables.length}
            onClick={() => { setError(""); setMenu(menu === "exportar" ? "" : "exportar"); }}>Exportar</button>
          {menu === "exportar" && (
            <div className="menu-filtros" role="group" aria-label="Qué exportar a CSV">
              {p.exportables.map(e => <button key={e.id} type="button" onClick={() => exportar(e.id)}>{e.titulo} <small>CSV</small></button>)}
            </div>
          )}
          {error && <p className="aviso error" role="alert">{error}</p>}
          <button type="button" className="btn" aria-expanded={menu === "visibles"} disabled={!p.ocultables.length}
            onClick={() => setMenu(menu === "visibles" ? "" : "visibles")}>Tablas visibles</button>
          {menu === "visibles" && (
            <div className="menu-filtros" role="group" aria-label="Qué se ve en la página">
              {p.ocultables.map(e => (
                <label key={e.id} className="casilla"><input type="checkbox" checked={e.visible} onChange={() => p.alAlternar(e.id)} /> {e.titulo}</label>
              ))}
            </div>
          )}
          <button type="button" className="btn" disabled={!p.hayFiltros} onClick={p.alBorrar}>Borrar filtros</button>
        </div>
      </div>
    </aside>
  );
}
