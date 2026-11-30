import { useEffect, useRef, useState } from "react";
import { api, type Conexion, type TipoConector } from "../api";
import { CamposConexion } from "../CamposConexion";
import { IconoBuscar, IconoOrigen } from "./Iconos";
import { Navegador } from "./Navegador";
import {
  CATEGORIAS, conexionesSugeridas, conexionIgual, filtrarOrigenes, lecturaConCoste, nombreConexionSugerido, nombreDeArchivo, nombreUnico,
  OBJETO_CONSULTA, ORIGENES, partirCoincidencia, plantillaDe, seleccionDe, valoresAutocompletados,
  type CategoriaOrigen, type ClaveOrigen, type ElementoCarga, type Seleccion,
} from "./origenes";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

type Paso = { p: "origen" } | { p: "conectar"; origen: ClaveOrigen } | { p: "navegar"; conexion: Conexion; origen?: ClaveOrigen };

type Props = {
  /** Origen elegido desde la pantalla vacía del informe: se salta el primer paso. */
  inicial?: ClaveOrigen;
  /** Todo lo elegido, de una o de varias conexiones, con el nombre de tabla de cada cosa. */
  alCargar: (elementos: ElementoCarga[]) => Promise<void>;
  alCerrar: () => void;
};

/** Asistente «Obtener datos»: 1) origen · 2) conectar · 3) elegir tablas y cargar. Lo elegido se conserva al volver a otro origen. */
export function ObtenerDatos({ inicial, alCargar, alCerrar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [paso, setPaso] = useState<Paso>(inicial ? { p: "conectar", origen: inicial } : { p: "origen" });
  const [tipos, setTipos] = useState<TipoConector[] | null>(null);
  const [conexiones, setConexiones] = useState<Conexion[]>([]);
  // El paso «Conectar» espera a la lista: con ella se propone una conexión y se rellenan los campos.
  const [listas, setListas] = useState(false);
  const [error, setError] = useState("");
  // Lo que se va a cargar (puede venir de varias conexiones) y las columnas que ya se conocen de cada cosa.
  const [seleccion, setSeleccion] = useState<Seleccion[]>([]);
  const [columnas, setColumnas] = useState<Record<string, string[]>>({});
  const pedidas = useRef(new Set<string>());
  const [ultima, setUltima] = useState<{ conexion: Conexion; origen?: ClaveOrigen } | null>(null);

  useEffect(() => {
    const d = dialogo.current;
    if (d && !d.open) d.showModal();
  }, []);
  const recargar = () => api.conexiones().then(setConexiones).catch(e => setError(msj(e))).finally(() => setListas(true));
  useEffect(() => { api.tiposConector().then(setTipos).catch(e => setError(msj(e))); recargar(); }, []);

  // Columnas de lo elegido, para dibujarlo y proponer relaciones. Leer las columnas de una consulta de BigQuery la ejecuta
  // (y se factura): esas solo se conocen cuando la persona abre su vista previa.
  useEffect(() => {
    for (const s of seleccion) {
      if (s.clave in columnas || pedidas.current.has(s.clave)) continue;
      if (lecturaConCoste(s.conexion) && s.objeto.tipo === "consulta") continue;
      pedidas.current.add(s.clave);
      api.columnas(s.conexion.id, s.objeto)
        .then(cs => setColumnas(m => ({ ...m, [s.clave]: cs.map(c => c.nombre) })))
        .catch(() => setColumnas(m => ({ ...m, [s.clave]: [] })));
    }
  }, [seleccion, columnas]);

  const alternar = (s: Seleccion) => setSeleccion(l => (l.some(x => x.clave === s.clave) ? l.filter(x => x.clave !== s.clave) : [...l, s]));
  const anadir = (s: Seleccion) => setSeleccion(l => (l.some(x => x.clave === s.clave) ? l : [...l, s]));
  const quitar = (clave: string) => setSeleccion(l => l.filter(x => x.clave !== clave));
  const renombrar = (clave: string, nombre: string) => setSeleccion(l => l.map(x => (x.clave === clave ? { ...x, nombre } : x)));
  const navegar = (conexion: Conexion, origen?: ClaveOrigen) => { setError(""); setUltima({ conexion, origen }); setPaso({ p: "navegar", conexion, origen }); };

  const numero = paso.p === "origen" ? 1 : paso.p === "conectar" ? 2 : 3;

  return (
    <dialog ref={dialogo} className="asistente" aria-label="Obtener datos" onCancel={e => { e.preventDefault(); alCerrar(); }}>
      <header className="asistente-cab">
        <div>
          <h2>Obtener datos</h2>
          <ol className="asistente-pasos">
            {["Origen", "Conectar", "Elegir y cargar"].map((t, i) => <li key={t} aria-current={numero === i + 1 ? "step" : undefined}>{i + 1}. {t}</li>)}
          </ol>
        </div>
        <button type="button" className="btn compacto" aria-label="Cerrar" onClick={alCerrar}>✕</button>
      </header>
      <div className="asistente-cuerpo">
        {error && <div className="aviso error" role="alert">{error}</div>}
        {paso.p !== "navegar" && seleccion.length > 0 && ultima && (
          <div className="aviso" role="status">
            Llevas {seleccion.length} {seleccion.length === 1 ? "tabla elegida" : "tablas elegidas"}. Elige otro origen para añadir más, o{" "}
            <button type="button" className="btn compacto" onClick={() => navegar(ultima.conexion, ultima.origen)}>vuelve a lo elegido</button>
          </div>
        )}
        {paso.p === "origen" && (
          <ElegirOrigen conexiones={conexiones} elegir={origen => { setError(""); setPaso({ p: "conectar", origen }); }}
            usar={conexion => navegar(conexion)} />
        )}
        {paso.p === "conectar" && (tipos && listas
          ? <Conectar key={paso.origen} origen={paso.origen} tipos={tipos} conexiones={conexiones}
              alVolver={() => setPaso({ p: "origen" })}
              alConectar={async conexion => { await recargar(); navegar(conexion, paso.origen); }} />
          : <p className="suave">Cargando los conectores…</p>)}
        {paso.p === "navegar" && (
          <Navegador key={paso.conexion.id} conexion={paso.conexion} conexiones={conexiones}
            seleccion={seleccion} columnas={columnas} alternar={alternar} anadir={anadir} quitar={quitar} renombrar={renombrar}
            alColumnas={(clave, cs) => setColumnas(m => ({ ...m, [clave]: cs }))}
            alOtraConsulta={async (nueva, nombreTabla) => { await recargar(); anadir(seleccionDe(nueva, OBJETO_CONSULTA, nombreTabla)); }}
            alMasDatos={() => setPaso({ p: "origen" })}
            alVolver={() => setPaso(paso.origen ? { p: "conectar", origen: paso.origen } : { p: "origen" })}
            alCargar={() => alCargar(seleccion.map(s => ({ conexionId: s.conexion.id, objeto: s.objeto, nombre: s.nombre })))} />
        )}
      </div>
    </dialog>
  );
}

/** Buscador de orígenes con categorías: se escribe «ODBC» o «excel» y salen solo las tarjetas que coinciden. */
function ElegirOrigen({ conexiones, elegir, usar }: { conexiones: Conexion[]; elegir: (o: ClaveOrigen) => void; usar: (c: Conexion) => void }) {
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState<CategoriaOrigen | "Todo">("Todo");
  const lista = filtrarOrigenes(texto, categoria);
  return (
    <>
      <div className="buscador-origenes">
        <IconoBuscar />
        <input type="search" aria-label="Buscar un origen de datos" placeholder="Buscar un origen: SQL Server, Excel, ODBC…" autoFocus
          value={texto} onChange={e => setTexto(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && lista.length === 1) { e.preventDefault(); elegir(lista[0].clave); } }} />
        {texto && <button type="button" className="btn compacto" aria-label="Borrar la búsqueda" onClick={() => setTexto("")}>✕</button>}
      </div>
      <div className="chips-origen" role="group" aria-label="Categoría">
        {(["Todo", ...CATEGORIAS] as const).map(c => (
          <button key={c} type="button" aria-pressed={categoria === c} onClick={() => setCategoria(c)}>{c}</button>
        ))}
      </div>
      <div className="tarjetas-origen">
        {lista.map(o => {
          const [antes, dentro, despues] = partirCoincidencia(o.nombre, texto);
          return (
            <button key={o.clave} type="button" className="tarjeta-origen" onClick={() => elegir(o.clave)} title={o.descripcion}>
              <IconoOrigen origen={o.clave} tam={26} />
              <span className="tarjeta-origen-texto">
                <strong>{antes}{dentro && <mark>{dentro}</mark>}{despues}</strong>
                <small className="suave">{o.categoria}</small>
              </span>
            </button>
          );
        })}
        {lista.length === 0 && <p className="suave">Ningún origen coincide con «{texto}». Prueba con «SQL», «Excel», «CSV» u «ODBC».</p>}
      </div>
      {conexiones.length > 0 && (
        <>
          <h3>Usar una conexión guardada</h3>
          <ul className="conexiones-guardadas">
            {conexiones.map(c => <li key={c.id}><button type="button" onClick={() => usar(c)}><b>{c.nombre}</b> <span className="suave">{c.tipo}</span></button></li>)}
          </ul>
        </>
      )}
    </>
  );
}

