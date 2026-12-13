import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDownCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpCircle,
  ArrowUpDown,
  Ban,
  Banknote,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CloudOff,
  CloudUpload,
  Code2,
  Columns3,
  Cookie,
  Copy,
  CreditCard,
  Download,
  Ellipsis,
  EllipsisVertical,
  Equal,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  Filter,
  FlaskConical,
  Gift,
  GraduationCap,
  Headphones,
  HelpCircle,
  Image as LucideImage,
  Images,
  Info,
  KeyRound,
  Layers,
  LayoutGrid,
  LifeBuoy,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Mic,
  Minus,
  Moon,
  Newspaper,
  Package,
  Palette,
  Paperclip,
  Pencil,
  Phone,
  Play,
  PlayCircle,
  Plus,
  PlusCircle,
  Printer,
  QrCode,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Server,
  Settings,
  Share,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Smile,
  Sparkles,
  SquarePen,
  Star,
  Store,
  Sun,
  TableProperties,
  Tag,
  Trash2,
  Truck,
  User,
  UserCircle,
  UserPlus,
  Video,
  Volume2,
  Wallet,
  X,
  XCircle,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
  size?: number | string;
  title?: string;
}

const wrapLucide = (
  Icon: LucideIcon,
  defaults?: { strokeWidth?: number; fill?: string; stroke?: string }
): React.FC<IconProps> => {
  const Wrapped: React.FC<IconProps> = ({
    className = 'w-5 h-5',
    size,
    title,
    strokeWidth = defaults?.strokeWidth ?? 1.85,
    fill = defaults?.fill ?? 'none',
    stroke = defaults?.stroke ?? 'currentColor',
    ...rest
  }) => (
    <Icon
      className={className}
      size={size}
      strokeWidth={strokeWidth}
      fill={fill}
      stroke={stroke}
      aria-hidden={title ? undefined : true}
      {...(rest as any)}
    >
      {title ? <title>{title}</title> : null}
    </Icon>
  );
  Wrapped.displayName = `Lucide(${Icon.displayName || 'Icon'})`;
  return Wrapped;
};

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
   SIDEBAR MENU ICONS (custom Lidini silhouettes preserved for brand identity)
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
   STANDARD UI ICONS (powered by lucide-react)
   ============================================================================ */

export const IoAddCircleOutline = wrapLucide(PlusCircle);
export const IoAddOutline = wrapLucide(Plus);
export const IoAlertCircleOutline = wrapLucide(AlertCircle);
export const IoArchiveOutline = wrapLucide(Archive);
export const IoArrowBackOutline = wrapLucide(ArrowLeft);
export const IoArrowDownCircleOutline = wrapLucide(ArrowDownCircle);
export const IoArrowForwardOutline = wrapLucide(ArrowRight);
export const IoArrowUpCircleOutline = wrapLucide(ArrowUpCircle);
export const IoAttachOutline = wrapLucide(Paperclip);
export const IoBagHandleOutline = wrapLucide(ShoppingBag);
export const IoBanOutline = wrapLucide(Ban);
export const IoBarChartOutline = wrapLucide(BarChart3);
export const IoBusinessOutline = wrapLucide(Building2);
export const IoCalendarOutline = wrapLucide(Calendar);
export const IoCallOutline = wrapLucide(Phone);
export const IoCarOutline = wrapLucide(Truck);
export const IoCardOutline = wrapLucide(CreditCard);
export const IoCashOutline = wrapLucide(Banknote);
export const IoChatboxOutline: React.FC<IconProps> = MenuOpinionIcon;
export const IoChatbubbleEllipsesOutline = wrapLucide(MessageCircle);
export const IoChatbubbleOutline = wrapLucide(MessageSquare);

export const IoCheckmarkCircle: React.FC<IconProps> = (props) => (
  <CheckCircle2
    className={props.className || 'w-5 h-5'}
    size={props.size}
    strokeWidth={2}
    aria-hidden={props.title ? undefined : true}
    {...(props as any)}
  >
    {props.title ? <title>{props.title}</title> : null}
  </CheckCircle2>
);

export const IoCheckmarkCircleOutline = wrapLucide(CheckCircle2);
export const IoCheckmarkDoneOutline = wrapLucide(CheckCheck);
export const IoCheckmarkOutline = wrapLucide(Check);
export const IoCheckmarkSharp = wrapLucide(Check, { strokeWidth: 2.3 });
export const IoChevronBackOutline = wrapLucide(ChevronLeft);
export const IoChevronDownOutline = wrapLucide(ChevronDown);
export const IoChevronForwardOutline = wrapLucide(ChevronRight);
export const IoChevronUpOutline = wrapLucide(ChevronUp);
export const IoCloseCircleOutline = wrapLucide(XCircle);
export const IoCloseOutline = wrapLucide(X);
export const IoCloudOfflineOutline = wrapLucide(CloudOff);
export const IoCloudUploadOutline = wrapLucide(CloudUpload);
export const IoCodeWorkingOutline = wrapLucide(Code2);
export const IoColorPaletteOutline = wrapLucide(Palette);
export const IoCopyOutline = wrapLucide(Copy);
export const IoCreateOutline = wrapLucide(SquarePen);
export const IoCubeOutline = wrapLucide(Package);
export const IoDocumentOutline = wrapLucide(File);
export const IoDocumentTextOutline = wrapLucide(FileText);
export const IoDownloadOutline = wrapLucide(Download);
export const IoEllipsisHorizontal = wrapLucide(Ellipsis);
export const IoExtensionPuzzleOutline: React.FC<IconProps> = MenuIntegracionesIcon;
export const IoEyeOffOutline = wrapLucide(EyeOff);
export const IoEyeOutline = wrapLucide(Eye);
export const IoFlashOutline = wrapLucide(Zap);
export const IoFlaskOutline = wrapLucide(FlaskConical);
export const IoGiftOutline = wrapLucide(Gift);
export const IoGitNetworkOutline: React.FC<IconProps> = MenuCanalesIcon;
export const IoGlobeOutline: React.FC<IconProps> = MenuMiWebIcon;
export const IoGridOutline = wrapLucide(LayoutGrid);
export const IoHappyOutline = wrapLucide(Smile);
export const IoHeadsetOutline = wrapLucide(Headphones);
export const IoHelpBuoyOutline = wrapLucide(LifeBuoy);
export const IoHelpCircleOutline = wrapLucide(HelpCircle);
export const IoHomeOutline: React.FC<IconProps> = MenuInicioIcon;
export const IoImageOutline = wrapLucide(LucideImage);
export const IoImagesOutline = wrapLucide(Images);
export const IoKeyOutline = wrapLucide(KeyRound);
export const IoLayersOutline = wrapLucide(Layers);
export const IoLinkOutline = wrapLucide(Link2);
export const IoLocationOutline = wrapLucide(MapPin);
export const IoLockClosedOutline = wrapLucide(Lock);
export const IoLogInOutline = wrapLucide(LogIn);
export const IoLogOutOutline = wrapLucide(LogOut);

