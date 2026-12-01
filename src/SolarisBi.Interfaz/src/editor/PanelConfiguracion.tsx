import { useState, type ReactNode } from "react";
import type { DefinicionModelo, FiltroConsulta, Medida } from "../api";
import { consultaDe, filtrosPropios } from "../visuales/consulta";
import { tituloDe } from "../visuales/titulo";
import { CON_COLORES } from "../visuales/colores";
import { CON_TONO, NOMBRES, type PasoExploracion, type TipoVisual, type Visual } from "../visuales/tipos";
import { ColoresDelVisual } from "./ColoresDelVisual";
import { ElegirTono } from "./ElegirTono";
import { EditorFormula } from "./EditorFormula";
import { FiltrosDelVisual } from "./FiltrosDelVisual";
import { FormatoVisual } from "./FormatoVisual";
import { medidasDe } from "./formulas";
import { IconoVisual } from "./Iconos";
import type { Informe } from "./informe";
import { MedidasDelVisual } from "./MedidasDelVisual";
import { PozoCampos } from "./PozoCampos";
import { pozosDe, type Elemento } from "./pozos";
import type { Caja } from "./rejilla";
import { TamanoVisual } from "./TamanoVisual";

export type TrabajoFormula = { modo: "crear" } | { modo: "editar"; nombre: string };

type Props = {
  modeloId: number; version: string; def: DefinicionModelo; elementos: Elemento[]; informe: Informe;
  /** El visual seleccionado tal y como está guardado, y tal y como se está viendo (con su selector de campo). */
  visual: Visual | null; efectivo: Visual | null; filtrosPagina: FiltroConsulta[]; ruta: PasoExploracion[];
  visualesPagina: Visual[];
  cambiar: (v: Visual) => void; cambiarCaja: (c: Caja) => void; elegirVisual: (id: string | null) => void;
  formula: TrabajoFormula | null; trabajarFormula: (t: TrabajoFormula | null) => void;
  aplicarMedida: (m: Medida, esNueva: boolean, asignar?: () => void) => Promise<void>;
  plegar: () => void;
};

type Clave = "medidas" | "datos" | "filtros" | "colores" | "formato" | "tamano";

