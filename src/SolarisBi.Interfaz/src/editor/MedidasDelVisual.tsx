import { useState } from "react";
import type { DefinicionModelo, FiltroConsulta, Medida } from "../api";
import { useConsulta } from "../visuales/comun";
import { formatear } from "../visuales/formato";
import type { Visual } from "../visuales/tipos";
import { medidasDe } from "./formulas";
import { ponerEn, pozosDe, type Pozo } from "./pozos";
import { VistaPreviaMedida } from "./VistaPreviaMedida";

type Props = {
  modeloId: number; version: string; def: DefinicionModelo; visual: Visual; filtros: FiltroConsulta[];
  cambiar: (v: Visual) => void; crear: () => void; editar: (nombre: string) => void;
};

/**
 * Las medidas del gráfico seleccionado, una fila cada una: su papel, su nombre y su valor con los filtros del gráfico.
 * Al desplegar una fila se ve cómo se calcula y se puede editar, cambiar por otra o quitar.
 */
export function MedidasDelVisual({ modeloId, version, def, visual, filtros, cambiar, crear, editar }: Props) {
  const usadas = medidasDe(visual);
  const [abierta, setAbierta] = useState<string | null>(null);
  const principal = pozosDe(visual.tipo).find(p => p.acepta === "medida");

  if (!principal) return <p className="suave panel-nota">Este tipo de visual no usa medidas.</p>;
  const libres = def.medidas.filter(m => !principal.leer(visual).includes(m.nombre));

  return (
    <div className="medidas-visual">
      {usadas.length === 0 && <p className="aviso atencion">Este gráfico todavía no tiene ninguna medida.</p>}
      {usadas.map(({ pozo, nombre }) => {
        const clave = `${pozo.clave}:${nombre}`;
        return (
          <FilaMedida key={clave} modeloId={modeloId} version={version} def={def} visual={visual} filtros={filtros} pozo={pozo} nombre={nombre}
            medida={def.medidas.find(m => m.nombre === nombre)} abierta={abierta === clave} alternar={() => setAbierta(abierta === clave ? null : clave)}
            cambiar={cambiar} editar={editar} alSustituir={otra => setAbierta(`${pozo.clave}:${otra}`)} />
        );
      })}
      <div className="anadir-medida">
        <select aria-label="Añadir una medida al gráfico" value="" disabled={!libres.length}
          onChange={e => { if (e.target.value) { setAbierta(`${principal.clave}:${e.target.value}`); cambiar(ponerEn(visual, principal, { clase: "medida", nombre: e.target.value, tipo: "" })); } }}>
          <option value="">{usadas.length === 0 ? "Añadir medida…" : principal.varios ? "Añadir otra medida…" : "Cambiar la medida…"}</option>
          {libres.map(m => <option key={m.nombre}>{m.nombre}</option>)}
        </select>
        <button type="button" className="btn compacto" onClick={crear} title="Crear una medida nueva en el modelo">+ Nueva</button>
      </div>
    </div>
  );
}

type PropsFila = {
  modeloId: number; version: string; def: DefinicionModelo; visual: Visual; filtros: FiltroConsulta[];
  pozo: Pozo; nombre: string; medida: Medida | undefined; abierta: boolean; alternar: () => void;
  cambiar: (v: Visual) => void; editar: (nombre: string) => void; alSustituir: (otra: string) => void;
};

/** Una medida del gráfico: cerrada se ve su valor; abierta, cómo se calcula y qué hacer con ella. */
function FilaMedida(p: PropsFila) {
  // El valor de la fila, con los mismos filtros que el gráfico. Abierta, lo calcula la vista previa (con sus partes).
  const valor = useConsulta(p.modeloId, p.medida && !p.abierta ? {
    dimensiones: [], filtros: p.filtros, orden: [], calculosRapidos: [], limite: 1, totalGeneral: false,
    medidas: [{ medida: p.nombre, alias: "__valor" }],
  } : null, p.version);
  const celda = valor.res?.filas[0]?.[0];
  const texto = !p.medida ? "—" : valor.error ? "error" : celda === undefined ? (p.abierta ? "" : "…") : celda === null ? "n/d" : formatear(celda, p.medida.formato);
  const enPozo = p.pozo.leer(p.visual);
  const sustituir = (otra: string) => { p.alSustituir(otra); p.cambiar(p.pozo.escribir(p.visual, enPozo.map(x => (x === p.nombre ? otra : x)))); };

  return (
    <section className={`fila-medida ${p.abierta ? "abierta" : ""}`}>
      <button type="button" className="fila-medida-cab" aria-expanded={p.abierta} onClick={p.alternar}
        title={valor.error || (p.abierta ? "Plegar" : "Ver cómo se calcula")}>
        <span className="marca-papel" aria-hidden="true" />
        <span className="papel">{p.pozo.etiqueta}</span>
        <span className="nombre">{p.nombre}</span>
        <span className="valor">{texto}</span>
        <span className="flecha" aria-hidden="true">{p.abierta ? "▾" : "▸"}</span>
      </button>
      {p.abierta && (
        <div className="fila-medida-cuerpo">
          {p.medida
            ? <VistaPreviaMedida modeloId={p.modeloId} version={p.version} def={p.def} medida={p.medida} filtros={p.filtros} />
            : <p className="aviso error">La medida «{p.nombre}» ya no existe en el modelo. Cámbiala por otra o quítala.</p>}
          <div className="fila-medida-acciones">
            {p.medida && <button type="button" className="btn compacto" onClick={() => p.editar(p.nombre)}>Editar fórmula</button>}
            <select aria-label={`Cambiar «${p.nombre}» por otra medida`} value="" onChange={e => { if (e.target.value) sustituir(e.target.value); }}>
              <option value="">Cambiar por…</option>
              {p.def.medidas.filter(m => !enPozo.includes(m.nombre)).map(m => <option key={m.nombre}>{m.nombre}</option>)}
            </select>
            <button type="button" className="btn compacto" onClick={() => p.cambiar(p.pozo.escribir(p.visual, enPozo.filter(x => x !== p.nombre)))}>Quitar</button>
          </div>
        </div>
      )}
    </section>
  );
}
