import { useState } from "react";
import type { DefinicionModelo, FiltroConsulta } from "../api";
import type { Visual } from "../visuales/tipos";
import { medidasDe } from "./formulas";
import { ponerEn, pozosDe } from "./pozos";
import { VistaPreviaMedida } from "./VistaPreviaMedida";

type Props = {
  modeloId: number; version: string; def: DefinicionModelo; visual: Visual; filtros: FiltroConsulta[];
  cambiar: (v: Visual) => void; crear: () => void; editar: (nombre: string) => void;
};

/** Las medidas del gráfico seleccionado: su papel, cómo están construidas, y cómo cambiarlas. */
export function MedidasDelVisual({ modeloId, version, def, visual, filtros, cambiar, crear, editar }: Props) {
  const usadas = medidasDe(visual);
  const [abierta, setAbierta] = useState<string | null>(null);
  const claveDe = (i: number) => `${usadas[i].pozo.clave}:${usadas[i].nombre}`;
  // La primera se ve desplegada mientras no se elija otra.
  const elegida = abierta !== null && usadas.some((_, i) => claveDe(i) === abierta) ? abierta : abierta === "" ? "" : usadas.length ? claveDe(0) : "";
  const principal = pozosDe(visual.tipo).find(p => p.acepta === "medida");

  if (!principal) return <p className="suave panel-nota">Este tipo de visual no usa medidas.</p>;

  return (
    <div className="medidas-visual">
      {usadas.length === 0 && <p className="aviso atencion">Este gráfico no tiene ninguna medida.</p>}
      {usadas.map(({ pozo, nombre }, i) => {
        const medida = def.medidas.find(m => m.nombre === nombre);
        const clave = claveDe(i);
        const abiertaEsta = elegida === clave;
        const sustituir = (otra: string) => cambiar(pozo.escribir(visual, pozo.leer(visual).map(x => (x === nombre ? otra : x))));
        return (
          <section key={clave} className={`ficha-medida ${abiertaEsta ? "abierta" : ""}`}>
            <button type="button" className="ficha-cab" aria-expanded={abiertaEsta} onClick={() => setAbierta(abiertaEsta ? "" : clave)}>
              <span className="papel">{pozo.etiqueta}</span>
              <strong>{nombre}</strong>
              <span aria-hidden="true">{abiertaEsta ? "▾" : "▸"}</span>
            </button>
            {abiertaEsta && (
              <div className="ficha-cuerpo">
                {medida
                  ? <VistaPreviaMedida modeloId={modeloId} version={version} def={def} medida={medida} filtros={filtros} />
                  : <p className="aviso error">La medida «{nombre}» ya no existe en el modelo. Elige otra o quítala.</p>}
                <label className="campo">Cambiar por otra medida
                  <select value="" onChange={e => { if (e.target.value) { setAbierta(`${pozo.clave}:${e.target.value}`); sustituir(e.target.value); } }}>
                    <option value="">— elige —</option>
                    {def.medidas.filter(m => !pozo.leer(visual).includes(m.nombre)).map(m => <option key={m.nombre}>{m.nombre}</option>)}
                  </select>
                </label>
                <div className="ficha-acciones">
                  {medida && <button type="button" className="btn compacto" onClick={() => editar(nombre)}>Editar fórmula</button>}
                  <button type="button" className="btn compacto" onClick={() => cambiar(pozo.escribir(visual, pozo.leer(visual).filter(x => x !== nombre)))}>Quitar del gráfico</button>
                </div>
              </div>
            )}
          </section>
        );
      })}
      <select className="pozo-hueco" aria-label="Agregar una medida al gráfico" value=""
        onChange={e => { if (e.target.value) { setAbierta(`${principal.clave}:${e.target.value}`); cambiar(ponerEn(visual, principal, { clase: "medida", nombre: e.target.value, tipo: "" })); } }}>
        <option value="">{usadas.length === 0 ? "Agregar medida…" : principal.varios ? "Agregar otra medida…" : "Cambiar la medida principal…"}</option>
        {def.medidas.filter(m => !principal.leer(visual).includes(m.nombre)).map(m => <option key={m.nombre}>{m.nombre}</option>)}
      </select>
      <button type="button" className="btn" onClick={crear}>+ Crear medida</button>
    </div>
  );
}
