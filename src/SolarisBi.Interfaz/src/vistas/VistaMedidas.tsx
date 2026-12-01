import { useEffect, useState } from "react";
import { api, type Catalogo, type DefinicionModelo, type Medida, type ValidacionMedida } from "../api";
import { Icono } from "../editor/Iconos";
import { revisar, citarTabla, type Datos } from "../medidas/autocompletado";
import { CampoFormula } from "../medidas/CampoFormula";
import { ConstructorMedida, type CampoModelo } from "../medidas/ConstructorMedida";
import { enEspanol } from "../medidas/espanol";
import { formulaDe, recetaDe, recetaVacia, type Receta } from "../medidas/receta";
import { explicarMedida, fraseMedida, type Pieza } from "../medidas/explicacion";
import { plantillas } from "../medidas/funciones";
import { Mensaje } from "../relaciones/Indicador";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const FORMATOS: Record<string, string> = { numero: "Número", entero: "Entero", porcentaje: "Porcentaje", moneda: "Moneda" };
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const esNumero = (t: string) => /^(BIGINT|INTEGER|DOUBLE|DECIMAL|HUGEINT|SMALLINT|TINYINT|FLOAT)/i.test(t);

type Props = { id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void; catalogo: Catalogo | null; puedeEditar: boolean };

/** La fórmula en piezas: los cálculos en un color, los campos en otro (con su tabla en pequeño) y las medidas citadas como enlaces. */
function FormulaSencilla({ piezas, alMedida }: { piezas: Pieza[]; alMedida: (nombre: string) => void }) {
  return (
    <p className="formula-sencilla">
      {piezas.map((p, i) => {
        switch (p.tipo) {
          case "campo": return <span key={i} className="f-campo" title={`${p.tabla}[${p.columna}]`}>{p.columna}<small>{p.tabla}</small></span>;
          case "tabla": return <span key={i} className="f-campo" title={`Tabla ${p.tabla}`}>{p.tabla}<small>tabla</small></span>;
          case "medida": return <button key={i} type="button" className="f-medida" title="Ver esta medida" onClick={() => alMedida(p.nombre)}>{p.nombre}</button>;
          case "op": return <span key={i} className="f-op">{p.texto}</span>;
          case "valor": return <span key={i} className="f-valor">{p.texto}</span>;
          case "parametro": return <span key={i} className="f-medida" title="Parámetro">{p.nombre}</span>;
          default: return <span key={i} className="f-texto">{p.texto}</span>;
        }
      })}
    </p>
  );
}

