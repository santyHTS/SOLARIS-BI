import { useEffect, useRef, useState } from "react";
import { api, type Analisis, type ResumenEspecificacion, type ResumenTablero } from "./api";
import { VistaAnalisis } from "./VistaAnalisis";

type Props = { puedeEditar: boolean };

export function Inicio({ puedeEditar }: Props) {
  const [tableros, setTableros] = useState<ResumenTablero[]>([]);
  const [especs, setEspecs] = useState<ResumenEspecificacion[]>([]);
  const [nombre, setNombre] = useState("");
  const [creando, setCreando] = useState(false);
  const [analisis, setAnalisis] = useState<{ titulo: string; a: Analisis } | null>(null);
  const [error, setError] = useState("");
  const fichero = useRef<HTMLInputElement>(null);

  const cargar = () => {
    api.tableros().then(setTableros).catch(e => setError(e.message));
    api.especificaciones().then(setEspecs).catch(e => setError(e.message));
  };
  useEffect(cargar, []);

  async function crearTablero(e: React.FormEvent) {
    e.preventDefault(); setError("");
    try { await api.crearTablero(nombre); setNombre(""); setCreando(false); cargar(); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo crear."); }
  }

  async function importar(f: File | undefined) {
    if (!f) return;
    setError("");
    if (f.size > 2 * 1024 * 1024) { setError("El documento supera los 2 MB."); return; }
    try {
      const r = await api.importar(await f.text());
      setAnalisis({ titulo: r.titulo, a: r.analisis });
      cargar();
    } catch (x) { setError(x instanceof Error ? x.message : "No se pudo importar."); }
    if (fichero.current) fichero.current.value = "";
  }

  async function abrir(id: number) {
    setError("");
    try { const r = await api.especificacion(id); setAnalisis({ titulo: r.titulo, a: r.analisis }); }
    catch (x) { setError(x instanceof Error ? x.message : "No se pudo abrir."); }
  }

  return (
    <div className="cuerpo">
      <h1>Herramientas</h1>
      {error && <div className="aviso error" role="alert">{error}</div>}

      {puedeEditar ? (
        <div className="rejilla">
          <button className="tarjeta accion" onClick={() => setCreando(true)}>
            <h3>Crear tablero</h3><span className="suave">Empieza un tablero vacío.</span>
          </button>
          <button className="tarjeta accion" onClick={() => fichero.current?.click()}>
            <h3>Importar Markdown</h3><span className="suave">Analiza un documento .md de especificación.</span>
          </button>
          <input ref={fichero} type="file" accept=".md,text/markdown,text/plain" hidden
            onChange={e => importar(e.target.files?.[0])} />
        </div>
      ) : <p className="suave">Tu rol es de solo lectura.</p>}

      {creando && (
        <form className="seccion tarjeta" onSubmit={crearTablero}>
          <div className="campo">
            <label htmlFor="nombre-tablero">Nombre del tablero</label>
            <input id="nombre-tablero" value={nombre} onChange={e => setNombre(e.target.value)} required autoFocus />
          </div>
          <button className="btn principal">Crear</button>{" "}
          <button type="button" className="btn" onClick={() => setCreando(false)}>Cancelar</button>
        </form>
      )}

      <div className="seccion cols-2">
        <div className="tarjeta">
          <h2>Tableros existentes</h2>
          {tableros.length ? (
            <table className="datos"><thead><tr><th>Nombre</th><th>Versión</th><th>Actualizado</th></tr></thead>
              <tbody>{tableros.map(t => (
                <tr key={t.id}><td>{t.nombre}</td><td>{t.version}</td><td>{new Date(t.actualizado).toLocaleString("es-ES")}</td></tr>
              ))}</tbody></table>
          ) : <p className="suave">Todavía no hay tableros.</p>}
        </div>
        <div className="tarjeta">
          <h2>Especificaciones importadas</h2>
          {especs.length ? (
            <table className="datos"><thead><tr><th>Título</th><th>Importada</th><th></th></tr></thead>
              <tbody>{especs.map(s => (
                <tr key={s.id}><td>{s.titulo}</td><td>{new Date(s.importada).toLocaleString("es-ES")}</td>
                  <td><button className="btn" onClick={() => abrir(s.id)}>Ver análisis</button></td></tr>
              ))}</tbody></table>
          ) : <p className="suave">Todavía no has importado ningún documento.</p>}
        </div>
      </div>

      {analisis && (
        <section className="seccion">
          <h2>Análisis: {analisis.titulo}</h2>
          <VistaAnalisis a={analisis.a} />
        </section>
      )}
    </div>
  );
}
