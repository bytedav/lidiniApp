import React from 'react';

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
  size?: number | string;
  title?: string;
}

const SvgIcon: React.FC<
  IconProps & {
    children: React.ReactNode;
    viewBox?: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: number | string;
  }
> = ({
  className = 'w-5 h-5',
  size,
  title,
  children,
  viewBox = '0 0 24 24',
  fill = 'none',
  stroke = 'currentColor',
  strokeWidth = 1.85,
  ...rest
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox={viewBox}
    width={size}
    height={size}
    fill={fill}
    stroke={stroke}
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden={title ? undefined : true}
    {...rest}
  >
    {title && <title>{title}</title>}
    {children}
  </svg>
);

/* ============================================================================
   EXACT SIDEBAR MENU ICONS (matching reference screenshots)
   ============================================================================ */

export const MenuInicioIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M4 10.6a2 2 0 0 1 .76-1.57l6-4.7a2 2 0 0 1 2.48 0l6 4.7A2 2 0 0 1 20 10.6V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18v-7.4Z" />
    <path d="M9.75 15.25a3.2 3.2 0 0 0 4.5 0" />
  </SvgIcon>
);

export const MenuConversacionesIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M14.5 4.3A8.5 8.5 0 0 0 4.6 15.9L3.5 20l4.3-1.1A8.5 8.5 0 0 0 20.4 10.6" />
    <circle cx="18.2" cy="5.8" r="2.1" />
    <circle cx="9" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="0.85" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const MenuRecordatoriosIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M13 4.2a5.5 5.5 0 0 0-7 5.3v3.8L4.5 16h13L16 13.3v-1.8" />
    <path d="M9.5 19a2 2 0 0 0 4 0" />
    <path d="M18.5 3.5v4M16.5 5.5h4" />
  </SvgIcon>
);

export const MenuPedidosIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M4 7.5A2 2 0 0 1 6 5.5h12a2 2 0 0 1 2 2v1.8a2.2 2.2 0 0 0 0 4.4v2.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.8a2.2 2.2 0 0 0 0-4.4V7.5Z" />
    <path d="M9.5 10h6M9.5 14h4" />
  </SvgIcon>
);

export const MenuCajaIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M7 4H5a2 2 0 0 0-2 2v2M17 4h2a2 2 0 0 1 2 2v2M7 20H5a2 2 0 0 1-2-2v-2M17 20h2a2 2 0 0 0 2-2v-2" />
    <path d="M8 8v8M12 8v8M16 8v8" />
  </SvgIcon>
);

export const MenuProductosIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M4.5 11.5h15l-1.3 6.8a2 2 0 0 1-1.96 1.62H7.76a2 2 0 0 1-1.96-1.62L4.5 11.5Z" />
    <path d="M6.5 11.5V9.2a1.2 1.2 0 0 1 1.2-1.2h8.6a1.2 1.2 0 0 1 1.2 1.2v2.3" />
    <path d="M9 8V6a1.2 1.2 0 0 1 1.2-1.2h3.6A1.2 1.2 0 0 1 15 6v2" />
  </SvgIcon>
);

export const MenuVendedorIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M14 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-6" />
    <circle cx="11.5" cy="10.2" r="2.3" />
    <path d="M7.5 17a4.3 4.3 0 0 1 8 0" />
    <path d="M18.5 3.5l.6 1.9 1.9.6-1.9.6-.6 1.9-.6-1.9-1.9-.6 1.9-.6.6-1.9Z" />
  </SvgIcon>
);

export const MenuPreguntasIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M6 19.5A2.5 2.5 0 0 1 8.5 17H19" />
    <path d="M8.5 17A2.5 2.5 0 0 0 6 19.5v-11A2.5 2.5 0 0 1 8.5 6H19v13H8.5Z" />
    <path d="M12.5 6a2.5 2.5 0 0 1 2.5-2.5" />
  </SvgIcon>
);

export const MenuMiWebIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3.6 9.5c2.2 1.2 4.6 1.5 6.9.5 1.8-.8 2.8-2.6 2.5-4.7" />
    <path d="M14.5 20.5c-.5-2.3.5-4.6 2.5-5.8 1.3-.8 2.8-.9 3.9-.3" />
    <path d="M8.5 20c.3-2-.5-4.2-2.5-5.3-1-.6-2-.7-2.8-.4" />
  </SvgIcon>
);