/** Una línea que distingue cada conexión propuesta. De las del equipo no se muestra ningún valor: no llegan al navegador. */
function detalleConexion(c: Conexion): string {
  if (c.entorno) return c.parametros.consulta ? "consulta SQL sobre un origen del equipo" : "detectada en este equipo (variables de entorno)";
  const p = c.parametros;
  if (p.archivo) return nombreDeArchivo(p.archivo);
  return [p.dsn, p.servidor, p.baseDatos].filter(Boolean).join(" / ") || "guardada";
}

function Conectar({ origen, tipos, conexiones, alVolver, alConectar }: {
  origen: ClaveOrigen; tipos: TipoConector[]; conexiones: Conexion[];
  alVolver: () => void; alConectar: (c: Conexion) => Promise<void>;
}) {
  const plantilla = plantillaDe(origen);
  const conector = tipos.find(t => t.tipo === plantilla.tipo);
  // Lo que ya hay para este origen: las del equipo primero. Se propone la primera; «nueva» abre el formulario.
  const sugeridas = conexionesSugeridas(conexiones, plantilla);
  const [eleccion, setEleccion] = useState<number | "nueva">(() => sugeridas[0]?.id ?? "nueva");
  const [valores, setValores] = useState<Record<string, string>>(() => (conector ? valoresAutocompletados(conector, plantilla, sugeridas) : {}));
  const copiadaDe = sugeridas.find(c => !c.entorno);
  const [secretos, setSecretos] = useState<Record<string, string>>({});
  const [nombrePropio, setNombrePropio] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [enviada, setEnviada] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const nombre = nombrePropio ?? nombreConexionSugerido(origen, valores);

  if (!conector) return <div className="aviso error">Este servidor no tiene el conector «{plantilla.tipo}».</div>;
  const preguntados = conector.campos.filter(f => !(f.clave in plantilla.fijos));
  const basicos = preguntados.filter(f => !plantilla.avanzados.includes(f.clave) && !plantilla.credenciales.includes(f.clave));
  const avanzados = preguntados.filter(f => plantilla.avanzados.includes(f.clave));
  const credenciales = preguntados.filter(f => plantilla.credenciales.includes(f.clave));
  const comunes = { tipo: conector.tipo, valores, cambiarValores: setValores, secretos, cambiarSecretos: setSecretos, prefijo: "od", alError: setError };

  async function conectar(e: React.FormEvent) {
    e.preventDefault();
    const elegida = sugeridas.find(c => c.id === eleccion);
    if (elegida) {
      setError(""); setOcupado(true);
      try { await alConectar(elegida); } catch (x) { setError(msj(x)); setOcupado(false); }
      return;
    }
    const falta = conector!.campos.find(f => f.obligatorio && !(f.secreto ? secretos[f.clave] : valores[f.clave]));
    if (falta) { setError(`Falta el campo «${falta.etiqueta}».`); return; }
    if (valores.autenticacion === "Básica" && !valores.usuario?.trim()) { setError("Escribe el nombre de usuario o elige la autenticación de Windows."); return; }
    setError(""); setOcupado(true);
    try {
      const igual = conexionIgual(conexiones, conector!.tipo, valores, secretos);
      const conexion = igual ?? await api.crearConexion({
        nombre: nombreUnico(nombre.trim() || nombreConexionSugerido(origen, valores), conexiones.map(c => c.nombre), 80),
        tipo: conector!.tipo, parametros: valores, secretos,
      });
      if (conexion.estado === "Pendiente") { setEnviada(true); setOcupado(false); return; }
      await alConectar(conexion);
    } catch (x) { setError(msj(x)); setOcupado(false); }
  }

  return (
    enviada ? <div className="conectar">
      <p className="aviso" role="status">Conexión enviada a aprobación. Estará disponible en Obtener datos cuando se apruebe.</p>
      <button type="button" className="btn" onClick={alVolver}>Volver a los orígenes</button>
    </div> : <form className="conectar" onSubmit={conectar} noValidate>
      <h3><IconoOrigen origen={origen} tam={22} /> {ORIGENES.find(o => o.clave === origen)!.nombre}</h3>
      {origen === "bigquery"
        ? <div className="aviso">BigQuery se conecta por el DSN ODBC de este equipo (por ejemplo BQCOL), con su propia cuenta de Google. Leer una tabla ejecuta <code>SELECT *</code>, que BigQuery factura.</div>
        : conector.limitaciones && <div className="aviso atencion">{conector.limitaciones}</div>}
      {error && <div className="aviso error" role="alert">{error}</div>}

      {sugeridas.length > 0 && (
        <fieldset className="conexiones-detectadas">
          <legend>Conexión</legend>
          {sugeridas.map(c => (
            <label key={c.id} className="opcion-conexion">
              <input type="radio" name="od-eleccion" checked={eleccion === c.id} onChange={() => { setEleccion(c.id); setError(""); }} />
              <span><b>{c.nombre}</b> <small className="suave">{detalleConexion(c)}</small></span>
            </label>
          ))}
          <label className="opcion-conexion">
            <input type="radio" name="od-eleccion" checked={eleccion === "nueva"} onChange={() => { setEleccion("nueva"); setError(""); }} />
            <span><b>Otra conexión</b> <small className="suave">escribir los datos</small></span>
          </label>
        </fieldset>
      )}

      {eleccion === "nueva" && (
        <>
          {copiadaDe && (
            <p className="suave">Datos copiados de «{copiadaDe.nombre}». {conector.campos.some(f => f.secreto) ? "Las contraseñas no se copian." : ""}</p>
          )}
          <h4 className="seccion-conexion">Configuración de la conexión</h4>
          <CamposConexion {...comunes} campos={basicos} />
          {avanzados.length > 0 && (
            <details className="avanzadas" open={!!valores.consulta}>
              <summary>Opciones avanzadas</summary>
              <CamposConexion {...comunes} campos={avanzados} />
            </details>
          )}
          {credenciales.length > 0 && (
            <>
              <h4 className="seccion-conexion">Credenciales de conexión</h4>
              <CamposConexion {...comunes} campos={credenciales} />
            </>
          )}
          <div className="campo">
            <label htmlFor="od-nombre">Nombre de la conexión</label>
            <input id="od-nombre" value={nombre} maxLength={80} onChange={e => setNombrePropio(e.target.value)} />
          </div>
        </>
      )}
      <div className="asistente-pie">
        <button type="button" className="btn" onClick={alVolver} disabled={ocupado}>← Atrás</button>
        <span />
        <button className="btn principal" disabled={ocupado}>{ocupado ? "Conectando…" : "Conectar"}</button>
      </div>
    </form>
  );
}
