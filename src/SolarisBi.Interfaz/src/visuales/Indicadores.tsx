import type { ResultadoConsulta } from "../api";
import { marcas } from "./escalas";
import { corto, formatear } from "./formato";
import type { Visual } from "./tipos";

type Props = { v: Visual; res: ResultadoConsulta; formatoDe: (m: string) => string | undefined };

const celda = (r: ResultadoConsulta, nombre: string): unknown => {
  const i = r.columnas.findIndex(c => c.nombre === nombre);
  return i < 0 ? null : r.filas[0]?.[i] ?? null;
};
const numero = (r: ResultadoConsulta, nombre: string) => { const v = celda(r, nombre); return typeof v === "number" ? v : null; };

/** Comparación con el objetivo: la cifra queda en el color del texto; el color funcional va solo en el icono ▲▼. */
function Comparacion({ v, res, formatoDe, valor }: Props & { valor: number | null }) {
  const nombre = v.opciones.objetivo;
  if (!nombre) return null;
  const objetivo = numero(res, nombre);
  if (valor === null || objetivo === null) return <div className="comparacion suave">{nombre}: {formatear(objetivo, formatoDe(nombre)) || "sin dato"}</div>;
  const dif = valor - objetivo;
  const bueno = v.opciones.sentido === "mayor" ? dif >= 0 : dif <= 0;
  const formato = formatoDe(v.valores[0]);
  const texto = formato === "porcentaje"
    ? `${(dif * 100).toLocaleString("es-ES", { maximumFractionDigits: 2 })} puntos`
    : objetivo !== 0 ? formatear(dif / Math.abs(objetivo), "porcentaje") : formatear(dif, formato);
  return (
    <div className="comparacion">
      <span className={bueno ? "icono-bueno" : "icono-malo"} aria-label={bueno ? "Favorable" : "Desfavorable"}>{dif >= 0 ? "▲" : "▼"}</span>{" "}
      {dif > 0 ? "+" : ""}{texto} <span className="suave">frente a {nombre} ({formatear(objetivo, formatoDe(nombre))})</span>
    </div>
  );
}

/** «5.188 de 30.062 llamadas»: la parte, el total y la unidad. */
export function textoParte(parte: number | null, total: number | null, unidad: string, formatoParte?: string, formatoTotal?: string) {
  const cifra = (x: number | null, f?: string) => (x === null ? "n/d" : formatear(x, f ?? "entero"));
  return `${cifra(parte, formatoParte)} de ${cifra(total, formatoTotal)}${unidad.trim() ? ` ${unidad.trim()}` : ""}`;
}

/** Pie con el tamaño de la muestra y el periodo de los datos. */
function Pie({ v, res, formatoDe }: Props) {
  const { medidaMuestra: muestra, medidaParte: parte, unidad } = v.opciones;
  // La parte solo la usa la tarjeta: «X de Y».
  const conParte = v.tipo === "tarjeta" && !!parte && !!muestra;
  const desde = celda(res, "__desde"), hasta = celda(res, "__hasta");
  const fecha = (x: unknown) => { const [a, m, d] = String(x).slice(0, 10).split("-"); return d ? `${d}/${m}/${a}` : String(x); };
  if (!muestra && !desde) return null;
  return (
    <div className="indicador-pie">
      {conParte ? <div>{textoParte(numero(res, parte), numero(res, muestra), unidad, formatoDe(parte), formatoDe(muestra))}</div>
        : muestra && <div><b>{formatear(numero(res, muestra), formatoDe(muestra) ?? "entero")}</b> {unidad.trim() || muestra}</div>}
      {desde != null && hasta != null && <div className="suave"><time>{fecha(desde)}</time> – <time>{fecha(hasta)}</time></div>}
    </div>
  );
}

/** La cifra de la tarjeta, con el «%» más pequeño. */
function Cifra({ texto }: { texto: string }) {
  const porcentaje = texto.endsWith("%");
  return <div className="cifra">{porcentaje ? texto.slice(0, -1).trimEnd() : texto}{porcentaje && <small> %</small>}</div>;
}

export function Tarjeta(p: Props) {
  const valor = numero(p.res, p.v.valores[0]);
  return (
    <div className="indicador">
      <Cifra texto={valor === null ? "n/d" : formatear(valor, p.formatoDe(p.v.valores[0]))} />
      <div className="suave indicador-nombre">{p.v.valores[0]}</div>
      <Comparacion {...p} valor={valor} />
      <Pie {...p} />
    </div>
  );
}

