import { useState } from "react";
import type { Relacion } from "../api";
import { useAnalisis, type Par } from "../relaciones/datos";
import { Indicador } from "../relaciones/Indicador";
import {
  claveRelacion, compatibilidad, conOpcion, extremos, invertirAnalisis, OPCIONES, opcionDe, parColumnas, problemasDe, problemasEstructurales,
  textoObservada, textoOpcion, validarConfigurada, type Estado, type OpcionCardinalidad,
} from "../relaciones/modelo";
import type { Entorno } from "../relaciones/tipos";

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const CORTO: Record<OpcionCardinalidad, string> = { "muchos-uno": "∗ : 1", "uno-muchos": "1 : ∗", "uno-uno": "1 : 1", "muchos-muchos": "∗ : ∗" };

type Props =
  | { entorno: Entorno; indice: number; propuesta?: undefined; alCerrar: () => void }
  | { entorno: Entorno; propuesta: Par; indice?: undefined; alCerrar: () => void };

/**
 * La ficha que se abre sobre una línea: dice si la cardinalidad es correcta según los datos y se cambia pulsando una opción.
 * Sobre una relación propuesta (al soltar una columna en otra), la misma ficha la crea.
 */
export function FichaCardinalidad({ entorno, indice, propuesta, alCerrar }: Props) {
  const existente = indice !== undefined ? entorno.def.relaciones[indice] : undefined;
  const par: Par = existente ?? propuesta!;
  const analisis = useAnalisis(entorno.id, par, entorno.version, entorno.renombres);
  const an = analisis.datos;
  const [quitar, setQuitar] = useState(false);
  const detectada: OpcionCardinalidad | null = an?.recomendada
    ? (igual(an.recomendada.desdeTabla, par.desdeTabla) ? (an.recomendada.cardinalidad as OpcionCardinalidad) : "uno-muchos")
    : an && an.certeza === "ninguna" && an.tiposCompatibles ? "muchos-uno" : null;
  const [elegida, setElegida] = useState<OpcionCardinalidad | null>(null);
  const opcion = existente ? opcionDe(existente) : elegida ?? detectada;
  const base: Relacion = existente ?? { ...propuesta!, cardinalidad: "muchos-uno", direccion: "simple", activa: true };
  const r = existente ?? (opcion ? conOpcion(base, opcion) : base);
  const a = `«${par.desdeTabla}[${par.desdeColumna}]»`, b = `«${par.haciaTabla}[${par.haciaColumna}]»`;

  // Estado: lo que dicen los datos completos (orientados como la relación); si no hay análisis todavía, lo de la última carga.
  const anR = an && claveRelacion(r) !== claveRelacion(par) ? invertirAnalisis(an) : an;
  const v: Estado = anR ? validarConfigurada(r, anR) : existente ? entorno.estadosRel[indice!] : { nivel: "neutro", texto: "Analizando…", detalles: [] };
  const estructura = existente
    ? problemasDe(entorno.problemas, indice!)
    : problemasEstructurales({ ...entorno.def, relaciones: [...entorno.def.relaciones, r] }).filter(p => p.objetivo?.tipo === "relacion" && p.objetivo.indice === entorno.def.relaciones.length);
  const duplicada = !existente && entorno.def.relaciones.some(x => parColumnas(x) === parColumnas(r));
  // El título se lee como se piensa: primero el lado «uno».
  const [ld, lh] = extremos(r.cardinalidad);
  const titulo = r.cardinalidad === "muchos-uno" ? `${r.haciaTabla} (1) → ${r.desdeTabla} (∗)` : `${r.desdeTabla} (${ld}) — ${r.haciaTabla} (${lh})`;
  // Si las dos columnas no comparten ningún valor, eso es lo primero que hay que saber (probablemente no son la misma cosa).
  const sinComunes = !!an && an.tiposCompatibles && an.certeza !== "ninguna" && an.valoresComunes === 0;
  const propuestaSinElegir = !existente && !opcion;
  const texto = sinComunes ? "Sin valores en común" : propuestaSinElegir ? "Elige la cardinalidad"
    : v.nivel === "ok" ? "Correcta" : v.nivel === "aviso" ? "Correcta, con avisos" : v.nivel === "error" ? "Incorrecta" : "Sin comprobar";
  const nivel = sinComunes || propuestaSinElegir ? "aviso" : v.nivel;
  const explicacion = sinComunes ? an!.mensajes.find(m => m.startsWith("Ningún valor")) ?? ""
    : an && an.certeza !== "ninguna" && an.tiposCompatibles
      ? v.nivel === "error" && !propuestaSinElegir ? v.detalles[0] : `Los datos dicen: ${textoObservada(an.observada, par.desdeTabla, par.haciaTabla)}.`
      : v.detalles[0] ?? (analisis.cargando ? "Revisando los datos…" : "Sin datos cargados para comprobarla.");

  function elegir(o: OpcionCardinalidad) {
    if (!existente) { setElegida(o); return; }
    entorno.cambiar({ ...entorno.def, relaciones: entorno.def.relaciones.map((x, i) => (i === indice ? conOpcion(x, o) : x)) });
  }

  return (
    <div className="ficha-cardinalidad" role="dialog" aria-label="Cardinalidad de la relación">
      <div className="ficha-titulo">
        <b>{propuestaSinElegir ? `${par.desdeTabla}[${par.desdeColumna}] — ${par.haciaTabla}[${par.haciaColumna}]` : titulo}</b>
        <button type="button" className="cerrar" aria-label="Cerrar" onClick={alCerrar}>✕</button>
      </div>
      <Indicador nivel={nivel} texto={!existente && detectada && !sinComunes ? "Propuesta según los datos" : texto} />
      <p className="ficha-explica">{explicacion}</p>
      {an && an.recomendada && v.nivel !== "error" && <p className="suave ficha-motivo">{an.recomendada.motivo}</p>}
      <span className="rotulo-opciones"><span>{par.desdeTabla}</span><span>:</span><span>{par.haciaTabla}</span></span>
      <div className="opciones-cardinalidad" role="group" aria-label={`Cambiar la cardinalidad entre ${par.desdeTabla} y ${par.haciaTabla}`}>
        {OPCIONES.map(o => {
          const c = compatibilidad(o, an, a, b);
          return (
            <button key={o} type="button" aria-pressed={opcion === o} disabled={!entorno.puedeEditar || !c.permitida}
              title={`${textoOpcion(o, par.desdeTabla, par.haciaTabla)}${c.motivo ? ` — ${c.motivo}` : ""}`} onClick={() => elegir(o)}>
              {CORTO[o]}{detectada === o && <i aria-label="detectada en los datos">✓</i>}
            </button>
          );
        })}
      </div>
      {opcion === "muchos-muchos" && <p className="suave ficha-motivo">Muchos a muchos se guarda, pero no filtra en los informes.</p>}
      {estructura.map((p, i) => <p key={i} className="ficha-aviso">{p.titulo}: {p.texto}</p>)}
      {duplicada && <p className="ficha-aviso">Esas dos columnas ya están relacionadas.</p>}
      {!existente && (
        <div className="ficha-botones">
          <button type="button" className="btn principal compacto" disabled={!opcion || !compatibilidad(opcion, an, a, b).permitida || duplicada || (an !== null && !an.tiposCompatibles)}
            onClick={() => { entorno.cambiar({ ...entorno.def, relaciones: [...entorno.def.relaciones, r] }); entorno.seleccionar({ tipo: "relacion", indice: entorno.def.relaciones.length }); }}>
            Crear relación</button>
          <button type="button" className="btn compacto" onClick={alCerrar}>Cancelar</button>
        </div>
      )}
      {existente && entorno.puedeEditar && (
        <div className="ficha-botones">
          {!quitar ? <button type="button" className="enlace" onClick={() => setQuitar(true)}>Quitar relación</button>
            : <>¿Quitarla? <button type="button" className="btn compacto" onClick={() => { entorno.cambiar({ ...entorno.def, relaciones: entorno.def.relaciones.filter((_, i) => i !== indice) }); alCerrar(); }}>Sí, quitar</button>
              <button type="button" className="btn compacto" onClick={() => setQuitar(false)}>No</button></>}
        </div>
      )}
    </div>
  );
}
