import { useEffect, useState } from "react";
import { api, seleccionarEspacio, type Espacio, type Usuario } from "./api";
import { Espacios } from "./Espacios";
import { Acceso } from "./Acceso";
import { Conexiones } from "./Conexiones";
import { Modelos } from "./Modelos";
import type { Contexto } from "./EditorModelo";
import type { VistaEditor } from "./editor/BarraEditor";
import { Icono, type NombreIcono } from "./editor/Iconos";
import { MarcaSolaris } from "./MarcaSolaris";
import { Portada } from "./Portada";
import { Portal } from "./portal/Portal";

type Tema = "claro" | "oscuro";
// «Herramientas» (Inicio.tsx) queda fuera del carril por ahora; el código sigue en el proyecto.
type Vista = "inicio" | "conexiones" | "modelos" | "espacios";
const SECCIONES: Record<Vista, string> = { inicio: "Informes", conexiones: "Orígenes", modelos: "Modelos", espacios: "Espacios" };
const ICONOS: Record<Vista, NombreIcono> = { inicio: "informes", conexiones: "enchufe", modelos: "vistaModelo", espacios: "espacios" };
const AYUDAS: Record<Vista, string> = {
  inicio: "Áreas e informes publicados", conexiones: "Orígenes de datos y conexiones", modelos: "Modelos de datos e informes", espacios: "Espacios de trabajo y permisos",
};

