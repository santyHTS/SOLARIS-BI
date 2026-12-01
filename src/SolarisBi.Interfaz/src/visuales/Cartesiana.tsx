import { useId } from "react";
import { marca, usePista, type Interaccion } from "./comun";
import { curva, dominioConCero, holgura, lineal, marcas } from "./escalas";
import { corto, etiqueta, formatear, recortar } from "./formato";
import type { Valor } from "./tipos";

export type SerieGrafica = {
  nombre: string;
  valores: (number | null)[];
  tipo: "barra" | "linea" | "area";
  clase: string;
  formato?: string;
  serieValor?: string | null;
  secundario?: boolean;
};

type Props = {
  ancho: number;
  alto: number;
  horizontal?: boolean;
  modo: "agrupado" | "apilado" | "porcentaje";
  categorias: (string | null)[];
  campoCategoria: string;
  campoSerie?: string;
  series: SerieGrafica[];
  etiquetas: boolean;
  interaccion: Interaccion;
  /**
   * Combinada «de evolución»: las columnas van abajo, con su propia escala y sin eje, como referencia; el eje es el de la
   * línea y se ajusta a sus valores (sin empezar en cero), para que se vea bien cómo cambia.
   */
  columnasDeFondo?: boolean;
};

/** Gráfica con dos ejes: columnas, barras, líneas, áreas y combinada. */
export function Cartesiana(p: Props) {
  const pista = usePista();
  const degradado = `degradado-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const n = p.categorias.length;
  const horizontal = !!p.horizontal;
  const apilar = p.modo !== "agrupado";
  const porcentaje = p.modo === "porcentaje";
  const principales = p.series.filter(s => !s.secundario);
  const secundarias = p.series.filter(s => s.secundario);
  const lineas = p.series.filter(s => s.tipo === "linea");
  const fondo = !!p.columnasDeFondo && !horizontal && !apilar && lineas.length > 0 && p.series.some(s => s.tipo === "barra");
  // Con una sola línea, sus valores van en píldoras y debajo lleva un degradado de su color.
  const unaLinea = lineas.length === 1 && (fondo || p.series.length === 1);

  const alto = horizontal ? Math.max(p.alto, n * 24 + 40) : p.alto;
  const m = {
    izq: horizontal ? Math.min(170, Math.round(p.ancho * 0.3)) : 56,
    der: secundarias.length ? 56 : 14,
    sup: unaLinea && p.etiquetas ? 26 : 14,
    inf: horizontal ? 26 : 40,
  };
  const w = Math.max(10, p.ancho - m.izq - m.der);
  const h = Math.max(10, alto - m.sup - m.inf);

  // Al 100 %: cada valor es su parte del total de la categoría (sobre valores absolutos).
  const apilables = principales.filter(s => s.tipo !== "linea");
  const totales = p.categorias.map((_, i) => apilables.reduce((a, s) => a + Math.abs(s.valores[i] ?? 0), 0));
  const valorEn = (s: SerieGrafica, i: number): number | null => {
    const v = s.valores[i];
    if (v === null) return null;
    return porcentaje && s.tipo !== "linea" && !s.secundario ? (totales[i] ? v / totales[i] : 0) : v;
  };

  // Tramos [desde, hasta] de cada barra o área; positivos y negativos se apilan por separado.
  const tramos = new Map<SerieGrafica, ([number, number] | null)[]>();
  const pos = p.categorias.map(() => 0), neg = p.categorias.map(() => 0);
  for (const s of apilables)
    tramos.set(s, p.categorias.map((_, i) => {
      // En un área, un hueco cuenta como cero: si no, la forma se rompe y las series apiladas encima se descuadran.
      const v = valorEn(s, i) ?? (s.tipo === "area" ? 0 : null);
      if (v === null) return null;
      if (!apilar) return [0, v];
      const base = v >= 0 ? pos : neg;
      const desde = base[i];
      base[i] += v;
      return [desde, base[i]];
    }));

  const extremos: number[] = [];
  for (const s of fondo ? principales.filter(x => x.tipo === "linea") : principales)
    p.categorias.forEach((_, i) => {
      const t = tramos.get(s)?.[i];
      if (t) extremos.push(t[0], t[1]);
      else if (s.tipo === "linea") { const v = valorEn(s, i); if (v !== null) extremos.push(v); }
    });
  const [d0, d1] = fondo ? holgura(extremos) : dominioConCero(extremos);
  const eje = marcas(d0, porcentaje && d1 > 0 ? 1 : d1, horizontal ? Math.max(2, Math.floor(w / 90)) : Math.max(2, Math.floor(h / 44)));
  const eje2 = (() => {
    const [a, b] = dominioConCero(secundarias.flatMap(s => s.valores));
    return marcas(a, b, eje.valores.length - 1);
  })();

  const y = horizontal ? lineal(eje.min, eje.max, 0, w) : lineal(eje.min, eje.max, h, 0);
  const y2 = lineal(eje2.min, eje2.max, h, 0);
  const banda = (horizontal ? h : w) / Math.max(1, n);
  const centro = (i: number) => banda * i + banda / 2;
  const barras = principales.filter(s => s.tipo === "barra");
  // De fondo, las columnas ocupan el 40 % de abajo con su propia escala.
  const maxBarra = Math.max(0, ...barras.flatMap(s => s.valores.filter((x): x is number => x !== null)));
  const yBarra = fondo ? lineal(0, maxBarra || 1, h, h * 0.6) : y;
  const grosor = Math.max(1, (banda * (fondo ? 0.5 : 0.72)) / (apilar ? 1 : Math.max(1, barras.length)));
  const formatoEje = porcentaje ? "porcentaje" : fondo ? lineas[0]?.formato : principales[0]?.formato;
  const verEtiquetas = p.etiquetas && (horizontal ? grosor >= 12 : grosor >= 26 || (!barras.length && banda >= 44));
  const verPildoras = p.etiquetas && unaLinea && banda >= 40;
  const cadaCuantas = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 56))));

  const punto = (s: SerieGrafica, i: number): Valor[] => [
    { campo: p.campoCategoria, valor: p.categorias[i] },
    ...(p.campoSerie && s.serieValor !== undefined ? [{ campo: p.campoSerie, valor: s.serieValor }] : []),
  ];
  const texto = (s: SerieGrafica, i: number) => {
    const real = formatear(s.valores[i], s.formato);
    const parte = porcentaje && s.tipo !== "linea" && !s.secundario ? ` (${formatear(valorEn(s, i), "porcentaje")})` : "";
    return [etiqueta(p.categorias[i]), `${s.nombre}: ${real}${parte}`];
  };

  /** Los trozos seguidos de una línea (un hueco sin dato la corta). */
  const trozos = (s: SerieGrafica, escala: (v: number) => number) => {
    const lista: [number, number][][] = [];
    let actual: [number, number][] | null = null;
    p.categorias.forEach((_, i) => {
      const t = tramos.get(s)?.[i];
      const v = t ? t[1] : valorEn(s, i);
      if (v === null) { actual = null; return; }
      if (!actual) { actual = []; lista.push(actual); }
      actual.push([centro(i), escala(v)]);
    });
    return lista;
  };
  const rutaLinea = (s: SerieGrafica, escala: (v: number) => number) => trozos(s, escala).map(curva).join(" ");
  /** Debajo de la línea, hasta la base (el cero, o el pie si el eje no empieza en cero). */
  const rutaDegradado = (s: SerieGrafica, escala: (v: number) => number) => {
    const base = fondo ? h : Math.min(h, Math.max(0, y(0)));
    return trozos(s, escala).filter(t => t.length > 1)
      .map(t => `${curva(t)} L${t[t.length - 1][0]},${base} L${t[0][0]},${base} Z`).join(" ");
  };
  const rutaArea = (s: SerieGrafica) => {
    const ts = tramos.get(s)!;
    const idx = p.categorias.map((_, i) => i).filter(i => ts[i]);
    if (!idx.length) return "";
    return "M" + idx.map(i => `${centro(i)},${y(ts[i]![1])}`).join(" L") + " L" + [...idx].reverse().map(i => `${centro(i)},${y(ts[i]![0])}`).join(" L") + " Z";
  };

  return (
    <div className="lienzo-svg" ref={pista.caja} style={{ maxHeight: horizontal ? 460 : undefined }}>
      <svg width={p.ancho} height={alto} role="group" aria-label="Gráfica">
        <g transform={`translate(${m.izq},${m.sup})`}>
          {eje.valores.map(v => horizontal ? (
            <g key={v} transform={`translate(${y(v)},0)`}>
              <line y2={h} className={v === 0 ? "eje" : "rejilla-g"} />
              <text y={h + 16} textAnchor="middle" className="texto-eje">{corto(v, formatoEje)}</text>
            </g>
          ) : (
            <g key={v} transform={`translate(0,${y(v)})`}>
              <line x2={w} className={v === 0 ? "eje" : "rejilla-g"} />
              <text x={-6} dy="0.32em" textAnchor="end" className="texto-eje">{corto(v, formatoEje)}</text>
            </g>
          ))}
          {secundarias.length > 0 && !horizontal && eje2.valores.map(v => (
            <text key={v} x={w + 6} y={y2(v)} dy="0.32em" className="texto-eje">{corto(v, secundarias[0].formato)}</text>
          ))}

          {p.categorias.map((c, i) => horizontal ? (
            <text key={i} x={-8} y={centro(i)} dy="0.32em" textAnchor="end" className="texto-eje">
              <title>{etiqueta(c)}</title>{recortar(etiqueta(c), Math.floor((m.izq - 10) / 7))}
            </text>
          ) : i % cadaCuantas === 0 ? (
            <text key={i} x={centro(i)} y={h + 18} textAnchor="middle" className="texto-eje">
              <title>{etiqueta(c)}</title>{recortar(etiqueta(c), Math.max(3, Math.floor((banda * cadaCuantas) / 7)))}
            </text>
          ) : null)}

          {principales.filter(s => s.tipo === "area").map(s => <path key={s.nombre} d={rutaArea(s)} className={`area ${s.clase}`} />)}
          {unaLinea && n > 1 && (fondo || lineas[0].valores.every(x => x === null || x >= 0)) && (
            <>
              <defs>
                <linearGradient id={degradado} x1="0" y1="0" x2="0" y2="1" className={`tinta ${lineas[0].clase}`}>
                  <stop offset="0%" stopColor="currentColor" stopOpacity={0.34} />
                  <stop offset="100%" stopColor="currentColor" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <path d={rutaDegradado(lineas[0], lineas[0].secundario ? y2 : y)} fill={`url(#${degradado})`} className="area-degradado" />
            </>
          )}

          {barras.map((s, k) => p.categorias.map((_, i) => {
            const t = tramos.get(s)![i];
            if (!t) return null;
            const a = yBarra(t[0]), b = yBarra(t[1]);
            const desplaza = banda * i + (banda - grosor * (apilar ? 1 : barras.length)) / 2 + (apilar ? 0 : grosor * k);
            const r = horizontal
              ? { x: Math.min(a, b), y: desplaza, width: Math.abs(b - a), height: grosor }
              : { x: desplaza, y: Math.min(a, b), width: grosor, height: Math.abs(b - a) };
            const v = valorEn(s, i)!;
            return (
              <g key={`${s.nombre}-${i}`}>
                <rect {...r} {...marca(p.interaccion, punto(s, i), texto(s, i), pista, `barra relleno ${s.clase}`)} />
                {(verEtiquetas || (fondo && p.etiquetas && banda >= 40)) && (apilar ? (horizontal ? r.width : r.height) > 16 : true) && (
                  <text className={apilar ? "valor dentro" : fondo ? "valor valor-fondo" : "valor"} textAnchor={horizontal && !apilar ? (v < 0 ? "end" : "start") : "middle"}
                    x={horizontal ? (apilar ? r.x + r.width / 2 : v < 0 ? r.x - 4 : r.x + r.width + 4) : r.x + r.width / 2}
                    y={horizontal ? r.y + r.height / 2 : apilar ? r.y + r.height / 2 : v < 0 ? r.y + r.height + 12 : r.y - 4}
                    dy={horizontal || apilar ? "0.32em" : undefined}>
                    {fondo ? formatear(v, s.formato) : corto(v, porcentaje ? "porcentaje" : s.formato)}
                  </text>
                )}
              </g>
            );
          }))}

          {p.series.filter(s => s.tipo !== "barra").map(s => {
            const escala = s.secundario ? y2 : y;
            return (
              <g key={s.nombre}>
                <path d={rutaLinea(s, escala)} className={`linea ${s.clase}`} />
                {p.categorias.map((_, i) => {
                  const t = tramos.get(s)?.[i];
                  const v = t ? t[1] : valorEn(s, i);
                  if (v === null || s.valores[i] === null) return null; // sin dato no hay punto que pulsar
                  return (
                    <g key={i}>
                      <circle cx={centro(i)} cy={escala(v)} r={n > 60 ? 2.5 : 4} {...marca(p.interaccion, punto(s, i), texto(s, i), pista, `punto relleno ${s.clase}`)} />
                      {verPildoras ? (() => {
                        const t = formatear(valorEn(s, i)!, s.formato);
                        const ancho = t.length * 6 + 12;
                        return (
                          <g className={`pildora tinta ${s.clase}`} transform={`translate(${centro(i)},${escala(v) - 15})`}>
                            <rect x={-ancho / 2} y={-8} width={ancho} height={16} rx={8} />
                            <text dy="0.32em" textAnchor="middle">{t}</text>
                          </g>
                        );
                      })() : verEtiquetas && !barras.length && p.series.length <= 2 && (
                        <text x={centro(i)} y={escala(v) - 9} textAnchor="middle" className="valor">{corto(valorEn(s, i)!, s.formato)}</text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
      {pista.nodo}
    </div>
  );
}
