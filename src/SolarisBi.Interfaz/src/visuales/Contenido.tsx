import { useState } from "react";
import type { ConsultaModelo, ResultadoConsulta } from "../api";
import { AreaGrafica } from "./AreaGrafica";
import { Cartesiana, type SerieGrafica } from "./Cartesiana";
import { claseDe } from "./colores";
import { Leyenda, type Interaccion } from "./comun";
import { claveValor, nivelDe, pivotar } from "./consulta";
import { Dispersion, type PuntoDisp } from "./Dispersion";
import { etiqueta, formatear } from "./formato";
import { Anillos, Medidor, Tarjeta } from "./Indicadores";
import { Matriz } from "./Matriz";
import { Cascada, Circular, claseSerie, Embudo, Treemap, type Porcion } from "./Partes";
import { Tabla } from "./Tabla";
import type { PasoExploracion, Valor, Visual } from "./tipos";

type Props = {
  modeloId: number; version: string; v: Visual; consulta: ConsultaModelo; res: ResultadoConsulta;
  ruta: PasoExploracion[]; formatoDe: (m: string) => string | undefined; interaccion: Interaccion;
  alSeleccionarVarios: (puntos: Valor[][]) => void;
  /** La descripción de una medida («cómo se calcula»). */
  descripcionDe: (m: string) => string | undefined;
};

/** ¿La suma de las partes da el total que calcula el motor? Si no (porcentajes, promedios, distintos), no se puede sumar. */
export function esAditiva(res: ResultadoConsulta, valores: number[]): boolean {
  const total = res.total?.[1];
  if (typeof total !== "number" || res.truncado) return false;
  const suma = valores.reduce((a, b) => a + b, 0);
  return Math.abs(suma - total) <= 1e-6 * Math.max(1, Math.abs(total));
}