function temaInicial(): Tema {
  try {
    const g = localStorage.getItem("tema");
    if (g === "claro" || g === "oscuro") return g;
  } catch { /* sin almacenamiento: se usa el del sistema */ }
  return matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [primeraVez, setPrimeraVez] = useState(false);
  const [inicializarAqui, setInicializarAqui] = useState(true);
  const [cargando, setCargando] = useState(true);
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [vista, setVista] = useState<Vista>("inicio");
  // El editor de un modelo pone su nombre de título y su pestaña en las migas.
  const [contexto, setContexto] = useState<Contexto>(null);

  // Modo temporal sin inicio de sesión (solo desarrollo en este equipo): lo decide el servidor.
  const [sinSesion, setSinSesion] = useState(false);
  const [modeloInicial, setModeloInicial] = useState<number | null>(null);
  const [vistaModelo, setVistaModelo] = useState<VistaEditor | undefined>(undefined);
  const [areaAbierta, setAreaAbierta] = useState<number | null>(null);
  const [espacios, setEspacios] = useState<Espacio[] | null>(null);
  const [espacioId, setEspacioId] = useState(1);
  const [errorEspacios, setErrorEspacios] = useState("");

  useEffect(() => {
    if (!usuario) return;
    let cancelado = false;
    api.espacios().then(lista => {
      if (cancelado) return;
      const elegido = lista.find(x => x.id === 1)?.id ?? lista[0]?.id ?? 1;
      seleccionarEspacio(elegido);
      setEspacioId(elegido);
      setEspacios(lista);
    }).catch(e => { if (!cancelado) setErrorEspacios(e.message); });
    return () => { cancelado = true; };
  }, [usuario]);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    try { localStorage.setItem("tema", tema); } catch { /* ignorar */ }
  }, [tema]);

  useEffect(() => {
    (async () => {
      try {
        const e = await api.estado();
        if (e.sinInicioDeSesion) setSinSesion(true); // siempre se empieza en la portada con su botón
        else {
          setPrimeraVez(e.necesitaConfiguracion);
          setInicializarAqui(e.inicializarAqui !== false);
          try { setUsuario(await api.yo()); } catch { /* sin sesión: se muestra el acceso */ }
        }
      } catch { /* servidor caído */ }
      setCargando(false);
    })();
  }, []);

  if (cargando) return <p className="cuerpo suave">Cargando…</p>;
  // Entra sin credenciales (solo desarrollo en este equipo) y muestra el portal.
  async function entrarSinSesion() {
    const u = await api.entrarLocal();
    setVista("inicio");
    setUsuario(u);
  }

  /** Abre el informe de un módulo del portal. */
  function abrirModelo(id: number, pestana?: VistaEditor) {
    setModeloInicial(id);
    setVistaModelo(pestana);
    setContexto(null);
    setVista("modelos");
  }

  if (!usuario) {
    return sinSesion
      ? <Portada alEntrar={entrarSinSesion} />
      : <Acceso primeraVez={primeraVez} inicializarAqui={inicializarAqui} alEntrar={setUsuario} />;
  }
  const esAdmin = usuario.rol === "Administrador";
  const espacio = espacios?.find(x => x.id === espacioId) ?? null;
  const propietario = espacio?.rol === "Propietario";
  const puedeEditar = propietario || espacio?.rol === "Editor";
  const puedeCrear = esAdmin || usuario.rol === "Editor";
  const secciones = (Object.keys(SECCIONES) as Vista[]).filter(s => s !== "espacios" || propietario || puedeCrear);
  function cambiarEspacio(id: number) {
    seleccionarEspacio(id);
    setEspacioId(id);
    setContexto(null);
    setAreaAbierta(null);
    setModeloInicial(null);
    setVistaModelo(undefined);
  }

  function irA(s: Vista) {
    if (s !== vista && contexto?.sinGuardar && !window.confirm("Hay cambios sin guardar. ¿Salir y perderlos?")) return;
    // Pulsar «Informes» estando en el portal vuelve a las áreas.
    if (s === "inicio" && vista === "inicio") setAreaAbierta(null);
    setModeloInicial(null); if (s !== vista) setContexto(null); setVista(s);
  }

  // Aspecto de programa de escritorio: barra de título fina arriba, carril de iconos a la izquierda y el área de trabajo.
  return (
    <div className="app-marco">
      <header className="cabecera barra-titulo">
        <MarcaSolaris />
        <div className="cabecera-titulo">
          <nav className="migas" aria-label="Dónde estás">
            {[SECCIONES[vista], ...(contexto?.migas ?? [])].map((m, i, l) => (
              <span key={i} aria-current={i === l.length - 1 ? "page" : undefined}>{m}{i < l.length - 1 ? " ›" : ""}</span>
            ))}
          </nav>
        </div>
        <div className="cabecera-acciones">
          {!!espacios?.length && <label>Espacio{" "}
            <select aria-label="Espacio de trabajo" value={espacioId} onChange={e => {
              if (contexto?.sinGuardar && !confirm("Hay cambios sin guardar. ¿Cambiar de espacio?")) return;
              cambiarEspacio(Number(e.target.value));
              if (vista === "espacios") setVista("inicio");
            }}>{espacios.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
          </label>}
          <button className="btn" onClick={() => setTema(tema === "claro" ? "oscuro" : "claro")}>
            ◐ Tema {tema === "claro" ? "oscuro" : "claro"}
          </button>
          {!sinSesion && <span className="suave">{usuario.nombre} · {usuario.rol}</span>}
          <button className="btn" onClick={async () => { await api.salir(); cambiarEspacio(1); setEspacios(null); setErrorEspacios(""); setUsuario(null); }}>Salir</button>
        </div>
      </header>
      <nav className="carril-app" aria-label="Secciones">
        {secciones.map(s => (
          <button key={s} type="button" aria-current={vista === s ? "page" : undefined} title={AYUDAS[s]} onClick={() => irA(s)}>
            <Icono n={ICONOS[s]} tam={22} /><span>{SECCIONES[s]}</span>
          </button>
        ))}
      </nav>
      <main className="area-trabajo">
      {errorEspacios && <p className="cuerpo aviso error" role="alert">{errorEspacios}</p>}
      {!espacios && !errorEspacios && <p className="cuerpo suave">Cargando espacios…</p>}
      {espacios && !espacio && vista !== "espacios" && <p className="cuerpo">Tu cuenta todavía no pertenece a un espacio.</p>}
      {vista === "espacios" && <Espacios key={espacioId} espacio={espacio} esAdmin={esAdmin} puedeCrear={puedeCrear}
        alCrear={nuevo => { setEspacios(lista => [...(lista ?? []), nuevo]); cambiarEspacio(nuevo.id); }}
        alArchivar={() => { setEspacios(lista => lista?.filter(x => x.id !== espacioId) ?? []); cambiarEspacio(1); setVista("inicio"); }} />}
      {espacio && vista === "inicio" && <Portal key={espacioId} esAdmin={esAdmin} areaAbierta={areaAbierta} abrirArea={setAreaAbierta}
        alAbrirModelo={abrirModelo} alIrAModelos={() => setVista("modelos")} alContexto={setContexto} />}
      {espacio && vista === "conexiones" && <Conexiones key={espacioId} puedeEditar={puedeEditar} esAdmin={usuario.rol === "Administrador"} puedeRevisar={usuario.rol === "Administrador" || usuario.rol === "Aprobador"} />}
      {espacio && vista === "modelos" && <Modelos key={espacioId} puedeEditar={puedeEditar} abrirAlEntrar={modeloInicial} vistaAlEntrar={vistaModelo} alContexto={setContexto} />}
      </main>
    </div>
  );
}