export const MenuCampanasIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M3 11v2a2 2 0 0 0 2 2h2l7 4V5L7 9H5a2 2 0 0 0-2 2Z" />
    <path d="M14 9.5a3 3 0 0 1 0 5M7 15l1.5 4.5" />
  </SvgIcon>
);

export const MenuPromocionesIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
    <path d="M7 7h.01" strokeWidth={2.4} />
    <path d="M11 13h4M13 11v4" />
  </SvgIcon>
);

export const MenuContactosIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <circle cx="12" cy="8.5" r="2.7" />
    <path d="M7 19a5 5 0 0 1 10 0" />
    <circle cx="5.8" cy="10.2" r="2" />
    <path d="M2.5 18.5a3.7 3.7 0 0 1 3.8-3.3" />
    <circle cx="18.2" cy="10.2" r="2" />
    <path d="M21.5 18.5a3.7 3.7 0 0 0-3.8-3.3" />
  </SvgIcon>
);

export const MenuMetricasIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M4 4.5v13a2 2 0 0 0 2 2h14" />
    <path d="M7.5 14.5l3.5-3.5 3 2.5 5-5" />
  </SvgIcon>
);

export const MenuCanalesIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M9 3v4M15 3v4" />
    <path d="M6.5 7h11v4a5.5 5.5 0 0 1-11 0V7Z" />
    <path d="M12 16.5V21" />
    <path d="M10.5 11.5h3" />
  </SvgIcon>
);

export const MenuIntegracionesIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M19.4 12.9a2.1 2.1 0 0 1-2.1 2.1H16v3.5a1.5 1.5 0 0 1-1.5 1.5H11v-1.2a2 2 0 1 0-4 0V20H4.5A1.5 1.5 0 0 1 3 18.5V15h1.2a2 2 0 1 0 0-4H3V7.5A1.5 1.5 0 0 1 4.5 6H8V4.8a2 2 0 1 1 4 0V6h3.5A1.5 1.5 0 0 1 17 7.5V11h.3a2.1 2.1 0 0 1 2.1 1.9Z" />
  </SvgIcon>
);

export const MenuMetaAdsIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8Z" />
  </SvgIcon>
);

export const MenuAsesoriasIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <circle cx="7" cy="9" r="2.2" />
    <path d="M3.5 18.5a3.5 3.5 0 0 1 7 0" />
    <rect x="11" y="5" width="10" height="7.5" rx="1.5" />
    <path d="M14.5 8.5h3M14.5 10.5h2" />
    <path d="M16 12.5V16" />
  </SvgIcon>
);

export const MenuOpinionIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" />
    <path d="M12 7.5v5M9.5 10h5" />
  </SvgIcon>
);

export const MenuChatWebIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M21 12a9 9 0 0 1-9 9H4l1.9-3.9A9 9 0 1 1 21 12Z" />
    <circle cx="9" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="0.85" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const MenuMessengerIcon: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={1.8}>
    <path d="M12 3c-4.97 0-9 3.74-9 8.35 0 2.63 1.31 4.98 3.36 6.51V21l3.08-1.69c.82.23 1.68.35 2.56.35 4.97 0 9-3.74 9-8.35S16.97 3 12 3Z" />
    <path d="M8.5 13l2.6-2.8 1.9 2 2.5-2.8-2.6 2.8-1.9-2-2.5 2.8Z" fill="currentColor" />
  </SvgIcon>
);

/* ============================================================================
   STANDARD INLINE SVG ICONS (replacing react-icons/io5 & ionicons)
   ============================================================================ */

export const IoAddCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8 12h8" />
  </SvgIcon>
);

export const IoAddOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 5v14M5 12h14" />
  </SvgIcon>
);

export const IoAlertCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4.5M12 16h.01" />
  </SvgIcon>
);

export const IoArchiveOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" />
  </SvgIcon>
);

export const IoArrowBackOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </SvgIcon>
);

export const IoArrowDownCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8M8.5 12.5L12 16l3.5-3.5" />
  </SvgIcon>
);

export const IoArrowForwardOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </SvgIcon>
);

export const IoArrowUpCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16V8M8.5 11.5L12 8l3.5 3.5" />
  </SvgIcon>
);

export const IoAttachOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  </SvgIcon>
);

export const IoBagHandleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6 7h12l1 13H5L6 7Z" />
    <path d="M9 7V6a3 3 0 0 1 6 0v1" />
  </SvgIcon>
);

