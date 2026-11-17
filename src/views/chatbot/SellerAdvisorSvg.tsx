import React from 'react';

export const SellerAdvisorSvg: React.FC<{ className?: string }> = ({
  className = 'w-44 h-44 sm:w-48 sm:h-48',
}) => {
  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Fondo sutil en tonos menta / verde claro */}
      <ellipse cx="110" cy="196" rx="54" ry="8" fill="#D1FAE5" fillOpacity="0.65" />
      <circle cx="110" cy="120" r="64" fill="#ECFDF5" fillOpacity="0.7" />

      {/* Burbuja de chat superior izquierda */}
      <g>
        <rect
          x="58"
          y="16"
          width="54"
          height="32"
          rx="11"
          fill="#D1FAE5"
          stroke="#A7F3D0"
          strokeWidth="1.2"
        />
        <path d="M74 47L70 55L82 47H74Z" fill="#D1FAE5" />
        <circle cx="74" cy="32" r="2.7" fill="#164E43" />
        <circle cx="85" cy="32" r="2.7" fill="#10B981" />
        <circle cx="96" cy="32" r="2.7" fill="#164E43" />
      </g>

      {/* Burbuja de chat derecha con check */}
      <g>
        <rect
          x="126"
          y="42"
          width="52"
          height="30"
          rx="10"
          fill="#ECFDF5"
          stroke="#6EE7B7"
          strokeWidth="1.2"
        />
        <path d="M140 71L136 78L147 71H140Z" fill="#ECFDF5" />
        <circle cx="141" cy="57" r="2.5" fill="#10B981" />
        <circle cx="152" cy="57" r="2.5" fill="#164E43" />
        <circle cx="163" cy="57" r="2.5" fill="#10B981" />
      </g>

      {/* Destellos verdes minimalistas */}
      <path
        d="M44 38L46.2 43.2L51.4 45.4L46.2 47.6L44 52.8L41.8 47.6L36.6 45.4L41.8 43.2L44 38Z"
        fill="#10B981"
      />
      <path
        d="M178 88L179.7 92L183.7 93.7L179.7 95.4L178 99.4L176.3 95.4L172.3 93.7L176.3 92L178 88Z"
        fill="#059669"
      />
      <circle cx="52" cy="112" r="3" fill="#6EE7B7" />

      {/* Persona asesora de ventas moderna en tonos verde LIDINI */}
      {/* Piernas y zapatos */}
      <path
        d="M96 154L92 188C91.7 190.5 93.6 192.5 96 192.5H101C103 192.5 104.6 191 104.8 189L108 156H96Z"
        fill="#0F3B32"
      />
      <path
        d="M112 156L115.2 189C115.4 191 117 192.5 119 192.5H124C126.4 192.5 128.3 190.5 128 188L124 154H112Z"
        fill="#164E43"
      />
      <rect x="89" y="189" width="16" height="6.5" rx="3.2" fill="#064E3B" />
      <rect x="115" y="189" width="16" height="6.5" rx="3.2" fill="#064E3B" />

      {/* Brazo izquierdo sosteniendo tarjeta/catálogo */}
      <path
        d="M84 114C74 118 68 127 72 136C75 142 84 140 90 135"
        stroke="#164E43"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <circle cx="75" cy="134" r="5.5" fill="#F3C6A5" />

      {/* Tarjeta / Tablet de tienda en mano izquierda */}
      <rect
        x="56"
        y="116"
        width="26"
        height="34"
        rx="5"
        transform="rotate(-12 56 116)"
        fill="#FFFFFF"
        stroke="#10B981"
        strokeWidth="2"
      />
      <path
        d="M64 126L74 124M65.5 132L75.5 130"
        stroke="#10B981"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="72" cy="138" r="3" fill="#164E43" />

      {/* Torso / Blazer verde esmeralda */}
      <path
        d="M84 114C84 103.5 92.5 96 103 96H117C127.5 96 136 103.5 136 114L133 156C132.7 159.5 129.8 162 126.3 162H93.7C90.2 162 87.3 159.5 87 156L84 114Z"
        fill="#164E43"
      />
      {/* Camisa interna blanca y detalle de solapa verde claro */}
      <path d="M103 96L110 116L117 96H103Z" fill="#FFFFFF" />
      <path d="M97 96L105 117L98 119L91 101L97 96Z" fill="#10B981" />
      <path d="M123 96L115 117L122 119L129 101L123 96Z" fill="#10B981" />

      {/* Insignia de tienda en el pecho */}
      <rect x="116" y="119" width="11" height="8" rx="2.5" fill="#A7F3D0" />
      <path d="M119 123H124" stroke="#164E43" strokeWidth="1.6" strokeLinecap="round" />

      {/* Brazo derecho saludando / señalando burbuja */}
      <path
        d="M134 110C146 105 154 95 157 83"
        stroke="#164E43"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <circle cx="158" cy="80" r="5.5" fill="#F3C6A5" />

      {/* Cuello */}
      <rect x="105" y="88" width="10" height="10" rx="4" fill="#E8B490" />

      {/* Cabeza */}
      <circle cx="110" cy="74" r="18" fill="#F3C6A5" />

      {/* Cabello moderno */}
      <path
        d="M92 71C92 59.5 100.5 52 111 52C122 52 129 60 129 70C125 65 119 63 111 63C103 63 97 66 92 71Z"
        fill="#0F2E26"
      />
      <path
        d="M92 70C91.5 74 92.5 77.5 94 79.5V72L92 70Z"
        fill="#0F2E26"
      />

      {/* Diadema / Headset de asesor en verde */}
      <path
        d="M91 74C91 61.5 99.5 52.5 110.5 52.5C121.5 52.5 129.5 61.5 129.5 74"
        stroke="#10B981"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <rect x="88" y="70" width="6" height="11" rx="3" fill="#164E43" />
      <rect x="126.5" y="70" width="6" height="11" rx="3" fill="#164E43" />
      <path
        d="M129 79C128 84 123 86 116 86"
        stroke="#164E43"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="115" cy="86" r="2" fill="#10B981" />

      {/* Ojos y sonrisa amigable */}
      <circle cx="104" cy="74" r="1.7" fill="#0F2E26" />
      <circle cx="116" cy="74" r="1.7" fill="#0F2E26" />
      <path
        d="M105.5 80.5C108 83 112 83 114.5 80.5"
        stroke="#8C5332"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="99.5" cy="78" r="2.2" fill="#F29B82" fillOpacity="0.45" />
      <circle cx="120.5" cy="78" r="2.2" fill="#F29B82" fillOpacity="0.45" />
    </svg>
  );
};
