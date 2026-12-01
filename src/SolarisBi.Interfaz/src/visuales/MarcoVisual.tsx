import { useState } from "react";
import type { DefinicionModelo, FiltroConsulta } from "../api";
import { descargarCsv } from "../editor/descargas";
import { enEspanol } from "../medidas/espanol";
import { campoCorto, rotulo } from "../editor/informe";
import { alternativasDe, esSelector, leerArrastre, ponerEn, pozosDe, selectorDe, visualEfectivo, type Elemento } from "../editor/pozos";
import { useConsulta, type Interaccion } from "./comun";
import { alternar, consultaDe, estadoPunto, nivelDe } from "./consulta";
import { Contenido, VerDatos } from "./Contenido";
import { MenuVisual } from "./MenuVisual";
import { esRango } from "./pagina";
import { Desplegable, RangoFechas, Segmentacion } from "./Segmentacion";
import { tituloDe } from "./titulo";
import { claseTono, type PasoExploracion, type Seleccion, type Valor, type Visual } from "./tipos";

type Props = {
  modeloId: number; version: string; def: DefinicionModelo; v: Visual;
  filtros: FiltroConsulta[];
  seleccion: Seleccion; alSeleccionar: (s: Seleccion) => void;
  elegidos: (string | null)[]; alElegir: (v: (string | null)[]) => void;
  ruta: PasoExploracion[]; alExplorar: (r: PasoExploracion[]) => void;
  /** Campo elegido en el selector (posición). */
  eleccion: number; alElegirCampo: (i: number) => void;
  /** `sumar`: con Ctrl o Mayús, se añade a la selección (o se quita) en vez de sustituirla. */
  puedeEditar: boolean; editando: boolean; alElegirVisual: (sumar: boolean) => void; alQuitar: () => void;
  /** Solo para los filtros, que se ordenan en su panel. */
  alSubir?: (d: number) => void;
  /** Se soltó un campo o una medida encima del visual. */
  alSoltar: (nuevo: Visual) => void;
};

const textoFiltro = (f: FiltroConsulta) => (f.operador === "vacio" ? `${f.campo} está vacío` : `${f.campo} ${f.operador === "en" ? "es uno de" : f.operador} ${f.valores.join(", ")}`);

/** Primer pozo del visual que admite lo soltado y tiene sitio (o, si no, el primero que lo admite). */
function alSoltarEn(v: Visual, e: Elemento): Visual {
  const pozos = pozosDe(v.tipo).filter(p => !esSelector(p));
  const candidatos = pozos.filter(p => ponerEn(v, p, e) !== v);
  const destino = candidatos.find(p => p.varios || p.leer(v).length === 0) ?? candidatos[0];
  return destino ? ponerEn(v, destino, e) : v;
}