export const IoBanOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M5.64 5.64l12.72 12.72" />
  </SvgIcon>
);

export const IoBarChartOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 20h16M6 20v-7h3v7M11 20V8h3v12M16 20V4h3v16" />
  </SvgIcon>
);

export const IoBusinessOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M14 9h4a2 2 0 0 1 2 2v10M2 21h20M8 7h2M8 11h2M8 15h2" />
  </SvgIcon>
);

export const IoCalendarOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M3 10h18" />
  </SvgIcon>
);

export const IoCallOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z" />
  </SvgIcon>
);

export const IoCarOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7v-6Z" />
    <circle cx="7" cy="17.5" r="1.75" />
    <circle cx="17.5" cy="17.5" r="1.75" />
  </SvgIcon>
);

export const IoCardOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="2" y="5" width="20" height="14" rx="2.2" />
    <path d="M2 10h20M6 15h4" />
  </SvgIcon>
);

export const IoCashOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01M18 12h.01" />
  </SvgIcon>
);

export const IoChatboxOutline: React.FC<IconProps> = MenuOpinionIcon;

export const IoChatbubbleEllipsesOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 12a9 9 0 0 1-9 9H4l1.9-3.9A9 9 0 1 1 21 12Z" />
    <circle cx="9" cy="12" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="0.9" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoChatbubbleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 12a9 9 0 0 1-9 9H4l1.9-3.9A9 9 0 1 1 21 12Z" />
  </SvgIcon>
);

export const IoCheckmarkCircle: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm4.71 8.29-5.5 5.5a1 1 0 0 1-1.42 0l-2.5-2.5a1 1 0 1 1 1.42-1.42L10.5 13.67l4.79-4.79a1 1 0 0 1 1.42 1.41Z" />
  </SvgIcon>
);

export const IoCheckmarkCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 12.2l2.3 2.3 4.7-5" />
  </SvgIcon>
);

export const IoCheckmarkDoneOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M2 12.5l4 4L14 8.5M10 16.5l1.5 1.5L21 8.5" />
  </SvgIcon>
);

export const IoCheckmarkOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </SvgIcon>
);

export const IoCheckmarkSharp: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} strokeWidth={2.2}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </SvgIcon>
);

export const IoChevronBackOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M15 6l-6 6 6 6" />
  </SvgIcon>
);

export const IoChevronDownOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6 9l6 6 6-6" />
  </SvgIcon>
);

export const IoChevronForwardOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M9 6l6 6-6 6" />
  </SvgIcon>
);

export const IoChevronUpOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6 15l6-6 6 6" />
  </SvgIcon>
);

export const IoCloseCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9 9l6 6M15 9l-6 6" />
  </SvgIcon>
);

export const IoCloseOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </SvgIcon>
);

export const IoCloudOfflineOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6.5 18H18a4 4 0 0 0 .8-7.92A5.5 5.5 0 0 0 9.1 6.5M3 3l18 18M4.5 10.2A4 4 0 0 0 6.5 18" />
  </SvgIcon>
);

export const IoCloudUploadOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M16.5 18H19a4 4 0 0 0 .4-7.98A5.5 5.5 0 0 0 8.2 8.2 4 4 0 0 0 6 16h1.5" />
    <path d="M12 12v8M9 15l3-3 3 3" />
  </SvgIcon>
);

export const IoCodeWorkingOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M10 12h.01M14 12h.01" />
  </SvgIcon>
);

export const IoColorPaletteOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 3a9 9 0 1 0 0 18 1.5 1.5 0 0 0 1.5-1.5c0-.4-.15-.76-.4-1.04a1.5 1.5 0 0 1 1.1-2.46H16a5 5 0 0 0 5-5c0-4.42-4.03-8-9-8Z" />
    <circle cx="8.5" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="12" cy="8.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="10.5" r="0.8" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoCopyOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </SvgIcon>
);

export const IoCreateOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6" />
    <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z" />
  </SvgIcon>
);

export const IoCubeOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
  </SvgIcon>
);

export const IoDocumentOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" />
    <path d="M14 2v6h6" />
  </SvgIcon>
);

export const IoDocumentTextOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" />
    <path d="M14 2v6h6M8 13h8M8 17h5" />
  </SvgIcon>
);

export const IoDownloadOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
  </SvgIcon>
);

export const IoEllipsisHorizontal: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <circle cx="5.5" cy="12" r="1.65" />
    <circle cx="12" cy="12" r="1.65" />
    <circle cx="18.5" cy="12" r="1.65" />
  </SvgIcon>
);