/* Brand Social Icons */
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
    <path
      d="M9.3 8.8c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.4 3.8.6.2 1.1.4 1.5.5.6.2 1.2.1 1.6.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2-.1-.1-.2-.2-.5-.3l-1.5-.7c-.2-.1-.4-.1-.6.1l-.7.9c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.5-1.8-.1-.2 0-.4.1-.5l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.3 0-.5l-.7-1.6Z"
      fill="currentColor"
      stroke="none"
    />
  </SvgIcon>
);

export const IoMailOutline = wrapLucide(Mail);
export const IoMegaphoneOutline = wrapLucide(Megaphone);
export const IoMicOutline = wrapLucide(Mic);
export const IoNotificationsOutline = wrapLucide(Bell);
export const IoOpenOutline = wrapLucide(ExternalLink);
export const IoPaperPlaneOutline = wrapLucide(Send);
export const IoPencilOutline = wrapLucide(Pencil);
export const IoPeopleOutline: React.FC<IconProps> = MenuContactosIcon;
export const IoPersonAddOutline = wrapLucide(UserPlus);
export const IoPersonCircleOutline = wrapLucide(UserCircle);
export const IoPricetagOutline = wrapLucide(Tag);
export const IoPrintOutline = wrapLucide(Printer);
export const IoQrCodeOutline = wrapLucide(QrCode);
export const IoReceiptOutline: React.FC<IconProps> = MenuPedidosIcon;
export const IoRefreshOutline = wrapLucide(RefreshCw);
export const IoRemoveOutline = wrapLucide(Minus);
export const IoReorderTwoOutline = wrapLucide(Equal);
export const IoSchoolOutline = wrapLucide(GraduationCap);
export const IoSearchOutline = wrapLucide(Search);
export const IoSend = wrapLucide(Send);
export const IoSendOutline = wrapLucide(Send);
export const IoServerOutline = wrapLucide(Server);
export const IoSettingsOutline = wrapLucide(Settings);
export const IoShareOutline = wrapLucide(Share);
export const IoShareSocialOutline = wrapLucide(Share2);
export const IoShieldCheckmarkOutline = wrapLucide(ShieldCheck);
export const IoSparklesOutline = wrapLucide(Sparkles);

export const IoStar: React.FC<IconProps> = (props) => (
  <Star
    className={props.className || 'w-5 h-5'}
    size={props.size}
    fill="currentColor"
    stroke="none"
    aria-hidden={props.title ? undefined : true}
    {...(props as any)}
  >
    {props.title ? <title>{props.title}</title> : null}
  </Star>
);

export const IoStarOutline = wrapLucide(Star);
export const IoStorefrontOutline = wrapLucide(Store);
export const IoSwapVerticalOutline = wrapLucide(ArrowUpDown);
export const IoTimeOutline = wrapLucide(Clock);
export const IoTrashOutline = wrapLucide(Trash2);
export const IoTrendingUpOutline: React.FC<IconProps> = MenuMetricasIcon;
export const IoWalletOutline = wrapLucide(Wallet);
export const IoNotificationsOffOutline = wrapLucide(BellOff);
export const IoVolumeHighOutline = wrapLucide(Volume2);
export const IoWarningOutline = wrapLucide(AlertTriangle);
export const IoMoonOutline = wrapLucide(Moon);
export const IoSunnyOutline = wrapLucide(Sun);
export const IoSwapHorizontalOutline = wrapLucide(ArrowLeftRight);
export const IoCookieOutline = wrapLucide(Cookie);
export const IoInformationCircleOutline = wrapLucide(Info);
export const IoOptionsOutline = wrapLucide(SlidersHorizontal);
export const IoCheckboxOutline = wrapLucide(CheckSquare);
export const IoPersonOutline = wrapLucide(User);
export const IoFunnelOutline = wrapLucide(Filter);
export const IoViewColumnsOutline = wrapLucide(Columns3);
export const IoTableRowsOutline = wrapLucide(TableProperties);
export const IoPhonePortraitOutline = wrapLucide(Smartphone);
export const IoBookOutline = wrapLucide(BookOpen);
export const IoEllipsisVerticalOutline = wrapLucide(EllipsisVertical);
export const IoPlayOutline = wrapLucide(Play);
export const IoPlayCircleOutline = wrapLucide(PlayCircle);
export const IoVideocamOutline = wrapLucide(Video);
export const IoNewspaperOutline = wrapLucide(Newspaper);
export const IoRocketOutline = wrapLucide(Rocket);