export function Medidor(p: Props & { ancho: number }) {
  const { v, res, formatoDe } = p;
  const nombre = v.valores[0];
  const formato = formatoDe(nombre);
  const valor = numero(res, nombre);
  const objetivo = v.opciones.objetivo ? numero(res, v.opciones.objetivo) : null;
  const declarado = v.opciones.maximo ? numero(res, v.opciones.maximo) : null;
  // Máximo automático redondeado hacia arriba (1.250, no 1.212,5).
  const maximo = declarado ?? (formato === "porcentaje" ? Math.max(1, valor ?? 0, objetivo ?? 0) : marcas(0, Math.max((objetivo ?? 0) * 1.25, (valor ?? 0) * 1.25, 1), 4).max);
  const ancho = Math.min(240, Math.max(150, p.ancho));
  const grosor = Math.round(ancho / 13);
  const r = ancho / 2 - grosor / 2 - 2, cx = ancho / 2, cy = r + grosor / 2 + 2;
  const punto = (t: number, radio: number) => [cx - radio * Math.cos(Math.PI * t), cy - radio * Math.sin(Math.PI * t)];
  const arco = (t: number) => { const [x, y] = punto(t, r); const [x0, y0] = punto(0, r); return `M${x0},${y0} A${r},${r} 0 0 1 ${x},${y}`; };
  const parte = (x: number) => Math.max(0, Math.min(1, maximo > 0 ? x / maximo : 0));
  // La aguja va del centro hasta casi el borde interior del arco.
  const [ax, ay] = punto(valor === null ? 0 : parte(valor), r - grosor / 2 - 4);
  return (
    <div className="indicador indicador-medidor">
      <svg width={ancho} height={cy + 20} role="img" aria-label={`${nombre}: ${formatear(valor, formato)} de ${formatear(maximo, formato)}`}>
        <path d={arco(1)} className="medidor-fondo" style={{ strokeWidth: grosor }} />
        {valor !== null && parte(valor) > 0 && <path d={arco(parte(valor))} className="medidor-valor" style={{ strokeWidth: grosor }} />}
        {objetivo !== null && (() => {
          const [x1, y1] = punto(parte(objetivo), r - grosor / 2 - 3), [x2, y2] = punto(parte(objetivo), r + grosor / 2 + 3);
          return <line x1={x1} y1={y1} x2={x2} y2={y2} className="medidor-objetivo"><title>{`${v.opciones.objetivo}: ${formatear(objetivo, formato)}`}</title></line>;
        })()}
        {valor !== null && <><line x1={cx} y1={cy} x2={ax} y2={ay} className="medidor-aguja" /><circle cx={cx} cy={cy} r={4} className="medidor-eje" /></>}
        <text x={cx - r} y={cy + 16} textAnchor="middle" className="texto-eje">{corto(0, formato)}</text>
        <text x={cx + r} y={cy + 16} textAnchor="middle" className="texto-eje">{corto(maximo, formato)}</text>
      </svg>
      <div className="medidor-rotulo">{nombre}</div>
      <Cifra texto={valor === null ? "—" : formatear(valor, formato)} />
      <Comparacion {...p} valor={valor} />
      <Pie {...p} />
    </div>
  );
}

type NivelAnillo = "bueno" | "medio" | "malo" | "neutro";

/** Verde, ámbar o rojo según los umbrales (en la unidad que se ve: 90 = 90 %). Si menor es mejor, al revés. */
export function nivelAnillo(x: number | null, bueno: number, malo: number, sentido: "mayor" | "menor"): NivelAnillo {
  if (x === null) return "neutro";
  if (sentido === "menor") return x <= bueno ? "bueno" : x >= malo ? "malo" : "medio";
  return x >= bueno ? "bueno" : x < malo ? "malo" : "medio";
}

/**
 * Varios indicadores, cada uno en su anillo con el color del semáforo. Un porcentaje llena el anillo en proporción;
 * otra medida lo llena entero. Al pasar por el nombre se ve cómo se calcula (la descripción de la medida).
 */
export function Anillos({ v, res, formatoDe, descripcionDe }: Props & { descripcionDe: (m: string) => string | undefined }) {
  const o = v.opciones;
  const vuelta = 2 * Math.PI * 40;
  return (
    <div className="anillos">
      {v.valores.filter(Boolean).map(m => {
        const valor = numero(res, m);
        const formato = formatoDe(m);
        const pct = formato === "porcentaje";
        const nivel = nivelAnillo(valor === null ? null : pct ? valor * 100 : valor, o.umbralBueno, o.umbralMalo, o.sentidos[m] ?? o.sentido);
        const lleno = valor === null ? 0 : pct ? Math.max(0, Math.min(1, valor)) : 1;
        const texto = valor === null ? "n/d" : formatear(valor, formato);
        const cifra = texto.endsWith("%") ? texto.slice(0, -1).trimEnd() : texto;
        const descripcion = descripcionDe(m)?.trim();
        return (
          <figure key={m} className={`anillo anillo-${nivel}`}>
            <figcaption title={descripcion ? `Cómo se calcula: ${descripcion}` : undefined} className={descripcion ? "con-ayuda" : ""}>{m}</figcaption>
            <svg viewBox="0 0 100 100" role="img" aria-label={`${m}: ${texto}`}>
              <circle cx="50" cy="50" r="40" className="anillo-pista" />
              {lleno > 0 && <circle cx="50" cy="50" r="40" className="anillo-valor" strokeDasharray={`${lleno * vuelta} ${vuelta}`} transform="rotate(-90 50 50)" />}
              <text x="50" y="50" dy="0.35em" textAnchor="middle" className="anillo-cifra" textLength={cifra.length > 6 ? 58 : undefined} lengthAdjust="spacingAndGlyphs">
                {cifra}{texto.endsWith("%") && <tspan className="anillo-unidad">%</tspan>}
              </text>
            </svg>
            {o.notas[m]?.trim() && <div className="anillo-nota">{o.notas[m].trim()}</div>}
          </figure>
        );
      })}
    </div>
  );
}