export const IoExtensionPuzzleOutline: React.FC<IconProps> = MenuIntegracionesIcon;

export const IoEyeOffOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" />
    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
  </SvgIcon>
);

export const IoEyeOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12Z" />
    <circle cx="12" cy="12" r="3" />
  </SvgIcon>
);

export const IoFlashOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8Z" />
  </SvgIcon>
);

export const IoFlaskOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M9 3h6M10 3v5.5L4.8 18.3A1.7 1.7 0 0 0 6.3 20.5h11.4a1.7 1.7 0 0 0 1.5-2.2L14 8.5V3" />
    <path d="M7.5 14.5h9" />
  </SvgIcon>
);

export const IoGiftOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    <path d="M12 8H8.5a2 2 0 1 1 0-4C11 4 12 8 12 8Zm0 0h3.5a2 2 0 1 0 0-4C13 4 12 8 12 8Z" />
  </SvgIcon>
);

export const IoGitNetworkOutline: React.FC<IconProps> = MenuCanalesIcon;

export const IoGlobeOutline: React.FC<IconProps> = MenuMiWebIcon;

export const IoGridOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </SvgIcon>
);

export const IoHappyOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 14.5a4 4 0 0 0 7 0" />
    <circle cx="9" cy="9.5" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="15" cy="9.5" r="0.9" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoHeadsetOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 13v-1a8 8 0 0 1 16 0v1" />
    <rect x="3" y="13" width="3.5" height="5.5" rx="1.5" />
    <rect x="17.5" y="13" width="3.5" height="5.5" rx="1.5" />
    <path d="M20 18.5v.5a2 2 0 0 1-2 2h-4" />
  </SvgIcon>
);

export const IoHelpBuoyOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.5" />
    <path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" />
  </SvgIcon>
);

export const IoHelpCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.2a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.5M12 16.5h.01" />
  </SvgIcon>
);

export const IoHomeOutline: React.FC<IconProps> = MenuInicioIcon;

export const IoImageOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="M21 15.5l-4.5-4.5-6.5 6.5-2.5-2.5-4.5 4.5" />
  </SvgIcon>
);

export const IoImagesOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="6" y="4" width="15" height="12" rx="2" />
    <path d="M3 8v10a2 2 0 0 0 2 2h12" />
    <circle cx="10.5" cy="8.5" r="1.2" />
    <path d="M21 12.5l-3.5-3.5-5 5-2-2L7 15.5" />
  </SvgIcon>
);

export const IoKeyOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="7.5" cy="15.5" r="3.5" />
    <path d="M10 13l9-9M16 7l2 2M18.5 4.5l2 2" />
  </SvgIcon>
);

export const IoLayersOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 3L3 8l9 5 9-5-9-5Z" />
    <path d="M3 12l9 5 9-5M3 16l9 5 9-5" />
  </SvgIcon>
);

export const IoLinkOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M10 13a5 5 0 0 0 7.54.54l2.5-2.5a5 5 0 0 0-7.07-7.07l-1.42 1.41" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-2.5 2.5a5 5 0 0 0 7.07 7.07l1.41-1.41" />
  </SvgIcon>
);

export const IoLocationOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.2" />
  </SvgIcon>
);

export const IoLockClosedOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="4" y="10" width="16" height="11" rx="2" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </SvgIcon>
);

export const IoLogInOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
  </SvgIcon>
);

export const IoLogOutOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 17l5-5-5-5M20 12H9" />
  </SvgIcon>
);

export const IoLogoFacebook: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.33-.04-1.56-.14-2.86-.14C11.93 2 10 3.66 10 6.7v2.8H7v4h3V22h4v-8.5Z" />
  </SvgIcon>
);

export const IoLogoInstagram: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoLogoTiktok: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M16.5 3h-2.6v11.1a2.9 2.9 0 1 1-2-2.75V8.65a5.6 5.6 0 1 0 4.6 5.5V8.3a7.1 7.1 0 0 0 4.1 1.3V7a4.3 4.3 0 0 1-4.1-4Z" />
  </SvgIcon>
);