/** Panel izquierdo: todo lo del gráfico seleccionado. Cambia solo al seleccionar otro. */
export function PanelConfiguracion(p: Props) {
  // Qué secciones están abiertas se mantiene al pasar de un gráfico a otro.
  const [abiertas, setAbiertas] = useState<Record<Clave, boolean>>({ medidas: true, datos: true, filtros: false, colores: false, formato: false, tamano: false });
  const v = p.visual, efectivo = p.efectivo;
  const consulta = efectivo ? consultaDe(efectivo, p.filtrosPagina, p.ruta) : null;
  const filtrosGrafico: FiltroConsulta[] = consulta?.filtros ?? (v ? [...p.filtrosPagina, ...filtrosPropios(v)] : []);
  const esFiltro = v?.tipo === "segmentacion";
  const medidas = p.elementos.filter(e => e.clase === "medida");

  const seccion = (clave: Clave, titulo: string, contenido: ReactNode) => (
    <section className="seccion-config">
      <h3>
        <button type="button" aria-expanded={abiertas[clave]} onClick={() => setAbiertas(a => ({ ...a, [clave]: !a[clave] }))}>
          <span aria-hidden="true">{abiertas[clave] ? "▾" : "▸"}</span> {titulo}
        </button>
      </h3>
      {abiertas[clave] && <div className="seccion-cuerpo">{contenido}</div>}
    </section>
  );

  /** Al crear una medida para un gráfico, se le asigna al confirmar. */
  async function aplicar(medida: Medida, esNueva: boolean) {
    const pozo = v && pozosDe(v.tipo).find(x => x.acepta === "medida");
    await p.aplicarMedida(medida, esNueva, esNueva && v && pozo ? () => {
      const actual = pozo.leer(v);
      p.cambiar(pozo.escribir(v, pozo.varios ? [...actual, medida.nombre] : [medida.nombre]));
    } : undefined);
  }

  let cuerpo: ReactNode;
  if (p.formula) {
    const existente = p.formula.modo === "editar" ? p.def.medidas.find(m => m.nombre === (p.formula as { nombre: string }).nombre) ?? null : null;
    cuerpo = (
      <EditorFormula key={existente?.nombre ?? "nueva"} modeloId={p.modeloId} version={p.version} def={p.def} elementos={p.elementos} informe={p.informe}
        existente={existente} filtros={filtrosGrafico} aplicar={aplicar} cerrar={() => p.trabajarFormula(null)} />
    );
  } else if (!v || !efectivo) {
    cuerpo = (
      <>
        <p className="suave panel-nota">Selecciona un gráfico para ver sus medidas y configurarlo.</p>
        {p.visualesPagina.length > 0 && (
          <ul className="lista-visuales">
            {p.visualesPagina.map(x => (
              <li key={x.id}><button type="button" onClick={() => p.elegirVisual(x.id)}><IconoVisual tipo={x.tipo} tam={18} /> {tituloDe(x)}</button></li>
            ))}
          </ul>
        )}
      </>
    );
  } else {
    const pozos = pozosDe(v.tipo);
    cuerpo = (
      <>
        <div className="panel-seleccion">
          <IconoVisual tipo={v.tipo} />
          <strong title={tituloDe(efectivo)}>{tituloDe(efectivo)}</strong>
          <button type="button" className="btn compacto" onClick={() => p.elegirVisual(null)}>Deseleccionar</button>
        </div>
        <label className="campo">{esFiltro ? "Tipo" : "Tipo de gráfico"}
          <select value={v.tipo} onChange={e => p.cambiar({ ...v, tipo: e.target.value as TipoVisual })}>
            {(Object.keys(NOMBRES) as TipoVisual[]).map(t => <option key={t} value={t}>{NOMBRES[t]}</option>)}
          </select>
        </label>
        {!esFiltro && v.tipo !== "texto" && seccion("medidas", `Medidas utilizadas (${medidasDe(v).length})`, (
          <MedidasDelVisual key={v.id} modeloId={p.modeloId} version={p.version} def={p.def} visual={v} filtros={filtrosGrafico}
            cambiar={p.cambiar} crear={() => p.trabajarFormula({ modo: "crear" })} editar={nombre => p.trabajarFormula({ modo: "editar", nombre })} />
        ))}
        {pozos.length > 0 && seccion("datos", esFiltro ? "Campo del filtro" : "Datos del gráfico", (
          <>{pozos.map(z => <PozoCampos key={`${v.id}-${z.clave}`} pozo={z} v={v} elementos={p.elementos} cambiar={p.cambiar} />)}</>
        ))}
        {!esFiltro && v.tipo !== "texto" && seccion("filtros", `Filtros del gráfico (${v.opciones.filtros.length})`, (
          <FiltrosDelVisual key={v.id} modeloId={p.modeloId} version={p.version} visual={v} elementos={p.elementos} relaciones={p.def.relaciones}
            filtrosPagina={p.filtrosPagina} cambiar={p.cambiar} />
        ))}
        {!esFiltro && seccion("colores", "Colores", (
          <>
            {CON_TONO.includes(v.tipo) && <ElegirTono v={v} cambiar={p.cambiar} />}
            {(!CON_TONO.includes(v.tipo) || CON_COLORES.includes(v.tipo)) && (
              <ColoresDelVisual modeloId={p.modeloId} version={p.version} visual={efectivo} consulta={consulta}
                cambiar={x => p.cambiar({ ...v, opciones: x.opciones })} />
            )}
          </>
        ))}
        {seccion("formato", esFiltro ? "Estilo y título" : v.tipo === "texto" ? "Texto y título" : "Títulos y etiquetas", (
          <FormatoVisual v={v} porcentajes={medidas.filter(m => m.tipo === "porcentaje").map(m => m.nombre)} cambiar={p.cambiar} />
        ))}
        {!esFiltro && seccion("tamano", "Tamaño y posición", <TamanoVisual key={v.id} visual={v} cambiarCaja={p.cambiarCaja} cambiar={p.cambiar} />)}
        {p.elementos.every(e => e.clase === "medida") && <p className="aviso atencion">Los campos aparecen cuando el modelo tiene datos cargados.</p>}
      </>
    );
  }

  return (
    <aside className="panel-lateral panel-config" aria-label="Configuración">
      <header className="panel-cab">
        <h2>Configuración</h2>
        <button type="button" className="btn compacto" aria-label="Plegar el panel de configuración" onClick={p.plegar}>«</button>
      </header>
      <div className="panel-cuerpo">{cuerpo}</div>
    </aside>
  );
}
