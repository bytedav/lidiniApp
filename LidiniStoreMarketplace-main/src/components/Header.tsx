import React from 'react';
import {
  Moon,
  Sun,
  MapPin,
  Clock,
  Globe,
} from 'lucide-react';
import {
  IoLogoWhatsapp,
  IoLogoInstagram,
  IoLogoFacebook,
  IoLogoTiktok,
  IoLogoTwitter,
} from 'react-icons/io5';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Store } from '../types/store';
import { useTheme } from '../context/ThemeContext';
import { checkBusinessHours, cleanPhoneNumber } from '../utils/formatters';

interface HeaderProps {
  store: Store;
}

export const Header: React.FC<HeaderProps> = React.memo(({
  store,
}) => {
  const { isDarkMode, toggleDarkMode, primaryColor } = useTheme();

  // Business hours status from database
  const businessStatus = React.useMemo(() => {
    return checkBusinessHours(
      store.schedules,
      store.hasBusinessHours,
      store.businessHoursTimezone
    );
  }, [store.schedules, store.hasBusinessHours, store.businessHoursTimezone]);

  // Social Links
  const getInstagramUrl = (user?: string) => {
    if (!user) return null;
    const clean = user.replace('@', '').trim();
    return clean ? `https://instagram.com/${clean}` : null;
  };

  const getFacebookUrl = (page?: string) => {
    if (!page) return null;
    const clean = page.trim();
    if (clean.startsWith('http')) return clean;
    return `https://facebook.com/${clean}`;
  };

  const getTikTokUrl = (user?: string) => {
    if (!user) return null;
    const clean = user.replace('@', '').trim();
    return clean ? `https://tiktok.com/@${clean}` : null;
  };

  const getTwitterUrl = (user?: string) => {
    if (!user) return null;
    const clean = user.trim();
    if (!clean) return null;
    if (clean.startsWith('http')) return clean;
    return `https://x.com/${clean.replace(/^@/, '')}`;
  };

  const getWebsiteUrl = (rawUrl?: string) => {
    if (!rawUrl) return null;
    const clean = rawUrl.trim();
    if (!clean) return null;
    const candidate = /^https?:\/\//i.test(clean)
      ? clean
      : !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(clean)
      ? `https://${clean.replace(/^\/+/, '')}`
      : '';
    if (!candidate) return null;
    try {
      const parsed = new URL(candidate);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:'
        ? parsed.toString()
        : null;
    } catch {
      return null;
    }
  };

  const instagramUrl = getInstagramUrl(store.instagramUser);
  const facebookUrl = getFacebookUrl(store.facebookPage);
  const tiktokUrl = getTikTokUrl(store.tiktokUser);
  const twitterUrl = getTwitterUrl(store.twitterUser);
  const websiteUrl = getWebsiteUrl(store.websiteUrl);

  const channels = store.webBuilderPublished?.channels;
  const storefrontFields = store.webBuilderPublished?.storefrontFields;

  const showWhatsapp =
    channels?.whatsapp !== false && storefrontFields?.showWhatsappButton !== false;
  const showInstagram = channels?.instagram !== false;
  const showFacebook = channels?.facebook !== false;
  const showTiktok = channels?.tiktok !== false;
  const showTwitter = channels?.twitter !== false;
  const showWebsite = channels?.website !== false && channels?.web !== false;

  const showDarkModeToggle = storefrontFields?.showDarkModeToggle !== false;
  const showStatusBadge = storefrontFields?.showStatusBadge !== false;
  const showDescription = storefrontFields?.showDescription !== false;
  const showLocation = storefrontFields?.showLocation !== false;

  const announcementSection = store.webBuilderPublished?.sections?.announcement;
  const announcementText =
    announcementSection?.visible === false
      ? ''
      : (store.highlightMessage || announcementSection?.text || '').trim();

  // Clean WhatsApp number
  const cleanPhone = store.whatsappNumber ? cleanPhoneNumber(store.whatsappNumber) : '';
  const directWhatsAppUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
        `¡Hola ${store.businessName}! Tengo una consulta sobre sus productos.`
      )}`
    : null;

  const socialButtons = (
    <>
      {showWhatsapp && directWhatsAppUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full text-white shadow-md hover:scale-105 active:scale-95 transition-transform border-0"
              style={{ backgroundColor: '#25d366' }}
            >
              <a
                href={directWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp de la tienda"
              >
                <IoLogoWhatsapp className="size-[19px] sm:size-[21px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>WhatsApp de la tienda</TooltipContent>
        </Tooltip>
      )}

      {showInstagram && instagramUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white shadow-md hover:scale-105 active:scale-95 transition-transform border-0"
            >
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
              >
                <IoLogoInstagram className="size-[19px] sm:size-[21px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Instagram</TooltipContent>
        </Tooltip>
      )}

      {showFacebook && facebookUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-md hover:scale-105 active:scale-95 transition-transform border-0"
            >
              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
              >
                <IoLogoFacebook className="size-[19px] sm:size-[21px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Facebook</TooltipContent>
        </Tooltip>
      )}

      {showTiktok && tiktokUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full bg-black hover:bg-neutral-800 text-white shadow-md hover:scale-105 active:scale-95 transition-transform border border-white/20"
            >
              <a
                href={tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="TikTok"
              >
                <IoLogoTiktok className="size-[18px] sm:size-[20px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>TikTok</TooltipContent>
        </Tooltip>
      )}

      {showTwitter && twitterUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full bg-slate-900 hover:bg-slate-800 text-white shadow-md hover:scale-105 active:scale-95 transition-transform border border-white/20"
            >
              <a
                href={twitterUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X (Twitter)"
              >
                <IoLogoTwitter className="size-[18px] sm:size-[20px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>X (Twitter)</TooltipContent>
        </Tooltip>
      )}

      {showWebsite && websiteUrl && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              size="icon"
              className="size-9 sm:size-10 rounded-full bg-slate-700 hover:bg-slate-800 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white shadow-md hover:scale-105 active:scale-95 transition-transform border border-white/20"
            >
              <a
                href={websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Sitio web"
              >
                <Globe className="size-[18px] sm:size-[20px]" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Sitio web</TooltipContent>
        </Tooltip>
      )}
    </>
  );

  return (
    <header className="relative w-full bg-white dark:bg-[#1b1b1b] text-slate-900 dark:text-white transition-colors">
      {/* 1. Cover Banner Image */}
      <div className="w-full bg-white dark:bg-[#1b1b1b]">
        <div className="w-full max-w-[1152px] mx-auto sm:px-4">
          <div
            className={`relative w-full sm:h-auto sm:aspect-[5/1] sm:rounded-b-2xl overflow-hidden bg-slate-200 dark:bg-neutral-800 ${
              !store.bannerUrl && !store.mobileBannerUrl
                ? 'h-28'
                : store.mobileBannerUrl && store.bannerUrl
                ? 'h-28'
                : 'aspect-[5/1]'
            }`}
          >
            {store.bannerUrl || store.mobileBannerUrl ? (
              <picture key={`${store.bannerUrl || ''}-${store.mobileBannerUrl || ''}`} className="w-full h-full block">
                {store.mobileBannerUrl && store.bannerUrl && (
                  <source media="(max-width: 639px)" srcSet={store.mobileBannerUrl} />
                )}
                <img
                  key={store.bannerUrl || store.mobileBannerUrl}
                  src={store.bannerUrl || store.mobileBannerUrl}
                  alt={store.businessName}
                  referrerPolicy="no-referrer"
                  fetchPriority="high"
                  decoding="async"
                  className="w-full h-full object-cover object-center"
                  onLoad={(e) => {
                    (e.currentTarget as HTMLElement).style.display = '';
                  }}
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              </picture>
            ) : (
              <div
                className="w-full h-full flex items-center justify-center relative overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${primaryColor}22 0%, ${primaryColor}66 100%)`,
                }}
              >
                <div
                  className="absolute inset-0 opacity-30"
                  style={{
                    backgroundImage: `radial-gradient(circle at 30% 50%, ${primaryColor} 0%, transparent 70%)`,
                  }}
                />
              </div>
            )}

            {/* Top Controls: Theme Toggle */}
            {showDarkModeToggle && (
              <div className="absolute top-2 right-2.5 sm:top-3 sm:right-4 z-10">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      onClick={toggleDarkMode}
                      className="rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 hover:text-white border border-white/20 transition-colors"
                      aria-label="Alternar modo oscuro / claro"
                    >
                      {isDarkMode ? <Sun className="size-4 text-amber-300" /> : <Moon className="size-4 text-white" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {isDarkMode ? 'Modo claro' : 'Modo oscuro'}
                  </TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Store Profile Identity Block */}
      <div className="w-full max-w-[1152px] mx-auto px-4 -mt-9 sm:-mt-14 md:-mt-16 relative z-10 pb-4">
        <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-6">
          {/* Logo on Left (with Mobile social buttons row) */}
          <div className="flex items-start sm:items-center justify-between sm:justify-start gap-4 w-full sm:w-auto">
            {/* Circular Logo (600 x 600 = 1:1) */}
            <div className="relative w-20 h-20 sm:w-28 sm:h-28 md:w-32 md:h-32 aspect-square rounded-full overflow-hidden bg-white dark:bg-neutral-800 ring-4 ring-white dark:ring-[#1b1b1b] shadow-xl shrink-0 flex items-center justify-center">
              {store.logoUrl ? (
                <img
                  key={store.logoUrl}
                  src={store.logoUrl}
                  alt={store.businessName}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  className="w-full h-full object-cover object-center"
                  onLoad={(e) => {
                    (e.currentTarget as HTMLElement).style.display = '';
                  }}
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              ) : (
                <div
                  style={{ backgroundColor: primaryColor }}
                  className="w-full h-full flex items-center justify-center text-white font-black text-2xl sm:text-3xl uppercase tracking-wider"
                >
                  {store.businessName ? store.businessName.slice(0, 2) : 'LD'}
                </div>
              )}
            </div>

            {/* Social / WhatsApp Round Buttons (Mobile only) */}
            <div className="flex sm:hidden items-center gap-2 pt-12">
              {socialButtons}
            </div>
          </div>

          {/* Right Content Block */}
          <div className="min-w-0 flex-1 w-full pt-1 sm:pt-16 md:pt-18">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <h1 className="text-xl sm:text-2xl md:text-[28px] font-bold text-slate-900 dark:text-white tracking-tight leading-snug">
                  {store.businessName}
                </h1>

                {/* Business Status Badge from DB */}
                {showStatusBadge && store.hasBusinessHours && (
                  <Badge
                    variant="secondary"
                    className={`h-auto px-2.5 py-0.5 rounded-full text-xs font-semibold border-0 ${businessStatus.badgeClass}`}
                  >
                    <span>{businessStatus.statusText}</span>
                  </Badge>
                )}
              </div>

              {/* Social buttons on Laptop */}
              <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                {socialButtons}
              </div>
            </div>

            {/* Description text */}
            {showDescription && store.description && (
              <p className="text-xs sm:text-[15px] md:text-sm text-slate-600 dark:text-neutral-300 mt-1 sm:mt-1.5 leading-relaxed break-words">
                {store.description}
              </p>
            )}

            {/* Address */}
            {showLocation && store.address && (
              <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 sm:mt-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-neutral-400" />
                <span>{store.address}</span>
              </p>
            )}
          </div>
        </div>

        {/* 3. Notice when store is currently closed */}
        {store.hasBusinessHours && !businessStatus.isOpen && (
          <Alert className="mt-3 rounded-xl py-2 px-3.5 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2 text-center">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <AlertDescription className="text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-200">
              {businessStatus.hoursNotice || 'Actualmente cerrado.'}
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* 4. Highlight Message Bar from DB */}
      {announcementText && (
        <div className="w-full max-w-[1152px] mx-auto sm:px-4">
          <div
            className="rounded-none sm:rounded-t-xl py-2.5 px-4 text-left sm:text-center border-0 transition-colors"
            style={{
              backgroundColor: 'rgba(var(--brand-primary-rgb), 0.05)',
            }}
          >
            <span
              className="text-xs sm:text-sm font-semibold tracking-wide"
              style={{ color: primaryColor }}
            >
              {announcementText}
            </span>
          </div>
        </div>
      )}
    </header>
  );
});