export const IoLogoTwitter: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M21 6.6a7.6 7.6 0 0 1-2.16.6 3.77 3.77 0 0 0 1.65-2.08 7.5 7.5 0 0 1-2.38.91A3.75 3.75 0 0 0 11.7 9.45a10.65 10.65 0 0 1-7.73-3.92 3.75 3.75 0 0 0 1.16 5 3.73 3.73 0 0 1-1.7-.47v.05a3.75 3.75 0 0 0 3 3.68 3.77 3.77 0 0 1-1.69.06 3.75 3.75 0 0 0 3.5 2.6A7.53 7.53 0 0 1 3 17.75 10.62 10.62 0 0 0 8.75 19.4c6.9 0 10.67-5.71 10.67-10.67l-.01-.49A7.6 7.6 0 0 0 21 6.6Z" />
  </SvgIcon>
);

export const IoLogoWhatsapp: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M20.5 11.6a8.5 8.5 0 0 1-12.5 7.5L3.5 20.5l1.4-4.3a8.5 8.5 0 1 1 15.6-4.6Z" />
    <path d="M9.3 8.8c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.4 3.8.6.2 1.1.4 1.5.5.6.2 1.2.1 1.6.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2-.1-.1-.2-.2-.5-.3l-1.5-.7c-.2-.1-.4-.1-.6.1l-.7.9c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.5-1.8-.1-.2 0-.4.1-.5l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.3 0-.5l-.7-1.6Z" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoMailOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </SvgIcon>
);

export const IoMegaphoneOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M3 11v2a2 2 0 0 0 2 2h2l7 4V5L7 9H5a2 2 0 0 0-2 2Z" />
    <path d="M14 9.5a3 3 0 0 1 0 5M7 15l1.5 4.5" />
  </SvgIcon>
);

export const IoMicOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7" />
  </SvgIcon>
);

export const IoNotificationsOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M18 8a6 6 0 0 0-12 0c0 6-2 8-2 8h16s-2-2-2-8Z" />
    <path d="M10.2 19a2 2 0 0 0 3.6 0" />
  </SvgIcon>
);

export const IoOpenOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />
  </SvgIcon>
);

export const IoPaperPlaneOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21.5 3.5L10.5 14.5M21.5 3.5L14.5 20.5l-4-6-6-4 17-7Z" />
  </SvgIcon>
);

export const IoPencilOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" />
  </SvgIcon>
);

export const IoPeopleOutline: React.FC<IconProps> = MenuContactosIcon;

export const IoPersonAddOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M3 19a6 6 0 0 1 12 0M19 8v6M16 11h6" />
  </SvgIcon>
);

export const IoPersonCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="9.5" r="2.5" />
    <path d="M6.8 18.2a6 6 0 0 1 10.4 0" />
  </SvgIcon>
);

export const IoPricetagOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
    <circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoPrintOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="7" rx="1" />
  </SvgIcon>
);

export const IoQrCodeOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 14h3v3h-3zM17 17h4v4h-4zM14 20h1M20 14h1" />
  </SvgIcon>
);

export const IoReceiptOutline: React.FC<IconProps> = MenuPedidosIcon;

export const IoRefreshOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5" />
  </SvgIcon>
);

export const IoRemoveOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M5 12h14" />
  </SvgIcon>
);

export const IoReorderTwoOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M5 9h14M5 15h14" />
  </SvgIcon>
);

export const IoSchoolOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M2 10l10-5 10 5-10 5-10-5Z" />
    <path d="M6 12v4.5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V12M22 10v5" />
  </SvgIcon>
);

export const IoSearchOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.8-3.8" />
  </SvgIcon>
);

export const IoSend: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M21.4 3.3a1 1 0 0 0-1.05-.22l-17 6.8a1 1 0 0 0-.06 1.83l6.3 3.15 3.15 6.3a1 1 0 0 0 .9.55h.06a1 1 0 0 0 .9-.63l6.8-17a1 1 0 0 0 0-.78Z" />
  </SvgIcon>
);

export const IoSendOutline: React.FC<IconProps> = IoPaperPlaneOutline;

export const IoServerOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3" y="4" width="18" height="6" rx="1.5" />
    <rect x="3" y="14" width="18" height="6" rx="1.5" />
    <path d="M7 7h.01M7 17h.01" />
  </SvgIcon>
);

export const IoSettingsOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </SvgIcon>
);

export const IoShareOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
  </SvgIcon>
);

export const IoShareSocialOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="18" cy="5" r="2.5" />
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="19" r="2.5" />
    <path d="M8.2 13.3l7.6 4.4M15.8 6.3l-7.6 4.4" />
  </SvgIcon>
);