/** Dibuja el visual que corresponde con el resultado ya calculado. */
export function Contenido(p: Props) {
  const { v, res, formatoDe, interaccion } = p;
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const color = (nombre: string, i: number) => claseDe(v.opciones.colores, nombre, i);

  if (v.tipo === "tarjeta") return <Tarjeta v={v} res={res} formatoDe={formatoDe} />;
  if (v.tipo === "anillos") return <Anillos v={v} res={res} formatoDe={formatoDe} descripcionDe={p.descripcionDe} />;
  if (v.tipo === "medidor")
    return <div className="grafico"><AreaGrafica>{(ancho, alto) => <Medidor v={v} res={res} formatoDe={formatoDe} ancho={Math.min(ancho, Math.max(150, (alto - 130) * 2))} />}</AreaGrafica></div>;
  if (res.filas.length === 0) return <div className="vacio"><strong>Sin datos</strong><span className="suave">No hay filas con los filtros puestos.</span></div>;
  if (v.tipo === "tabla")
    return (
      <>
        <Tabla v={v} res={res} formatoDe={formatoDe} interaccion={interaccion} />
        {res.truncado && <p className="suave">Se muestran las primeras {res.filas.length.toLocaleString("es-ES")} filas.</p>}
      </>
    );
  if (v.tipo === "matriz") return <Matriz {...p} />;
  const ejes = { tituloX: v.opciones.tituloEjeX.trim(), tituloY: v.opciones.tituloEjeY.trim() };

  if (v.tipo === "dispersion") {
    const dims = res.columnas.filter(c => c.rol === "dimension").length;
    const [mx, my, mt] = v.valores;
    const col = (m: string) => res.columnas.findIndex(c => c.nombre === m);
    const series = dims > 1 ? [...new Set(res.filas.map(f => claveValor(f[1])))] : [];
    const puntos: PuntoDisp[] = res.filas.flatMap(f => {
      const x = f[col(mx)], y = f[col(my)];
      if (typeof x !== "number" || typeof y !== "number") return [];
      const serie = dims > 1 ? claveValor(f[1]) : null;
      const tam = mt ? f[col(mt)] : null;
      return [{ detalle: claveValor(f[0]), nombre: etiqueta(claveValor(f[0])), x, y, tam: typeof tam === "number" ? tam : null,
        clase: dims > 1 ? color(etiqueta(serie), series.indexOf(serie)) : claseSerie(0), serie: dims > 1 ? etiqueta(serie) : undefined }];
    });
    if (!puntos.length) return <div className="vacio"><strong>Sin puntos</strong><span className="suave">Ningún elemento tiene valor en las dos medidas.</span></div>;
    const promedio = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
    const totalX = res.total?.[col(mx)], totalY = res.total?.[col(my)];
    const corte = v.opciones.cuadrantes === "promedio" ? { x: promedio(puntos.map(q => q.x)), y: promedio(puntos.map(q => q.y)), rotulo: "promedio" }
      : v.opciones.cuadrantes === "total" && typeof totalX === "number" && typeof totalY === "number" ? { x: totalX, y: totalY, rotulo: "total" } : null;
    return (
      <div className="grafico">
        {v.opciones.leyenda && series.length > 1 && <Leyenda elementos={series.slice(0, 12).map((s, i) => ({ nombre: etiqueta(s), clase: color(etiqueta(s), i) }))} />}
        <AreaGrafica>{(ancho, alto) => (
          <Dispersion ancho={ancho} alto={alto} campo={v.categorias[0]} puntos={puntos} corte={corte} interaccion={interaccion}
            nombres={{ x: ejes.tituloX || mx, y: ejes.tituloY || my, tam: mt || undefined }} formatos={{ x: formatoDe(mx), y: formatoDe(my), tam: mt ? formatoDe(mt) : undefined }}
            alSeleccionarVarios={p.alSeleccionarVarios} />
        )}</AreaGrafica>
        <p className="suave ayuda-grafica">Pulsa un punto, arrastra una zona o pulsa el nombre de un cuadrante para filtrar los demás visuales.
          {puntos.some(q => q.detalle === null) ? " El punto «(vacío)» solo se puede pulsar solo: no entra en zonas ni cuadrantes." : ""}
          {res.truncado ? " Solo se dibujan los primeros 2.000 puntos." : ""}</p>
      </div>
    );
  }

  const categoria = v.categorias[nivelDe(v, p.ruta)];

  if (["circular", "treemap", "embudo", "cascada"].includes(v.tipo)) {
    const medida = v.valores[0];
    const filas = res.filas.map(f => ({ categoria: claveValor(f[0]), valor: f[1] })).filter((x): x is { categoria: string | null; valor: number } => typeof x.valor === "number");
    const deParte = v.tipo === "circular" || v.tipo === "treemap";
    const aditiva = v.tipo === "embudo" ? true : esAditiva(res, filas.map(x => x.valor));
    let lista = deParte ? filas.filter(x => x.valor > 0) : filas;
    const descartadas = filas.length - lista.length;
    if (deParte || (v.tipo === "embudo" && v.opciones.orden === "valor")) lista = [...lista].sort((a, b) => b.valor - a.valor);
    const tope = v.tipo === "circular" ? 12 : v.tipo === "treemap" ? 30 : 40;
    let porciones: Porcion[] = lista.slice(0, tope).map(x => ({ ...x, nombre: etiqueta(x.categoria) }));
    const resto = lista.slice(tope);
    if (resto.length && deParte && aditiva) {
      porciones = lista.slice(0, tope - 1).map(x => ({ ...x, nombre: etiqueta(x.categoria) }));
      porciones.push({ categoria: "__otros", nombre: `Otros (${lista.length - tope + 1})`, valor: lista.slice(tope - 1).reduce((a, x) => a + x.valor, 0), otros: true });
    }
    porciones = porciones.map((x, i) => ({ ...x, clase: color(x.nombre, i) }));
    const comunes = { campo: categoria, formato: formatoDe(medida), porciones, interaccion };
    return (
      <div className="grafico">
        {!aditiva && v.tipo !== "embudo" && <p className="aviso atencion">«{medida}» no se puede sumar entre categorías (porcentaje, promedio o recuento de distintos): {v.tipo === "cascada" ? "la barra «Total» sería incorrecta. Usa columnas." : "las proporciones de este gráfico no significan nada. Usa barras."}</p>}
        {descartadas > 0 && <p className="suave">{descartadas} categorías con valor cero o negativo no se pueden dibujar aquí.</p>}
        {resto.length > 0 && !(deParte && aditiva) && <p className="suave">Se muestran {porciones.length} de {lista.length} categorías.</p>}
        {v.tipo === "circular" && v.opciones.leyenda && <Leyenda elementos={porciones.map(x => ({ nombre: x.nombre, clase: x.clase! }))} />}
        {porciones.length === 0 ? <div className="vacio"><strong>Sin valores positivos</strong></div> : (
          <AreaGrafica>{(ancho, alto) => (
            v.tipo === "circular" ? <Circular {...comunes} ancho={ancho} alto={alto} dona={v.opciones.dona} etiquetas={v.opciones.etiquetas} />
              : v.tipo === "treemap" ? <Treemap {...comunes} ancho={ancho} alto={alto} />
              : v.tipo === "embudo" ? <Embudo {...comunes} ancho={ancho} alto={alto} />
              : <Cascada {...comunes} ancho={ancho} alto={alto} />
          )}</AreaGrafica>
        )}
      </div>
    );
  }

  const conSerie = res.columnas.filter(c => c.rol === "dimension").length > 1;
  const pedidas = v.tipo === "combinado" ? [...v.valores, ...v.lineas] : conSerie ? [v.valores[0]] : v.valores;
  const piv = pivotar(res, [...new Set(pedidas.filter(Boolean))]);
  const esLinea = (medida: string) => v.tipo === "lineas" || (v.tipo === "combinado" && v.lineas.includes(medida) && !v.valores.includes(medida));
  // En la combinada, las columnas son la referencia (gris) y las líneas toman los colores desde el primero (naranja).
  const combinada = v.tipo === "combinado" && piv.series.some(s => esLinea(s.medida)) && piv.series.some(s => !esLinea(s.medida));
  const lineasAntes = (i: number) => piv.series.slice(0, i).filter(s => esLinea(s.medida)).length;
  const series: SerieGrafica[] = piv.series.map((s, i) => {
    const linea = esLinea(s.medida);
    const clase = !combinada ? color(s.nombre, i) : linea ? color(s.nombre, lineasAntes(i)) : v.opciones.colores[s.nombre] !== undefined ? color(s.nombre, i) : "sn";
    return {
      nombre: s.nombre, valores: s.valores, serieValor: s.serieValor, clase, formato: formatoDe(s.medida),
      tipo: linea ? "linea" : v.tipo === "areas" ? "area" : "barra",
      secundario: v.tipo === "combinado" && linea && v.opciones.ejeSecundario && !v.opciones.columnasDeFondo,
    };
  });
  const visibles = series.filter(s => !ocultas.has(s.nombre));
  const alternar = (n: string) => setOcultas(o => { const c = new Set(o); if (c.has(n)) c.delete(n); else c.add(n); return c; });
  return (
    <div className="grafico">
      {v.opciones.leyenda && series.length > 1 && <Leyenda elementos={series.map(s => ({ nombre: s.nombre, clase: s.clase, linea: s.tipo === "linea" }))} ocultas={ocultas} alternar={alternar} />}
      {piv.seriesOmitidas > 0 && <p className="suave">Se muestran 12 series; hay {piv.seriesOmitidas} más. Añade un filtro.</p>}
      {res.truncado && <p className="suave">Hay más categorías de las que se muestran (sube el límite o filtra).</p>}
      <AreaGrafica {...ejes}>{(ancho, alto) => (
        <Cartesiana ancho={ancho} alto={alto} horizontal={v.tipo === "barras"} modo={v.opciones.apilado} categorias={piv.categorias}
          campoCategoria={categoria} campoSerie={conSerie ? v.serie : undefined} series={visibles} etiquetas={v.opciones.etiquetas} interaccion={interaccion}
          columnasDeFondo={combinada && v.opciones.columnasDeFondo} />
      )}</AreaGrafica>
    </div>
  );
}

/** Tabla simple con los datos que hay detrás de un visual. */
export function VerDatos({ res, formatoDe }: { res: ResultadoConsulta; formatoDe: (m: string) => string | undefined }) {
  return (
    <div className="tabla-scroll">
      <table className="datos">
        <thead><tr>{res.columnas.map(c => <th key={c.nombre}>{c.nombre.replace("__desde", "Desde").replace("__hasta", "Hasta")}</th>)}</tr></thead>
        <tbody>{res.filas.slice(0, 500).map((f, i) => (
          <tr key={i}>{f.map((x, j) => <td key={j} className={res.columnas[j].rol === "dimension" ? "" : "num"}>
            {res.columnas[j].rol === "dimension" ? (x === null ? "(vacío)" : String(x)) : formatear(x, formatoDe(res.columnas[j].nombre))}</td>)}</tr>
        ))}</tbody>
      </table>
      {res.filas.length > 500 && <p className="suave">Se muestran 500 de {res.filas.length.toLocaleString("es-ES")} filas. El CSV las incluye todas.</p>}
    </div>
  );
}
