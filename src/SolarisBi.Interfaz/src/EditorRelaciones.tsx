import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Catalogo, DefinicionModelo, EstadoActualizacion, RenombreModelo } from "./api";
import { DiagramaRelaciones } from "./diagrama/DiagramaRelaciones";
import { useAnalisis } from "./relaciones/datos";
import { estadoRelacion, sinComprobar } from "./relaciones/estados";
import { problemasEstructurales, validarConfigurada } from "./relaciones/modelo";
import { errorNombreColumna } from "./relaciones/renombrar";
import { NADA, type Entorno, type Seleccion } from "./relaciones/tipos";
import { DialogoRelacion } from "./vistas/DialogoRelacion";
import { FichaCardinalidad } from "./vistas/FichaCardinalidad";

type Props = {
  id: number; def: DefinicionModelo; cambiar: (d: DefinicionModelo) => void;
  catalogo: Catalogo | null; estado: EstadoActualizacion | null; puedeEditar: boolean;
  renombres: RenombreModelo[];
  /** Cambia el nombre en el modelo y en el informe; devuelve el motivo si no vale. */
  renombrar: (r: RenombreModelo) => string | null;
  deshacer: (() => void) | null;
};

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Vista de relaciones: solo el diagrama. Al pulsar una línea se abre encima su cardinalidad, si es correcta y cómo cambiarla. */
export function EditorRelaciones(p: Props) {
  const { id, def, catalogo, estado } = p;
  const [seleccion, setSeleccion] = useState<Seleccion>(NADA);
  const [dialogo, setDialogo] = useState<{ tabla: string; columna: string } | null>(null);
  const [alto, setAlto] = useState(560);
  const zona = useRef<HTMLDivElement>(null);

  // El diagrama ocupa lo que queda de ventana.
  useLayoutEffect(() => {
    const medir = () => setAlto(Math.max(420, window.innerHeight - Math.max(0, zona.current?.getBoundingClientRect().top ?? 200) - 48));
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);

  // Ctrl+Z deshace el último cambio sin guardar y Escape suelta lo elegido (fuera de los campos de texto y de las ventanas).
  const deshacer = p.deshacer;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const fuera = !(e.target as HTMLElement).closest("input, textarea, select, dialog");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey && deshacer && fuera) { e.preventDefault(); deshacer(); }
      if (e.key === "Escape" && fuera) setSeleccion(NADA);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [deshacer]);

  // Si lo elegido desaparece (deshacer, quitar), se cierra la ficha.
  useEffect(() => {
    if (seleccion.tipo === "relacion" && !def.relaciones[seleccion.indice]) setSeleccion(NADA);
  }, [def, seleccion]);

  const version = estado?.cargado ? String(estado.cargadoEn ?? "") : "";
  const relacion = seleccion.tipo === "relacion" ? def.relaciones[seleccion.indice] : undefined;
  const analisis = useAnalisis(id, relacion ?? null, version, p.renombres);
  const estructurales = useMemo(() => problemasEstructurales(def), [def]);
  const estadosRel = useMemo(() => {
    const lista = def.relaciones.map((r, i) => estadoRelacion(r, i, estructurales, {}, estado));
    // La línea elegida usa el análisis con todos los datos: si su cardinalidad no cuadra, se pone en rojo al momento.
    if (seleccion.tipo !== "relacion" || !relacion || !analisis.datos) return lista;
    const v = validarConfigurada(relacion, analisis.datos);
    return v.nivel === "error" ? lista.map((e, i) => (i === seleccion.indice ? v : e)) : lista;
  }, [def, estructurales, estado, seleccion, relacion, analisis.datos]);
  const columnasDe = useCallback((t: string) => catalogo?.tablas.find(x => igual(x.nombre, t))?.columnas ?? [], [catalogo]);
  const seleccionar = useCallback((s: Seleccion) => setSeleccion(s), []);

  const entorno: Entorno = {
    id, def, cambiar: p.cambiar, catalogo, estado, puedeEditar: p.puedeEditar, renombres: p.renombres, version,
    estadosTablas: {}, estadosRel, problemas: estructurales, comprobaciones: sinComprobar(), seleccionar, columnasDe,
    renombrarTabla: (de, a) => p.renombrar({ tipo: "tabla", tabla: "", de, a }),
    renombrarColumna: (tabla, de, a) => errorNombreColumna(columnasDe(tabla).map(c => c.nombre), a, de) ?? p.renombrar({ tipo: "columna", tabla, de, a }),
  };
  const cerrar = () => setSeleccion(NADA);
  const ficha = seleccion.tipo === "relacion" && relacion ? <FichaCardinalidad key={seleccion.indice} entorno={entorno} indice={seleccion.indice} alCerrar={cerrar} />
    : seleccion.tipo === "nueva" ? <FichaCardinalidad key={JSON.stringify(seleccion)} entorno={entorno} propuesta={seleccion} alCerrar={cerrar} /> : undefined;

  return (
    <div className="vista-relaciones" ref={zona}>
      {p.renombres.length > 0 && <div className="aviso atencion" role="status">Hay cambios de nombre sin guardar: al guardar se aplican también a los datos cargados y al informe.</div>}
      <DiagramaRelaciones entorno={entorno} seleccion={seleccion} alSeleccionar={s => seleccionar(s)} alto={alto} ficha={ficha}
        alProponer={r => seleccionar({ tipo: "nueva", ...r })}
        alNuevaRelacion={() => setDialogo(seleccion.tipo === "tablas" ? { tabla: seleccion.tablas[0], columna: seleccion.columna ?? "" } : { tabla: def.tablas[0]?.nombre ?? "", columna: "" })} />
      {dialogo && <DialogoRelacion entorno={entorno} inicial={dialogo} cerrar={() => setDialogo(null)} />}
    </div>
  );
}