/** Marco de un visual: título, menú, estados (cargando, error, sin configurar) y el dibujo. */
export function MarcoVisual(p: Props) {
  const { ruta } = p;
  const alternativas = alternativasDe(p.v);
  const eleccion = Math.min(Math.max(0, p.eleccion), Math.max(0, alternativas.length - 1));
  // Todo lo que sigue usa el visual con el campo elegido en su selector.
  const v = visualEfectivo(p.v, eleccion);
  const [panel, setPanel] = useState<"" | "datos" | "calculo">("");
  const [explorar, setExplorar] = useState(false);
  const [errorCsv, setErrorCsv] = useState("");
  const consulta = consultaDe(v, p.filtros, ruta);
  const datos = useConsulta(p.modeloId, consulta, p.version);
  const formatoDe = (m: string) => p.def.medidas.find(x => x.nombre === m)?.formato;
  // La fórmula en español (las escritas antes en DAX se enseñan traducidas).
  const expresionDe = (m: string) => { const e = p.def.medidas.find(x => x.nombre === m)?.expresion; return e === undefined ? undefined : enEspanol(e); };
  const descripcionDe = (m: string) => p.def.medidas.find(x => x.nombre === m)?.descripcion ?? undefined;
  const titulo = tituloDe(v);
  const rango = esRango(v) && !!v.categorias[0];
  const esFiltro = v.tipo === "segmentacion";
  const conTitulo = esFiltro || v.opciones.mostrarTitulo;

  const conNiveles = v.categorias.length > 1 && ["columnas", "barras", "lineas", "areas", "combinado", "circular", "treemap", "embudo", "cascada"].includes(v.tipo);
  const nivel = nivelDe(v, ruta);
  const puedeBajar = conNiveles && nivel < v.categorias.length - 1;

  const interaccion: Interaccion = {
    estado: punto => estadoPunto(p.seleccion, v.id, punto),
    alPulsar: (punto, sumar) => {
      if (explorar && puedeBajar) {
        p.alExplorar([...ruta, punto[0]]);
        if (p.seleccion?.visualId === v.id) p.alSeleccionar(null);
      } else p.alSeleccionar(alternar(p.seleccion, v.id, punto, sumar));
    },
  };
  const variosPuntos = (puntos: Valor[][]) => p.alSeleccionar(puntos.length ? { visualId: v.id, puntos } : null);

  async function csv() {
    if (!consulta) return;
    setErrorCsv("");
    try { await descargarCsv(p.modeloId, consulta, titulo); }
    catch (x) { setErrorCsv(x instanceof Error ? x.message : "No se pudo exportar."); }
  }

  const medidasUsadas = [...new Set([...v.valores, ...(v.tipo === "combinado" ? v.lineas : []), v.opciones.objetivo, v.opciones.maximo, v.opciones.medidaMuestra, v.opciones.medidaParte].filter(Boolean))];
  const todosFiltros = consulta?.filtros ?? [];
  const subtitulo = v.opciones.subtitulo.trim() || (v.tipo === "tabla" && datos.res && v.opciones.medidaMuestra && v.opciones.muestraMinima > 0
    ? `${datos.res.filas.length.toLocaleString("es-ES")} filas · con menos de ${v.opciones.muestraMinima.toLocaleString("es-ES")} en «${v.opciones.medidaMuestra}», al final y en gris` : "");
  const calculo = v.tipo === "tarjeta" && v.valores[0] ? `${v.valores[0]} = ${expresionDe(v.valores[0]) ?? "?"}` : undefined;
  const conDatos = !esFiltro && v.tipo !== "texto" && !!consulta;

  const acciones = [
    ...(conDatos ? [
      { texto: panel === "datos" ? "Ver gráfico" : "Ver datos", hacer: () => setPanel(panel === "datos" ? "" : "datos") },
      { texto: panel === "calculo" ? "Ocultar el cálculo" : "Cómo se calcula", hacer: () => setPanel(panel === "calculo" ? "" : "calculo") },
      { texto: "Exportar CSV", hacer: csv },
    ] : []),
    ...(p.puedeEditar ? [{ texto: "Quitar", hacer: p.alQuitar }] : []),
  ];

  return (
    <article className={`visual visual-${v.tipo} ${claseTono(v)} ${p.editando ? "editando" : ""} ${conTitulo ? "" : "sin-titulo"}`} aria-label={titulo}
      // Un clic en cualquier parte lo selecciona; las marcas, además, filtran como siempre.
      onClick={e => {
        if (!p.puedeEditar) return;
        const sumar = e.ctrlKey || e.metaKey || e.shiftKey;
        if (sumar || !p.editando) p.alElegirVisual(sumar);
      }}
      onDragOver={e => { if (p.puedeEditar && e.dataTransfer.types.includes("application/x-solaris-elemento")) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={e => {
        const x = p.puedeEditar ? leerArrastre(e.dataTransfer) : null;
        if (!x) return;
        e.preventDefault(); e.stopPropagation();
        p.alSoltar(alSoltarEn(p.v, x));
      }}>
      <header className="visual-cab">
        <div className="visual-titulo">
          <h3 title={calculo} className={conTitulo ? "" : "oculto-visual"}>
            {p.puedeEditar ? <button type="button" className="boton-titulo" aria-pressed={p.editando}>{titulo}</button> : titulo}
          </h3>
          {conTitulo && subtitulo && <p className="visual-subtitulo">{subtitulo}</p>}
          {/* Los botones del selector, debajo del título: cambian el campo o la medida que se ve. */}
          {alternativas.length > 0 && (
            <div className="selector-segmentos" role="group" aria-label={`${selectorDe(p.v) === "medida" ? "Medida" : "Campo"} de «${titulo}»`}>
              {alternativas.map((a, i) => (
                <button key={a} type="button" title={a} aria-pressed={i === eleccion} onClick={e => { e.stopPropagation(); p.alElegirCampo(i); }}>
                  {selectorDe(p.v) === "medida" ? a.replace(/^%\s*/, "") : rotulo(campoCorto(a))}</button>
              ))}
            </div>
          )}
        </div>
        {esFiltro && p.puedeEditar && (
          <div className="visual-acciones">
            <button type="button" className="btn compacto" aria-label="Subir el filtro" onClick={e => { e.stopPropagation(); p.alSubir?.(-1); }}>↑</button>
            <button type="button" className="btn compacto" aria-label="Bajar el filtro" onClick={e => { e.stopPropagation(); p.alSubir?.(1); }}>↓</button>
            <button type="button" className="btn compacto" aria-label="Quitar el filtro" onClick={e => { e.stopPropagation(); p.alQuitar(); }}>✕</button>
          </div>
        )}
        {!esFiltro && acciones.length > 0 && <MenuVisual titulo={titulo} acciones={acciones} />}
      </header>

      {conNiveles && (
        <div className="visual-niveles">
          <span className="suave">Nivel {nivel + 1} de {v.categorias.length}: {v.categorias[nivel]}{ruta.length ? ` · ${ruta.map(r => r.valor ?? "(vacío)").join(" › ")}` : ""}</span>
          {ruta.length > 0 && <button type="button" className="btn compacto" onClick={() => p.alExplorar(ruta.slice(0, -1))}>↑ Subir</button>}
          <button type="button" className="btn compacto" aria-pressed={explorar} disabled={!puedeBajar} onClick={() => setExplorar(!explorar)}>
            {explorar ? "Profundizar: activado" : "Profundizar"}
          </button>
        </div>
      )}
      {errorCsv && <p className="aviso error" role="alert">{errorCsv}</p>}

      <div className="visual-cuerpo">
        {panel === "calculo" ? (
            <div className="visual-calculo">
              <h4>Cómo se calcula</h4>
              {medidasUsadas.length ? <ul className="lista-plana">{medidasUsadas.map(m => <li key={m}><b>{m}</b> = <code>{expresionDe(m) ?? "?"}</code></li>)}</ul> : <p className="suave">Este visual no usa medidas.</p>}
              <p className="suave">{todosFiltros.length ? `Filtros aplicados: ${todosFiltros.map(textoFiltro).join(" · ")}.` : "Sin filtros aplicados."}</p>
              <button type="button" className="btn compacto" onClick={() => setPanel("")}>Volver</button>
            </div>
          )
          : v.tipo === "texto" ? <p className="texto-visual">{v.opciones.texto || <span className="suave">Escribe el texto en «Títulos y etiquetas».</span>}</p>
          : rango ? <RangoFechas titulo={titulo} elegidos={p.elegidos} cambiar={p.alElegir} />
          : !consulta ? <div className="vacio"><strong>Faltan campos</strong><span className="suave">{p.puedeEditar ? "Selecciónalo y añade una medida o un campo en «Configuración»." : "Este visual no está configurado."}</span></div>
          : datos.error ? <div className="aviso error" role="alert">{datos.error}</div>
          : !datos.res ? <p className="suave">Calculando…</p>
          : panel === "datos" ? <VerDatos res={datos.res} formatoDe={formatoDe} />
          : esFiltro ? (v.opciones.estiloSegmento === "desplegable"
              ? <Desplegable titulo={titulo} res={datos.res} elegidos={p.elegidos} cambiar={p.alElegir} />
              : <Segmentacion titulo={titulo} res={datos.res} elegidos={p.elegidos} cambiar={p.alElegir} />)
          : <div className={`contenido ${datos.cargando ? "recargando" : ""}`}>
              <Contenido modeloId={p.modeloId} version={p.version} v={v} consulta={consulta} res={datos.res} ruta={ruta}
                formatoDe={formatoDe} interaccion={interaccion} alSeleccionarVarios={variosPuntos} descripcionDe={descripcionDe} />
            </div>}
      </div>
    </article>
  );
}