export const IoShieldCheckmarkOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 2.5l7.5 3v6c0 5-3.4 8.6-7.5 10-4.1-1.4-7.5-5-7.5-10v-6L12 2.5Z" />
    <path d="M9 12l2 2 4-4" />
  </SvgIcon>
);

export const IoSparklesOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M10 3l1.4 4.1L15.5 8.5l-4.1 1.4L10 14l-1.4-4.1L4.5 8.5l4.1-1.4L10 3Z" />
    <path d="M18 14l.8 2.2 2.2.8-2.2.8L18 20l-.8-2.2-2.2-.8 2.2-.8L18 14Z" />
  </SvgIcon>
);

export const IoStar: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <path d="M12 2.5l2.9 5.88 6.5.94-4.7 4.58 1.11 6.47L12 17.3l-5.81 3.07 1.11-6.47-4.7-4.58 6.5-.94L12 2.5Z" />
  </SvgIcon>
);

export const IoStarOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 2.5l2.9 5.88 6.5.94-4.7 4.58 1.11 6.47L12 17.3l-5.81 3.07 1.11-6.47-4.7-4.58 6.5-.94L12 2.5Z" />
  </SvgIcon>
);

export const IoStorefrontOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M3 9l1.5-5h15L21 9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
    <path d="M5 11.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8.5M9 21v-6h6v6" />
  </SvgIcon>
);

export const IoSwapVerticalOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M7 16V4M7 4L3.5 7.5M7 4l3.5 3.5M17 8v12M17 20l-3.5-3.5M17 20l3.5-3.5" />
  </SvgIcon>
);

export const IoTimeOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </SvgIcon>
);

export const IoTrashOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 7h16M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" />
    <path d="M10 11v6M14 11v6" />
  </SvgIcon>
);

export const IoTrendingUpOutline: React.FC<IconProps> = MenuMetricasIcon;

export const IoWalletOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2" />
    <path d="M21 11h-5a2 2 0 0 0 0 4h5v-4Z" />
  </SvgIcon>
);

export const IoNotificationsOffOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M9.5 4.6A6 6 0 0 1 18 8c0 2.5.4 4.3.8 5.5M14.8 16H4s2-2 2-8a6 6 0 0 1 .45-2.3" />
    <path d="M10.2 19a2 2 0 0 0 3.6 0M3 3l18 18" />
  </SvgIcon>
);

export const IoVolumeHighOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M11 5L6 9H3v6h3l5 4V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
  </SvgIcon>
);

export const IoWarningOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
    <path d="M12 9v4M12 17h.01" />
  </SvgIcon>
);

export const IoMoonOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
  </SvgIcon>
);

export const IoSunnyOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </SvgIcon>
);

export const IoSwapHorizontalOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M16 3l4 4-4 4M20 7H7M8 21l-4-4 4-4M4 17h13" />
  </SvgIcon>
);

export const IoCookieOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5Z" />
    <circle cx="8.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="10.5" cy="15.5" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="12.5" cy="11" r="0.7" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoInformationCircleOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4M12 8h.01" />
  </SvgIcon>
);

export const IoOptionsOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M4 8h16M4 16h16" />
    <circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none" />
    <circle cx="16" cy="16" r="2.2" fill="currentColor" stroke="none" />
  </SvgIcon>
);

export const IoCheckboxOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M8.5 12.2l2.3 2.3 4.7-5" />
  </SvgIcon>
);

export const IoPersonOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5.5 19.5c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" />
  </SvgIcon>
);

export const IoFunnelOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M3.5 5h17l-6.5 7.4v5.1l-4 2v-7.1L3.5 5z" />
  </SvgIcon>
);

export const IoViewColumnsOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M9.5 4.5v15M14.5 4.5v15" />
  </SvgIcon>
);

export const IoTableRowsOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9 9.5v10" />
  </SvgIcon>
);

export const IoPhonePortraitOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.2" />
    <path d="M10.5 18h3" />
  </SvgIcon>
);

export const IoBookOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props}>
    <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v16H4.5A2.5 2.5 0 0 0 2 21V5.5Z" />
    <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v16h7.5A2.5 2.5 0 0 1 22 21V5.5Z" />
  </SvgIcon>
);

export const IoEllipsisVerticalOutline: React.FC<IconProps> = (props) => (
  <SvgIcon {...props} fill="currentColor" stroke="none">
    <circle cx="12" cy="5.5" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="12" cy="18.5" r="1.6" />
  </SvgIcon>
);
