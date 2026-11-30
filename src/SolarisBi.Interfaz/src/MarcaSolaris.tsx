/** Logotipo de SOLARIS (trazado de wwwroot/images/solaris/solaris-logo.svg). Los colores salen de las clases del tema. */
export function MarcaSolaris() {
  return (
    <span className="cabecera-marca">
      <svg className="logo-solaris" viewBox="-2 -6 530 74" role="img" aria-label="SOLARIS BI">
        <defs>
          <radialGradient id="sol-nucleo" cx="38%" cy="34%" r="70%">
            <stop offset="0" className="sol-1" /><stop offset=".45" className="sol-2" /><stop offset="1" className="sol-3" />
          </radialGradient>
        </defs>
        <g className="trazo">
          <path d="M70 6.5H18.25A11.75 11.75 0 0 0 6.5 18.25A11.75 11.75 0 0 0 18.25 30H51.75A11.75 11.75 0 0 1 63.5 41.75A11.75 11.75 0 0 1 51.75 53.5H0" />
          <circle cx="122" cy="30" r="26.5" />
          <path d="M182.5 0V53.5H228" />
          <path d="M340.5 0V60M340.5 6.5H374A13.5 13.5 0 0 1 374 33.5H340.5" />
          <path d="M427.5 0V60" />
          <path d="M524 6.5H472.25A11.75 11.75 0 0 0 460.5 18.25A11.75 11.75 0 0 0 472.25 30H505.75A11.75 11.75 0 0 1 517.5 41.75A11.75 11.75 0 0 1 505.75 53.5H454" />
        </g>
        <g className="macizo">
          <polygon points="246,60 272,0 288,0 314,60 299,60 280,16.15 261,60" />
          <polygon points="363,27 379,27 401,60 385,60" />
        </g>
        <circle cx="122" cy="30" r="12.5" fill="url(#sol-nucleo)" />
        <ellipse className="orbita" cx="122" cy="30" rx="50" ry="15" transform="rotate(-38 122 30)" />
        <circle className="chispa" cx="155.9" cy="-3" r="3.4" />
      </svg>
      <span className="logo-bi" aria-hidden="true">BI</span>
    </span>
  );
}
