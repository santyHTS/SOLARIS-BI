// Datos que el panel pide al servidor (muestras y análisis), traducidos a los nombres que se ven y guardados mientras no cambien los datos.
import { useEffect, useState } from "react";
import { api, type AnalisisRelacion, type MuestraTabla, type RenombreModelo } from "../api";
import { invertirAnalisis } from "./modelo";
import { columnaEnDatos, columnaVista, tablaEnDatos } from "./renombrar";

const msj = (x: unknown) => (x instanceof Error ? x.message : "Error inesperado.");
const muestras = new Map<string, Promise<MuestraTabla>>();
const analisis = new Map<string, Promise<AnalisisRelacion>>();
const LIMITE_CACHE = 60;
function guardar<T>(m: Map<string, T>, k: string, v: T) {
  m.set(k, v);
  if (m.size > LIMITE_CACHE) m.delete(m.keys().next().value!);
}

export type Carga<T> = { datos: T | null; error: string; cargando: boolean };

/** Las primeras filas de una tabla cargada, con los nombres que se ven en el editor. */
export function useMuestra(id: number, tabla: string | null, version: string, renombres: RenombreModelo[], filas = 50): Carga<MuestraTabla> {
  const [estado, setEstado] = useState<Carga<MuestraTabla>>({ datos: null, error: "", cargando: false });
  const enDatos = tabla ? tablaEnDatos(renombres, tabla) : null;
  const clave = `${id}|${version}|${enDatos}|${filas}`;
  const firma = JSON.stringify(renombres);
  useEffect(() => {
    if (!enDatos || !version) { setEstado({ datos: null, error: "", cargando: false }); return; }
    let vigente = true;
    setEstado(e => ({ ...e, cargando: true, error: "" }));
    let p = muestras.get(clave);
    if (!p) { p = api.muestraTabla(id, enDatos, filas); guardar(muestras, clave, p); p.catch(() => muestras.delete(clave)); }
    p.then(m => {
      if (!vigente) return;
      const rs: RenombreModelo[] = JSON.parse(firma);
      const columnas = m.columnas.map(c => ({ ...c, nombre: columnaVista(rs, enDatos, c.nombre) }));
      setEstado({ datos: { ...m, columnas }, error: "", cargando: false });
    }).catch(x => { if (vigente) setEstado({ datos: null, error: msj(x), cargando: false }); });
    return () => { vigente = false; };
  }, [clave, firma, enDatos, id, version, filas]);
  return estado;
}

export type Par = { desdeTabla: string; desdeColumna: string; haciaTabla: string; haciaColumna: string };

/** Análisis de dos columnas con todos los datos cargados. Se pide una vez por pareja y se orienta como se mire. */
export function useAnalisis(id: number, par: Par | null, version: string, renombres: RenombreModelo[]): Carga<AnalisisRelacion> {
  const [estado, setEstado] = useState<Carga<AnalisisRelacion>>({ datos: null, error: "", cargando: false });
  const enDatos = par && {
    desdeTabla: tablaEnDatos(renombres, par.desdeTabla), desdeColumna: columnaEnDatos(renombres, par.desdeTabla, par.desdeColumna),
    haciaTabla: tablaEnDatos(renombres, par.haciaTabla), haciaColumna: columnaEnDatos(renombres, par.haciaTabla, par.haciaColumna),
  };
  const a = enDatos && `${enDatos.desdeTabla}[${enDatos.desdeColumna}]`.toLowerCase();
  const b = enDatos && `${enDatos.haciaTabla}[${enDatos.haciaColumna}]`.toLowerCase();
  const alReves = !!a && !!b && a > b;
  const clave = enDatos ? `${id}|${version}|${alReves ? `${b}|${a}` : `${a}|${b}`}` : "";
  const firma = JSON.stringify(enDatos);
  const firmaRs = JSON.stringify(renombres);
  useEffect(() => {
    const p0: Par | null = JSON.parse(firma);
    const rs: RenombreModelo[] = JSON.parse(firmaRs);
    // Lo que devuelve el servidor usa los nombres de los datos cargados: se pasan a los que se ven.
    const tv = (t: string) => { let n = t; for (const r of rs) if (r.tipo === "tabla" && r.de.toLowerCase() === n.toLowerCase()) n = r.a; return n; };
    const vista = (x: AnalisisRelacion): AnalisisRelacion => rs.length === 0 ? x : {
      ...x,
      desde: x.desde && { ...x.desde, tabla: tv(x.desde.tabla), columna: columnaVista(rs, x.desde.tabla, x.desde.columna) },
      hacia: x.hacia && { ...x.hacia, tabla: tv(x.hacia.tabla), columna: columnaVista(rs, x.hacia.tabla, x.hacia.columna) },
      recomendada: x.recomendada && {
        ...x.recomendada, desdeTabla: tv(x.recomendada.desdeTabla), desdeColumna: columnaVista(rs, x.recomendada.desdeTabla, x.recomendada.desdeColumna),
        haciaTabla: tv(x.recomendada.haciaTabla), haciaColumna: columnaVista(rs, x.recomendada.haciaTabla, x.recomendada.haciaColumna),
      },
    };
    if (!p0) { setEstado({ datos: null, error: "", cargando: false }); return; }
    let vigente = true;
    setEstado(e => ({ ...e, cargando: true, error: "" }));
    let p = analisis.get(clave);
    if (!p) {
      const pedido = alReves ? { desdeTabla: p0.haciaTabla, desdeColumna: p0.haciaColumna, haciaTabla: p0.desdeTabla, haciaColumna: p0.desdeColumna } : p0;
      p = api.analizarRelacion(id, pedido);
      guardar(analisis, clave, p);
      p.catch(() => analisis.delete(clave));
    }
    p.then(r => { if (vigente) setEstado({ datos: vista(alReves ? invertirAnalisis(r) : r), error: "", cargando: false }); })
      .catch(x => { if (vigente) setEstado({ datos: null, error: msj(x), cargando: false }); });
    return () => { vigente = false; };
  }, [clave, firma, firmaRs, alReves, id]);
  return estado;
}
