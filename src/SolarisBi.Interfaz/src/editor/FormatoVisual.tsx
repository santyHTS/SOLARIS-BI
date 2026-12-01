import type { Opciones, TipoVisual, Visual } from "../visuales/tipos";

type Props = { v: Visual; porcentajes: string[]; cambiar: (v: Visual) => void };

function Casilla({ e, valor, cambiar }: { e: string; valor: boolean; cambiar: (v: boolean) => void }) {
  return <label className="casilla"><input type="checkbox" checked={valor} onChange={x => cambiar(x.target.checked)} /> {e}</label>;
}

function Elegir<T extends string>({ e, valor, opciones, cambiar }: { e: string; valor: T; opciones: [T, string][]; cambiar: (v: T) => void }) {
  return (
    <label className="campo">{e}
      <select value={valor} onChange={x => cambiar(x.target.value as T)}>{opciones.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
    </label>
  );
}

const CON_SERIES: TipoVisual[] = ["columnas", "barras", "areas", "combinado"];
const CON_ETIQUETAS: TipoVisual[] = ["columnas", "barras", "lineas", "areas", "combinado", "circular"];
const CON_ORDEN: TipoVisual[] = ["columnas", "barras", "lineas", "areas", "combinado", "embudo", "cascada", "tabla"];
const CON_EJES: TipoVisual[] = ["columnas", "barras", "lineas", "areas", "combinado", "dispersion"];
const CON_LEYENDA: TipoVisual[] = ["columnas", "barras", "lineas", "areas", "combinado", "circular", "dispersion"];

/** Todo lo que cambia cómo se ve el visual, sin tocar sus datos. */
export function FormatoVisual({ v, porcentajes, cambiar }: Props) {
  const o = v.opciones;
  const op = (p: Partial<Opciones>) => cambiar({ ...v, opciones: { ...o, ...p } });
  const color = o.calorColumnas ? "calor" : o.semaforo ? "semaforo" : "no";
  const conSentidoGeneral = v.tipo === "tarjeta" || v.tipo === "medidor" || v.tipo === "anillos" || (v.tipo === "matriz" && o.calor);
  const menor = o.sentido === "menor";
  // Solo se pregunta por las columnas que se colorean: los porcentajes o, si no hay ninguno, todas menos la muestra.
  const coloreables = v.valores.filter(m => m && m !== o.medidaMuestra);
  const hayPorcentajes = coloreables.some(m => porcentajes.includes(m));
  const porMedida = v.tipo === "tabla" && color !== "no" ? coloreables.filter(m => !hayPorcentajes || porcentajes.includes(m)) : [];

  return (
    <div className="formato">
      <label className="campo">Título<input value={v.titulo} maxLength={90} placeholder="Automático. {campo} = el elegido en el selector" onChange={x => cambiar({ ...v, titulo: x.target.value })} /></label>
      {v.tipo !== "segmentacion" && <Casilla e="Mostrar el título" valor={o.mostrarTitulo} cambiar={x => op({ mostrarTitulo: x })} />}
      {v.tipo !== "texto" && v.tipo !== "segmentacion" && <label className="campo">Subtítulo<input value={o.subtitulo} maxLength={200} onChange={x => op({ subtitulo: x.target.value })} /></label>}
      {CON_EJES.includes(v.tipo) && (
        <>
          <label className="campo">Título del eje X<input value={o.tituloEjeX} maxLength={60} placeholder="Sin título" onChange={x => op({ tituloEjeX: x.target.value })} /></label>
          <label className="campo">Título del eje Y<input value={o.tituloEjeY} maxLength={60} placeholder="Sin título" onChange={x => op({ tituloEjeY: x.target.value })} /></label>
        </>
      )}
      {CON_LEYENDA.includes(v.tipo) && <Casilla e="Mostrar la leyenda" valor={o.leyenda} cambiar={x => op({ leyenda: x })} />}
      {v.tipo === "texto" && <label className="campo">Texto<textarea rows={6} maxLength={2000} value={o.texto} onChange={x => op({ texto: x.target.value })} /></label>}

      {v.tipo === "segmentacion" && (
        <>
          <Elegir e="Estilo del filtro" valor={o.estiloSegmento} cambiar={x => op({ estiloSegmento: x })}
            opciones={[["desplegable", "Desplegable (varios valores)"], ["lista", "Lista de casillas"], ["rango", "Rango de fechas (desde / hasta)"]]} />
          <Casilla e="Dentro de «Más filtros» (plegado al publicar)" valor={o.masFiltros} cambiar={x => op({ masFiltros: x })} />
        </>
      )}

      {(v.tipo === "tarjeta" || v.tipo === "medidor") && <label className="campo">Unidad del pie (por ejemplo «llamadas»)<input value={o.unidad} maxLength={30} onChange={x => op({ unidad: x.target.value })} /></label>}

      {v.tipo === "anillos" && (
        <>
          <div className="dos-valores">
            <label className="campo">{menor ? "Verde hasta" : "Verde desde"}
              <input type="number" value={o.umbralBueno} onChange={x => op({ umbralBueno: Number(x.target.value) })} /></label>
            <label className="campo">{menor ? "Rojo desde" : "Rojo por debajo de"}
              <input type="number" value={o.umbralMalo} onChange={x => op({ umbralMalo: Number(x.target.value) })} /></label>
          </div>
          <p className="suave panel-nota">En la unidad que se ve: 90 es 90 %. Entre los dos, ámbar.</p>
          {v.valores.filter(Boolean).map(m => (
            <label key={m} className="campo">Nota bajo «{m}»
              <input value={o.notas[m] ?? ""} maxLength={40} placeholder="Por ejemplo: peso 10 %"
                onChange={x => op({ notas: { ...o.notas, [m]: x.target.value } })} /></label>
          ))}
        </>
      )}

      {v.tipo === "tabla" && (
        <>
          <Elegir e="Color de las celdas" valor={color} cambiar={x => op({ calorColumnas: x === "calor", semaforo: x === "semaforo" })}
            opciones={[["no", "Sin color"], ["calor", "Mapa de calor por columna"], ["semaforo", "Semáforo ▲ ● ▼ por terciles"]]} />
          {color !== "no" && <p className="suave panel-nota">Se colorean las medidas en porcentaje; si no hay ninguna, todas.</p>}
          <Casilla e="Barras de datos" valor={o.barrasDatos} cambiar={x => op({ barrasDatos: x })} />
          {o.medidaMuestra
            ? <label className="campo">Muestra mínima (debajo: en gris, al final y sin color)
                <input type="number" min={0} value={o.muestraMinima} onChange={x => op({ muestraMinima: Math.max(0, Number(x.target.value)) })} /></label>
            : <p className="suave panel-nota">Para usar una muestra mínima, elige la medida de muestra en «Construir».</p>}
        </>
      )}
      {porMedida.map(m => (
        <Elegir key={m} e={`Qué es bueno en «${m}»`} valor={o.sentidos[m] ?? o.sentido} cambiar={x => op({ sentidos: { ...o.sentidos, [m]: x } })}
          opciones={[["mayor", "Cuanto mayor, mejor"], ["menor", "Cuanto menor, mejor"]]} />
      ))}
      {conSentidoGeneral && (
        <Elegir e="Qué es bueno" valor={o.sentido} cambiar={x => op({ sentido: x })} opciones={[["mayor", "Cuanto mayor, mejor"], ["menor", "Cuanto menor, mejor"]]} />
      )}

      {v.tipo === "matriz" && (
        <>
          <Casilla e="Subtotales por el primer nivel de filas" valor={o.subtotales} cambiar={x => op({ subtotales: x })} />
          <Casilla e="Mapa de calor" valor={o.calor} cambiar={x => op({ calor: x })} />
        </>
      )}
      {v.tipo === "dispersion" && (
        <Elegir e="Líneas de cuadrantes" valor={o.cuadrantes} cambiar={x => op({ cuadrantes: x })}
          opciones={[["no", "Sin cuadrantes"], ["promedio", "En el promedio de los puntos"], ["total", "En el total"]]} />
      )}
      {v.tipo === "combinado" && (
        <>
          <Casilla e="Columnas de fondo (abajo, en gris) y eje ajustado a la línea" valor={o.columnasDeFondo} cambiar={x => op({ columnasDeFondo: x })} />
          {!o.columnasDeFondo && <Casilla e="Eje secundario para las líneas" valor={o.ejeSecundario} cambiar={x => op({ ejeSecundario: x })} />}
        </>
      )}
      {CON_SERIES.includes(v.tipo) && (
        <Elegir e="Series" valor={o.apilado} cambiar={x => op({ apilado: x })}
          opciones={[["agrupado", v.tipo === "areas" ? "Superpuestas" : "Agrupadas"], ["apilado", "Apiladas"], ["porcentaje", "Apiladas al 100 %"]]} />
      )}
      {CON_ETIQUETAS.includes(v.tipo) && <Casilla e="Etiquetas de datos" valor={o.etiquetas} cambiar={x => op({ etiquetas: x })} />}
      {v.tipo === "circular" && <Casilla e="Anillo" valor={o.dona} cambiar={x => op({ dona: x })} />}
      {CON_ORDEN.includes(v.tipo) && (
        <>
          <Elegir e="Orden" valor={o.orden} cambiar={x => op({ orden: x })} opciones={[["categoria", "Por categoría"], ["valor", "Por valor (mayor primero)"]]} />
          <label className="campo">Máximo de filas<input type="number" min={1} max={20000} value={o.limite} onChange={x => op({ limite: Math.max(1, Number(x.target.value)) })} /></label>
        </>
      )}
    </div>
  );
}
