import { useEffect, useState } from "react";
import { api, type Archivo, type Campo } from "./api";
import { ocultoPorAutenticacion } from "./editor/origenes";

type Valores = Record<string, string>;
type Props = {
  campos: Campo[];
  valores: Valores; cambiarValores: (v: Valores) => void;
  secretos: Valores; cambiarSecretos: (v: Valores) => void;
  /** Hay secretos ya guardados: se dejan como están si no se escribe nada. */
  guardados?: boolean;
  prefijo?: string;
  alError: (m: string) => void;
};

const ACEPTA: Record<string, string> = { csv: ".csv,.txt", excel: ".xlsx,.xls" };
const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");

/** Los campos de un conector. El formulario se genera con lo que declara cada conector en el servidor. */
export function CamposConexion(p: Props & { tipo: string }) {
  const { valores, secretos, prefijo = "cx" } = p;
  const poner = (clave: string, x: string) => p.cambiarValores({ ...valores, [clave]: x });
  const ponerSecreto = (clave: string, x: string) => p.cambiarSecretos({ ...secretos, [clave]: x });
  // Los DSN de este equipo: solo sus nombres, para elegirlos de una lista.
  const [dsn, setDsn] = useState<string[]>([]);
  const pideDsn = p.tipo === "Odbc" && p.campos.some(f => f.clave === "dsn");
  useEffect(() => { if (pideDsn) api.dsn().then(setDsn).catch(() => setDsn([])); }, [pideDsn]);

  return (
    <>
      {p.campos.filter(f => !ocultoPorAutenticacion(f.clave, valores)).map(f => {
        const id = `${prefijo}-${f.clave}`;
        const guardado = f.secreto && p.guardados;
        return (
          <div className="campo" key={f.clave}>
            <label htmlFor={id}>{f.etiqueta}{f.obligatorio ? " *" : ""}</label>
            {f.tipo === "seleccion" ? (
              <select id={id} value={valores[f.clave] ?? ""} onChange={e => poner(f.clave, e.target.value)}>
                {f.opciones?.map(o => <option key={o}>{o}</option>)}
              </select>
            ) : f.tipo === "archivo" ? (
              <SelectorArchivo id={id} extensiones={ACEPTA[p.tipo.toLowerCase()] ?? ".csv,.txt,.xlsx,.xls"}
                valor={valores[f.clave] ?? ""} cambiar={x => poner(f.clave, x)} alError={p.alError} />
            ) : f.tipo === "area" && !f.secreto ? (
              <textarea id={id} rows={f.clave === "consulta" ? 8 : 5} value={valores[f.clave] ?? ""} autoComplete="off" spellCheck={false}
                className={f.clave === "consulta" ? "codigo-sql" : undefined} maxLength={8000}
                onChange={e => poner(f.clave, e.target.value)} />
            ) : f.tipo === "area" ? (
              <textarea id={id} rows={5} value={secretos[f.clave] ?? ""} autoComplete="off" spellCheck={false}
                placeholder={guardado ? "Guardado. Pega uno nuevo solo si quieres cambiarlo." : ""}
                onChange={e => ponerSecreto(f.clave, e.target.value)} />
            ) : f.secreto ? (
              <input id={id} type="password" autoComplete="new-password" value={secretos[f.clave] ?? ""}
                placeholder={guardado ? "Guardado. Escribe uno nuevo solo si quieres cambiarlo." : ""}
                onChange={e => ponerSecreto(f.clave, e.target.value)} />
            ) : f.clave === "dsn" && pideDsn ? (
              <>
                <input id={id} list={`${id}-lista`} autoComplete="off" spellCheck={false} placeholder={dsn.length ? "Elige un DSN de este equipo o escribe uno" : ""}
                  value={valores[f.clave] ?? ""} onChange={e => poner(f.clave, e.target.value)} />
                <datalist id={`${id}-lista`}>{dsn.map(n => <option key={n} value={n} />)}</datalist>
              </>
            ) : (
              <input id={id} type={f.tipo === "numero" ? "number" : "text"} min={f.tipo === "numero" ? 1 : undefined} max={f.clave === "tiempoEspera" ? 60 : undefined}
                value={valores[f.clave] ?? ""} onChange={e => poner(f.clave, e.target.value)} />
            )}
            {f.ayuda && <small className="suave">{f.ayuda}</small>}
          </div>
        );
      })}
    </>
  );
}

function SelectorArchivo({ id, extensiones, valor, cambiar, alError }: {
  id: string; extensiones: string; valor: string; cambiar: (v: string) => void; alError: (m: string) => void;
}) {
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  useEffect(() => { api.archivos().then(setArchivos).catch(() => setArchivos([])); }, []);
  const lista = extensiones.split(",");
  const admitidos = archivos.filter(a => lista.some(x => a.nombre.toLowerCase().endsWith(x)));

  async function subir(f: File | undefined) {
    if (!f) return;
    alError(""); setSubiendo(true);
    try {
      if (!lista.some(x => f.name.toLowerCase().endsWith(x))) throw new Error(`Solo se admiten archivos ${lista.join(", ")}.`);
      const r = await api.subirArchivo(f);
      setArchivos(await api.archivos());
      cambiar(r.nombre);
    } catch (x) { alError(msj(x)); }
    setSubiendo(false);
  }

  return (
    <>
      <div className={`zona-archivo ${encima ? "encima" : ""}`}
        onDragOver={e => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
        onDrop={e => { e.preventDefault(); setEncima(false); subir(e.dataTransfer.files[0]); }}>
        <span>{subiendo ? "Subiendo…" : "Arrastra el archivo aquí o elígelo (máx. 50 MB)"}</span>
        <input type="file" aria-label="Subir archivo nuevo" accept={extensiones} disabled={subiendo}
          onChange={e => { subir(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <select id={id} value={valor} onChange={e => cambiar(e.target.value)}>
        <option value="">— o elige un archivo ya subido —</option>
        {admitidos.map(a => <option key={a.nombre} value={a.nombre}>{a.nombre}</option>)}
      </select>
    </>
  );
}
