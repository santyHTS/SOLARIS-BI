import { useState } from "react";
import type { Visual } from "../visuales/tipos";
import { rotulo } from "./informe";
import { admite, leerArrastre, ponerEn, sePuedeSoltar, type Elemento, type Pozo } from "./pozos";

type Props = { pozo: Pozo; v: Visual; elementos: Elemento[]; cambiar: (v: Visual) => void };

/** Un hueco donde se sueltan campos o medidas. También tiene su lista, para usarlo con el teclado. */
export function PozoCampos({ pozo, v, elementos, cambiar }: Props) {
  const [encima, setEncima] = useState(false);
  const valores = pozo.leer(v);
  const opciones = elementos.filter(e => admite(pozo, e) && !valores.includes(e.nombre));

  return (
    <div className={`pozo-campos ${encima ? "encima" : ""}`}
      onDragOver={e => { if (sePuedeSoltar(e.dataTransfer, pozo)) { e.preventDefault(); setEncima(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false); }}
      onDrop={e => {
        e.preventDefault(); setEncima(false);
        const x = leerArrastre(e.dataTransfer);
        if (x) cambiar(ponerEn(v, pozo, x));
      }}>
      <span className="pozo-titulo">{pozo.etiqueta}</span>
      {valores.length > 0 && (
        <ul className="pozo-fichas">{valores.map((n, i) => (
          <li key={n} title={n}>
            <span>{rotulo(n)}</span>
            {pozo.varios && i > 0 && (
              <button type="button" aria-label={`Subir ${n}`} onClick={() => { const c = [...valores]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; cambiar(pozo.escribir(v, c)); }}>↑</button>
            )}
            <button type="button" aria-label={`Quitar ${n}`} onClick={() => cambiar(pozo.escribir(v, valores.filter(y => y !== n)))}>✕</button>
          </li>
        ))}</ul>
      )}
      <select className="pozo-hueco" aria-label={`Añadir a ${pozo.etiqueta}`} value=""
        onChange={x => { const e = opciones.find(o => o.nombre === x.target.value); if (e) cambiar(ponerEn(v, pozo, e)); }}>
        <option value="">{valores.length && !pozo.varios ? "Cambiar…" : "Agregar campos de datos aquí"}</option>
        {opciones.map(o => <option key={o.nombre} value={o.nombre}>{o.nombre}</option>)}
      </select>
    </div>
  );
}
