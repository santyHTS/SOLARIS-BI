import { useState } from "react";
import {
  LADO_MAXIMO, LADO_MINIMO, medidasHoja, NOMBRE_AJUSTAR, NOMBRE_PERSONALIZADO, TAMANOS_HOJA, type FormatoHoja, type Orientacion, type PosicionFiltros, type TamanoHoja,
} from "./hoja";

type Props = {
  formato: FormatoHoja;
  cambiar: (f: FormatoHoja) => void;
  /** Aplica la hoja de esta página a todas las del informe. */
  aplicarATodas: () => void;
  variasPaginas: boolean;
};

const TAMANOS: [TamanoHoja, string][] = [
  ["ajustar", NOMBRE_AJUSTAR],
  ...(Object.entries(TAMANOS_HOJA) as [TamanoHoja, { nombre: string }][]).map(([k, t]): [TamanoHoja, string] => [k, t.nombre]),
  ["personalizado", NOMBRE_PERSONALIZADO],
];

/** Botón «Hoja» de la barra de páginas: tamaño y orientación de la página y dónde van sus filtros. */
export function FormatoPagina({ formato, cambiar, aplicarATodas, variasPaginas }: Props) {
  const [abierto, setAbierto] = useState(false);
  const f = formato;
  const poner = (p: Partial<FormatoHoja>) => cambiar({ ...f, ...p });
  const m = medidasHoja(f);

  return (
    <div className="formato-pagina">
      <button type="button" className="btn compacto" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}
        title="Tamaño, orientación y filtros de esta página">Hoja · {m ? `${m.ancho} × ${m.alto}` : "ancho completo"}</button>
      {abierto && (
        <div className="formato-pagina-panel" role="group" aria-label="Hoja de la página"
          onKeyDown={e => { if (e.key === "Escape") setAbierto(false); }}>
          <label className="campo">Tamaño
            <select value={f.tamano} onChange={e => poner({ tamano: e.target.value as TamanoHoja })}>
              {TAMANOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          {f.tamano === "personalizado" && (
            <div className="dos-valores">
              <label className="campo">Ancho (px)
                <input type="number" min={LADO_MINIMO} max={LADO_MAXIMO} value={f.ancho} onChange={e => poner({ ancho: Number(e.target.value) })} /></label>
              <label className="campo">Alto (px)
                <input type="number" min={LADO_MINIMO} max={LADO_MAXIMO} value={f.alto} onChange={e => poner({ alto: Number(e.target.value) })} /></label>
            </div>
          )}
          {m && <Segmentado etiqueta="Orientación" valor={f.orientacion} cambiar={o => poner({ orientacion: o })}
            opciones={[["horizontal", "Horizontal"], ["vertical", "Vertical"]] as [Orientacion, string][]} />}
          <Segmentado etiqueta="Filtros" valor={f.filtros} cambiar={x => poner({ filtros: x })}
            opciones={[["izquierda", "A la izquierda"], ["arriba", "Arriba, en fila"]] as [PosicionFiltros, string][]} />
          <p className="suave panel-nota">{m ? "La hoja ocupa todo el ancho disponible y mantiene su proporción: los visuales se escalan con ella."
            : "Sin hoja fija: el informe usa todo el ancho de la pantalla y crece hacia abajo, como en SOLARIS."}</p>
          {variasPaginas && <button type="button" className="btn compacto" onClick={aplicarATodas}>Aplicar a todas las páginas</button>}
        </div>
      )}
    </div>
  );
}

function Segmentado<T extends string>({ etiqueta, valor, opciones, cambiar }: { etiqueta: string; valor: T; opciones: [T, string][]; cambiar: (v: T) => void }) {
  return (
    <div className="campo">
      <span className="rotulo">{etiqueta}</span>
      <div className="segmentado" role="radiogroup" aria-label={etiqueta}>
        {opciones.map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={valor === k} onClick={() => cambiar(k)}>{t}</button>
        ))}
      </div>
    </div>
  );
}
