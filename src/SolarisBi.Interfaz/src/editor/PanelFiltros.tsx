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

/**
 * Tarjeta «Filtros» del informe, a la izquierda del lienzo (en el editor y publicado): las segmentaciones y, abajo,
 * borrar lo filtrado, exportar y elegir qué se ve. En el editor, además, se añaden filtros desde aquí.
 */
export function PanelFiltros(p: Props) {
  const [menu, setMenu] = useState<"" | "exportar" | "visibles">("");
  const [error, setError] = useState("");

  async function exportar(id: string) {
    setError("");
    try { await p.alExportar(id); setMenu(""); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo exportar."); }
  }

  return (
    <aside className="tarjeta-filtros" aria-label="Filtros">
      <header className="panel-cab">
        <h2>Filtros</h2>
        <button type="button" className="btn compacto boton-plegar" aria-label="Plegar los filtros" title="Plegar" onClick={p.plegar}>‹</button>
      </header>
      <div className="panel-cuerpo panel-filtros">
        {p.cuantos === 0 && <p className="suave panel-nota">{p.alAnadir ? "Añade un filtro y elige su campo, o arrastra un campo hasta él." : "Esta página no tiene filtros."}</p>}
        {p.children}
        {p.alAnadir && <button type="button" className="btn btn-anadir-filtro" onClick={p.alAnadir}>+ Añadir filtro</button>}

        <div className="filtros-pie">
          <button type="button" className="btn principal" disabled={!p.hayFiltros} onClick={p.alBorrar}>Borrar filtros</button>
          <button type="button" className="btn" aria-expanded={menu === "exportar"} disabled={!p.exportables.length}
            onClick={() => { setError(""); setMenu(menu === "exportar" ? "" : "exportar"); }}>Exportar</button>
          {menu === "exportar" && (
            <div className="menu-filtros" role="group" aria-label="Qué exportar a CSV">
              {p.exportables.map(e => <button key={e.id} type="button" onClick={() => exportar(e.id)}>{e.titulo} <small>CSV</small></button>)}
            </div>
          )}
          {error && <p className="aviso error" role="alert">{error}</p>}
          <button type="button" className="btn" aria-expanded={menu === "visibles"} disabled={!p.ocultables.length}
            onClick={() => setMenu(menu === "visibles" ? "" : "visibles")}>Qué se ve</button>
          {menu === "visibles" && (
            <div className="menu-filtros" role="group" aria-label="Qué se ve en la página">
              {p.ocultables.map(e => (
                <label key={e.id} className="casilla"><input type="checkbox" checked={e.visible} onChange={() => p.alAlternar(e.id)} /> {e.titulo}</label>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

/** «Más filtros»: los filtros que se dejan plegados. Empieza abierto si alguno de ellos está filtrando. */
export function MasFiltros({ activos, children }: { activos: boolean; children: ReactNode }) {
  const [abierto, setAbierto] = useState(activos);
  return (
    <details className="mas-filtros" open={abierto} onToggle={e => setAbierto(e.currentTarget.open)}>
      <summary>Más filtros</summary>
      <div className="mas-filtros-cuerpo">{children}</div>
    </details>
  );
}