/** Vista de medidas: los nombres a la izquierda y, en el centro, qué hace cada una y cómo se calcula, con su editor. */
export function VistaMedidas({ id, def, cambiar, catalogo, puedeEditar }: Props) {
  const [sel, setSel] = useState(0);
  const [editando, setEditando] = useState(false);
  const [foco, setFoco] = useState(false);
  const [validacion, setValidacion] = useState<{ para: string; r: ValidacionMedida } | null>(null);
  const [lista, setLista] = useState("");
  // «Elegir» (constructor) o «Escribir a mano»; null = lo que encaje con la fórmula de la medida.
  const [modo, setModo] = useState<"elegir" | "escribir" | null>(null);
  // Lo que se está construyendo eligiendo (puede estar a medias: la fórmula solo cambia cuando está completa).
  const [construida, setConstruida] = useState<{ indice: number; r: Receta } | null>(null);
  const medida: Medida | undefined = def.medidas[sel] ?? def.medidas[0];
  const indice = medida ? def.medidas.indexOf(medida) : -1;
  const expresion = medida?.expresion ?? "";
  const parametros = (def.parametros ?? []).map(p => p.nombre);
  const explicacion = medida ? explicarMedida(expresion, parametros) : null;
  const frase = medida ? fraseMedida(expresion) : null;
  const pendiente = revisar(expresion);
  const leida = recetaDe(expresion, parametros);
  const receta = construida?.indice === indice ? construida.r : leida;
  const modoActual = modo ?? (leida ? "elegir" : "escribir");
  const poner = (p: Partial<Medida>) => { setLista(""); cambiar({ ...def, medidas: def.medidas.map((m, i) => (i === indice ? { ...m, ...p } : m)) }); };
  const elegir = (i: number, editar = false) => { setSel(i); setEditando(editar); setFoco(editar); setValidacion(null); setLista(""); setModo(null); setConstruida(null); };
  /** Al elegir algo en el constructor: la fórmula se actualiza en cuanto está completa. */
  function construir(r: Receta) {
    setConstruida({ indice, r });
    const f = formulaDe(r);
    if (f && f !== expresion) poner({ expresion: f });
  }

  // Lo que el autocompletado conoce: tablas con sus columnas cargadas y las demás medidas.
  const datos: Datos = {
    tablas: def.tablas.map(t => ({ nombre: t.nombre, columnas: catalogo?.tablas.find(x => igual(x.nombre, t.nombre))?.columnas ?? [] })),
    medidas: def.medidas.filter(m => m !== medida),
  };
  const numerica = datos.tablas.flatMap(t => t.columnas.filter(c => esNumero(c.tipo)).map(c => ({ t: t.nombre, c: c.nombre })))[0]
    ?? datos.tablas.flatMap(t => t.columnas.map(c => ({ t: t.nombre, c: c.nombre })))[0];
  const ejemplos = plantillas(numerica ? `${citarTabla(numerica.t)}[${numerica.c}]` : null, numerica ? citarTabla(numerica.t) : def.tablas[0] ? citarTabla(def.tablas[0].nombre) : null);
  // Para el constructor: los campos con su tipo y los valores que tiene un campo (para las condiciones).
  const campos: CampoModelo[] = datos.tablas.flatMap(t => t.columnas.map(c => ({ campo: `${t.nombre}[${c.nombre}]`, tabla: t.nombre, columna: c.nombre, tipo: c.tipo })));
  const valoresDe = (campo: string) => api.consultar(id, { dimensiones: [campo], medidas: [], filtros: [], orden: [], calculosRapidos: [], limite: 500, totalGeneral: false })
    .then(r => r.filas.map(f => (f[0] == null ? "" : String(f[0]))).filter(Boolean));

  // Se valida con el servidor mientras se escribe (con una pausa), solo si a simple vista está completa.
  useEffect(() => {
    if (!editando || !expresion.trim() || revisar(expresion)) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      api.validarMedida(id, expresion, medida?.nombre, def)
        .then(r => { if (vigente) setValidacion({ para: expresion, r }); })
        .catch(x => { if (vigente) setValidacion({ para: expresion, r: { valida: false, mensaje: msj(x) } }); });
    }, 500);
    return () => { vigente = false; window.clearTimeout(t); };
  }, [expresion, editando]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = validacion?.para === expresion ? validacion.r : null;

  function nueva() {
    let n = "Medida nueva", k = 2;
    while (def.medidas.some(m => igual(m.nombre, n))) n = `Medida nueva ${k++}`;
    cambiar({ ...def, medidas: [...def.medidas, { nombre: n, expresion: "", formato: "numero" }] });
    elegir(def.medidas.length, true);
  }

  /** Intro en la fórmula: si está bien, la medida queda lista y se cierra el editor. */
  async function terminar() {
    if (!medida) return;
    const p = revisar(expresion);
    if (!expresion.trim() || p) { setLista(p ?? "Escribe la fórmula."); return; }
    try {
      const r = await api.validarMedida(id, expresion, medida.nombre, def);
      setValidacion({ para: expresion, r });
      if (r.valida) { setEditando(false); setLista(`«${medida.nombre}» está lista. Guarda el modelo para conservarla.`); }
    } catch (x) { setValidacion({ para: expresion, r: { valida: false, mensaje: msj(x) } }); }
  }

  return (
    <div className="vista-lista">
      <aside className="lista-lateral" aria-label="Medidas del modelo">
        <h2>Medidas <span className="suave">{def.medidas.length}</span>
          {puedeEditar && <button type="button" className="btn compacto derecha" onClick={nueva} aria-label="Nueva medida" title="Nueva medida"><Icono n="mas" /></button>}</h2>
        {def.medidas.length === 0 && <p className="suave">No hay medidas. {puedeEditar ? "Crea una con «+»." : ""}</p>}
        <ul>
          {def.medidas.map((m, i) => (
            <li key={i}>
              <button type="button" className="elemento-lista" aria-current={i === indice ? "true" : undefined} onClick={() => elegir(i)}>
                <Icono n="medida" tam={16} /><span className="nombre">{m.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="contenido-vista" aria-label={medida ? `Medida ${medida.nombre}` : "Medida"}>
        {medida && (
          <>
            <header className="cabecera-vista">
              <h2>{medida.nombre}</h2>
              <span className="suave">{explicacion?.tipo ?? "Cálculo"} · {FORMATOS[medida.formato] ?? medida.formato}{medida.carpeta ? ` · ${medida.carpeta}` : ""}</span>
            </header>
            <div className="explicacion-medida">
              <span className="rotulo">Qué hace</span>
              <p className="frase-medida">{medida.descripcion || frase || (expresion.trim() ? "Termina la fórmula para ver qué hace." : "Todavía no tiene fórmula.")}</p>
              <span className="rotulo">Cómo se calcula</span>
              {explicacion
                ? <FormulaSencilla piezas={explicacion.piezas} alMedida={n => { const i = def.medidas.findIndex(m => igual(m.nombre, n)); if (i >= 0) elegir(i); }} />
                : <p className="suave">{pendiente ?? (expresion.trim() ? "No se pudo resumir esta fórmula." : "Escribe la fórmula abajo; aquí verás cómo se calcula.")}</p>}
            </div>
            {lista && <Mensaje nivel={lista.includes("está lista") ? "ok" : "aviso"}>{lista}</Mensaje>}

            <details className="formula-medida" open={editando} onToggle={e => setEditando((e.target as HTMLDetailsElement).open)}>
              <summary>{puedeEditar ? "Ver y editar la fórmula" : "Ver la fórmula"}</summary>
              {!puedeEditar ? <pre className="codigo">{enEspanol(expresion)}</pre> : (
                <div className="editar-medida">
                  <div className="fila-campos">
                    <label className="campo">Nombre<input value={medida.nombre} maxLength={80} onChange={e => poner({ nombre: e.target.value })} /></label>
                    <label className="campo">Formato<select value={medida.formato} onChange={e => poner({ formato: e.target.value })}>
                      {Object.entries(FORMATOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
                  </div>
                  <div className="selector-segmentos modo-formula" role="group" aria-label="Cómo crear la fórmula">
                    <button type="button" aria-pressed={modoActual === "elegir"} onClick={() => setModo("elegir")}>Elegir</button>
                    <button type="button" aria-pressed={modoActual === "escribir"} onClick={() => setModo("escribir")}>Escribir a mano</button>
                  </div>
                  {modoActual === "elegir" ? (receta
                    ? <ConstructorMedida receta={receta} cambiar={construir} campos={campos} tablas={def.tablas.map(t => t.nombre)}
                        medidas={def.medidas.filter(m => m !== medida).map(m => m.nombre)} parametros={parametros} valoresDe={valoresDe} />
                    : (
                      <Mensaje nivel="aviso">
                        Esta fórmula tiene una forma que no se puede construir eligiendo: cámbiala en «Escribir a mano» o empieza de nuevo.{" "}
                        <button type="button" className="btn compacto" onClick={() => setConstruida({ indice, r: recetaVacia() })}>Empezar de nuevo eligiendo</button>
                      </Mensaje>
                    )) : (
                    <>
                      <span className="rotulo">Fórmula (en español: suma, promedio, filas, si…; «/» no falla al dividir entre 0)</span>
                      <CampoFormula valor={enEspanol(expresion)} cambiar={x => poner({ expresion: x })} datos={datos} alConfirmar={terminar} foco={foco && editando}
                        etiqueta={`Fórmula de ${medida.nombre}`} marcador={`Por ejemplo: ${ejemplos[3].formula}`} />
                      <div className="ejemplos-formula">
                        <span className="rotulo">Ejemplos para empezar</span>
                        {ejemplos.map(x => (
                          <button key={x.titulo} type="button" className="ejemplo" title={`${x.descripcion}: ${x.formula}`}
                            onClick={() => { poner({ expresion: x.formula }); setFoco(true); }}>
                            <b>{x.titulo}</b><code>{x.formula}</code>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {pendiente && expresion.trim() && <Mensaje nivel="aviso">{pendiente}</Mensaje>}
                  {!pendiente && v && (v.valida
                    ? <Mensaje nivel="ok">La fórmula es correcta{catalogo?.cargado ? "" : " (sin datos cargados solo se comprueba la escritura)"}.{modoActual === "escribir" ? " Pulsa Intro para terminar." : ""}</Mensaje>
                    : <Mensaje nivel="error">{v.mensaje}{v.posicion != null ? ` (posición ${v.posicion})` : ""}</Mensaje>)}
                  <label className="campo">Descripción (qué hace)
                    <input value={medida.descripcion ?? ""} maxLength={300} placeholder={frase ?? "Explica con tus palabras qué calcula"}
                      onChange={e => poner({ descripcion: e.target.value || null })} /></label>
                  <div className="fila-botones">
                    <button type="button" className="btn principal compacto" onClick={terminar}>Terminar medida</button>
                    <button type="button" className="enlace derecha" onClick={() => { if (confirm(`¿Quitar la medida «${medida.nombre}»?`)) { cambiar({ ...def, medidas: def.medidas.filter((_, i) => i !== indice) }); elegir(0); } }}>Quitar medida</button>
                  </div>
                </div>
              )}
            </details>
          </>
        )}
      </section>
    </div>
  );
}
