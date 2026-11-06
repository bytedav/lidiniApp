import React, { useState } from 'react';
import { PromocionarSubTab, StoreSettings } from '../types';
import { 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoShareSocialOutline, 
  IoOpenOutline, 
  IoAddOutline, 
  IoReorderTwoOutline, 
  IoPencilOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
  IoChevronBackOutline,
  IoPhonePortraitOutline,
  IoQrCodeOutline,
  IoGridOutline,
  IoDocumentTextOutline,
  IoBagHandleOutline
} from 'react-icons/io5';

interface PromoteViewProps {
  settings: StoreSettings;
}

export const PromoteView: React.FC<PromoteViewProps> = ({ settings }) => {
  const [activeSubTab, setActiveSubTab] = useState<PromocionarSubTab>('compartir');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBioLink, setCopiedBioLink] = useState(false);
  const [copiedPageLink, setCopiedPageLink] = useState(false);

  // Digital designs format
  const [digitalFormat, setDigitalFormat] = useState<'feed' | 'historias'>('feed');
  const [digitalSlideIndex, setDigitalSlideIndex] = useState(0);

  // Printed designs format
  const [printedFormat, setPrintedFormat] = useState<'menu' | 'tienda'>('menu');
  const [printedSlideIndex, setPrintedSlideIndex] = useState(0);

  // Links page list
  const [customLinks, setCustomLinks] = useState([
    { id: 'l1', title: 'Mi sitio web', url: `https://lidini.com/${settings.username || 'demon1'}` },
  ]);

  const storeUrl = `https://lidini.com/${settings.username || 'demon1'}`;
  const linksUrl = `https://links.lidini.com/${settings.username || 'demon1'}`;

  const handleCopy = (text: string, type: 'store' | 'bio' | 'links') => {
    navigator.clipboard?.writeText(text);
    if (type === 'store') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else if (type === 'bio') {
      setCopiedBioLink(true);
      setTimeout(() => setCopiedBioLink(false), 2000);
    } else {
      setCopiedPageLink(true);
      setTimeout(() => setCopiedPageLink(false), 2000);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Subtab Navigation Row matching screenshot 34 */}
      <div className="flex space-x-6 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {[
          { id: 'compartir', label: 'Compartir' },
          { id: 'pagina-links', label: 'Página de links' },
          { id: 'disenos-digitales', label: 'Diseños digitales' },
          { id: 'disenos-impresos', label: 'Diseños impresos' },
          { id: 'marketing', label: 'Marketing' },
        ].map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as PromocionarSubTab)}
              className={`py-2 text-xs font-bold transition-all relative cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-[#164e43]'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#164e43]" />
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================
          SUBTAB 1: COMPARTIR (screenshot 34)
          =================================================== */}
      {activeSubTab === 'compartir' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Link de tu sitio */}
            <div className="bg-[#eff7f3] border border-emerald-200/70 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-[#1b4d3e] shadow-2xs">
                  <IoShareSocialOutline className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900">
                  Link de tu sitio
                </h3>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Compartir el link de tu sitio en tus redes sociales te ayudará a recibir más pedidos y potenciar tu canal de ventas.
              </p>

              <div className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200">
                <span className="font-bold text-slate-800 text-xs truncate">
                  {storeUrl}
                </span>
                <button
                  onClick={() => handleCopy(storeUrl, 'store')}
                  className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                  title="Copiar"
                >
                  {copiedLink ? <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" /> : <IoCopyOutline className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Compartir en Whatsapp y Facebook */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-2xs">
              <h3 className="font-bold text-sm text-slate-900">
                Compartir en Whatsapp y Facebook
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Envía el link de tu tienda a tus contactos para promocionar tu sitio y conseguir más ventas.
              </p>

              <div className="flex gap-3 pt-2">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent('¡Visita mi tienda en Lidini! ' + storeUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold text-xs rounded-lg flex items-center justify-center gap-2 transition-colors"
                >
                  <span>💬 Whatsapp</span>
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(storeUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2.5 bg-[#1877f2] hover:bg-[#1565cf] text-white font-bold text-xs rounded-lg flex items-center justify-center gap-2 transition-colors"
                >
                  <span>f Facebook</span>
                </a>
              </div>
            </div>
          </div>

          {/* Agrega tu link a tu biografía de Instagram */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-2xs grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-8 space-y-4">
              <h3 className="font-bold text-base text-slate-900">
                Agrega tu link a tu biografía de Instagram
              </h3>
              <p className="text-xs text-slate-600">
                Comparte el link de tu sitio en el Instagram de tu comercio para que tus seguidores puedan visitarlo y pedir.
              </p>

              <ul className="space-y-2 text-xs text-slate-700 list-disc list-inside">
                <li>Ve a tu perfil de Instagram</li>
                <li>Toca Editar Perfil en la parte superior de la pantalla</li>
                <li>En la sección de página web, pega el link de tu cuenta Lidini</li>
                <li>Guarda los cambios</li>
              </ul>

              <div className="pt-2 font-bold text-xs text-slate-800">
                {storeUrl}
              </div>
            </div>

            {/* Illustration on Right */}
            <div className="md:col-span-4 flex justify-center">
              <div className="w-48 bg-[#edf2f7] rounded-3xl p-3 border-2 border-slate-300 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-slate-700 text-white font-bold mx-auto flex items-center justify-center text-xs">
                  LD
                </div>
                <div className="font-bold text-xs text-slate-800">Mi.tienda</div>
                <div className="flex justify-center gap-3 text-[10px] text-slate-500">
                  <span><b>29</b> Posts</span>
                  <span><b>1,334</b> Seguidores</span>
                </div>
                <div className="text-[10px] text-blue-600 truncate underline">
                  {storeUrl}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          SUBTAB 2: PÁGINA DE LINKS (screenshot 35)
          =================================================== */}
      {activeSubTab === 'pagina-links' && (
        <div className="max-w-2xl space-y-6 text-xs text-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Página de links</h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Es una página web para que agrupes todos los links relevantes para tu marca y tus clientes puedan acceder a ellos desde un solo link. ¡Agrega las URLs que quieras!
            </p>
          </div>

          <div className="space-y-1">
            <span className="block font-bold">Comparte tu página de links</span>
            <div className="flex items-center justify-between p-3 bg-[#edf2f7] rounded-lg border border-slate-200">
              <span className="font-bold text-slate-800 text-xs">
                {linksUrl}
              </span>
              <button
                onClick={() => handleCopy(linksUrl, 'links')}
                className="text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                title="Copiar link"
              >
                {copiedPageLink ? <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" /> : <IoCopyOutline className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Recuerda que este no es el link a tu catálogo. Ese se encuentra disponible en la sección Inicio o en la sección de compartir.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setCustomLinks([
                ...customLinks,
                { id: `l-${Date.now()}`, title: 'Nuevo enlace', url: 'https://' },
              ]);
            }}
            className="w-full py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg transition-colors cursor-pointer"
          >
            Agregar un nuevo link
          </button>

          {/* Links list */}
          <div className="space-y-2 pt-2">
            {customLinks.map((link) => (
              <div
                key={link.id}
                className="bg-[#edf2f7] rounded-lg p-3.5 border border-slate-200 flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <IoReorderTwoOutline className="w-4 h-4 text-slate-400 cursor-grab" />
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">
                      <span>{link.title}</span>
                      <IoPencilOutline className="w-3 h-3 text-slate-400 cursor-pointer" />
                    </div>
                    <div className="text-[11px] text-slate-500 underline mt-0.5">
                      {link.url}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================
          SUBTAB 3: DISEÑOS DIGITALES (screenshots 36, 37, 38)
          =================================================== */}
      {activeSubTab === 'disenos-digitales' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Diseños digitales</h2>
            <p className="text-xs text-slate-600 mt-1">
              Puedes subir estas imágenes a la cuenta de Instagram, Facebook o WhatsApp de tu comercio para que tus clientes conozcan que tienes una tienda online o menú digital.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
            {/* Left selector sidebar */}
            <div className="md:col-span-4 border-r border-slate-200 p-4 space-y-2 bg-[#f8fafc]/50">
              <button
                onClick={() => setDigitalFormat('feed')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold text-left transition-colors cursor-pointer ${
                  digitalFormat === 'feed'
                    ? 'bg-white shadow-xs text-slate-900 border-l-4 border-l-[#1b4d3e]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <IoGridOutline className="w-4 h-4" />
                <span>Formato para feed</span>
              </button>

              <button
                onClick={() => setDigitalFormat('historias')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold text-left transition-colors cursor-pointer ${
                  digitalFormat === 'historias'
                    ? 'bg-white shadow-xs text-slate-900 border-l-4 border-l-[#1b4d3e]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <IoPhonePortraitOutline className="w-4 h-4" />
                <span>Formato para historias</span>
              </button>
            </div>

            {/* Right preview and carousel */}
            <div className="md:col-span-8 p-8 flex flex-col items-center justify-between space-y-6">
              {/* Graphic Display */}
              <div className="relative flex items-center justify-center">
                {digitalFormat === 'feed' ? (
                  /* Square feed mockup */
                  <div className="w-64 h-64 rounded-xl bg-gradient-to-tr from-amber-100 via-stone-100 to-emerald-50 border-2 border-slate-200 shadow-md p-4 flex flex-col justify-between text-center relative overflow-hidden">
                    <div className="text-right">
                      <span className="text-[10px] font-black text-emerald-800 tracking-wider">LIDINI</span>
                    </div>
                    <div className="bg-[#1b4d3e] text-white py-2 px-3 rounded shadow-md mx-auto max-w-[200px]">
                      <div className="font-bold text-xs">¡Nuevo menú digital!</div>
                    </div>
                    <div className="text-[10px] font-bold text-slate-600">
                      {settings.businessName || 'Tu Tienda Online'}
                    </div>
                  </div>
                ) : (
                  /* Vertical story mockup */
                  <div className="w-44 h-80 rounded-2xl bg-gradient-to-tr from-emerald-100 via-amber-50 to-stone-100 border-2 border-slate-200 shadow-md p-4 flex flex-col justify-between text-center relative overflow-hidden">
                    <div className="text-right">
                      <span className="text-[10px] font-black text-emerald-800 tracking-wider">LIDINI</span>
                    </div>
                    <div className="bg-[#1b4d3e] text-white py-2 px-2 rounded shadow-md mx-auto">
                      <div className="font-bold text-xs">¡Nuevo menú digital!</div>
                      <div className="text-[9px] text-emerald-200 mt-0.5">Pide por WhatsApp</div>
                    </div>
                    <div className="text-[10px] font-bold text-slate-700 bg-white/80 py-1 rounded">
                      {storeUrl}
                    </div>
                  </div>
                )}

                <button className="absolute -right-12 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 p-2 cursor-pointer">
                  <IoChevronForwardOutline className="w-6 h-6" />
                </button>
              </div>

              {/* Dots */}
              <div className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map((dot) => (
                  <div
                    key={dot}
                    className={`w-2 h-2 rounded-full ${
                      digitalSlideIndex === dot ? 'bg-slate-700' : 'bg-slate-300'
                    }`}
                  />
                ))}
              </div>

              {/* Specifications */}
              <div className="text-left w-full space-y-1 text-xs">
                <span className="font-bold text-slate-900">
                  Especificaciones - Menú Digital
                </span>
                <ul className="list-disc list-inside text-slate-600 text-[11px] space-y-1">
                  {digitalFormat === 'feed' ? (
                    <li>1 Placa para el feed de Instagram o Facebook, comunicando tu nuevo menú digital.</li>
                  ) : (
                    <>
                      <li>1 Placa para historias de Instagram, Facebook o estados de WhatsApp comunicando tu nuevo menú digital.</li>
                      <li>Sugerimos pegar el link de tu cuenta Lidini como sticker de Instagram para que tus clientes puedan acceder a tu sitio.</li>
                    </>
                  )}
                </ul>
              </div>

              <button
                type="button"
                className="flex items-center gap-2 px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg transition-colors cursor-pointer"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>Descargar diseño</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          SUBTAB 4: DISEÑOS IMPRESOS (screenshots 39, 40, 41)
          =================================================== */}
      {activeSubTab === 'disenos-impresos' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Diseños impresos</h2>
            <p className="text-xs text-slate-600 mt-1">
              Imprime los diseños y colócalos donde prefieras, en tu comercio, para que tus clientes comiencen a pedir rápidamente.
            </p>
          </div>

          {/* Mobile Top Tabs (matching image_405166ed.png) */}
          <div className="grid grid-cols-2 md:hidden border-b border-slate-200 bg-white">
            <button
              onClick={() => setPrintedFormat('menu')}
              className={`flex items-center justify-center py-4 cursor-pointer transition-colors ${
                printedFormat === 'menu'
                  ? 'text-[#1b4d3e] border-b-2 border-b-[#1b4d3e]'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <IoDocumentTextOutline className="w-6 h-6" />
            </button>
            <button
              onClick={() => setPrintedFormat('tienda')}
              className={`flex items-center justify-center py-4 cursor-pointer transition-colors ${
                printedFormat === 'tienda'
                  ? 'text-[#1b4d3e] border-b-2 border-b-[#1b4d3e]'
                  : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <IoBagHandleOutline className="w-6 h-6" />
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
            {/* Desktop Left sidebar tabs */}
            <div className="hidden md:block md:col-span-4 border-r border-slate-200 p-4 space-y-2 bg-[#f8fafc]/50">
              <button
                onClick={() => setPrintedFormat('menu')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold text-left transition-colors cursor-pointer ${
                  printedFormat === 'menu'
                    ? 'bg-white shadow-xs text-slate-900 border-l-4 border-l-[#1b4d3e]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <IoDocumentTextOutline className="w-4 h-4" />
                <span>Menú Digital</span>
              </button>

              <button
                onClick={() => setPrintedFormat('tienda')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-xs font-bold text-left transition-colors cursor-pointer ${
                  printedFormat === 'tienda'
                    ? 'bg-white shadow-xs text-slate-900 border-l-4 border-l-[#1b4d3e]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <IoBagHandleOutline className="w-4 h-4" />
                <span>Tienda Online</span>
              </button>
            </div>

            {/* Right preview flyer card */}
            <div className="col-span-1 md:col-span-8 p-4 sm:p-8 flex flex-col items-center justify-between space-y-6">
              <div className="w-full text-left md:hidden font-bold text-sm text-slate-900">
                {printedFormat === 'menu' ? 'Menú Digital' : 'Tienda Online'}
              </div>
              <div className="relative flex items-center justify-center w-full">
                {/* Flyer banner horizontal preview */}
                <div className="w-80 bg-[#d8f3dc] border-2 border-emerald-400/80 rounded-xl p-4 shadow-md text-slate-900 space-y-3">
                  <div className="text-center font-extrabold text-xs uppercase tracking-wider text-slate-900">
                    ACCEDÉ A NUESTRO {printedFormat === 'menu' ? 'MENÚ DIGITAL' : 'TIENDA ONLINE'}
                  </div>

                  <div className="bg-white py-1 px-3 rounded-md text-[10px] font-bold text-center text-slate-700 shadow-2xs">
                    {storeUrl}
                  </div>

                  <div className="flex items-center gap-3 bg-white/80 p-2.5 rounded-lg border border-emerald-200">
                    <div className="w-16 h-16 bg-white p-1 rounded border border-slate-300 flex items-center justify-center shrink-0">
                      <IoQrCodeOutline className="w-14 h-14 text-slate-900" />
                    </div>
                    <div className="space-y-1 text-[9px] text-slate-700">
                      <div className="font-extrabold text-[10px] text-emerald-950">
                        ESCANEÁ Y PEDÍ
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-[7px] font-bold">1</span>
                        <span>Abrí la cámara del celular</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-[7px] font-bold">2</span>
                        <span>Escaneá el código QR</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-[7px] font-bold">3</span>
                        <span>Accedé al menú</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="w-3.5 h-3.5 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-[7px] font-bold">4</span>
                        <span>Completá y enviá tu pedido</span>
                      </div>
                    </div>
                  </div>
                </div>

                <button className="absolute -right-12 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 p-2 cursor-pointer">
                  <IoChevronForwardOutline className="w-6 h-6" />
                </button>
              </div>

              {/* Dots */}
              <div className="flex items-center gap-1.5">
                {[0, 1].map((dot) => (
                  <div
                    key={dot}
                    className={`w-2 h-2 rounded-full ${
                      printedSlideIndex === dot ? 'bg-slate-700' : 'bg-slate-300'
                    }`}
                  />
                ))}
              </div>

              {/* Specifications */}
              <div className="text-left w-full space-y-1 text-xs">
                <span className="font-bold text-slate-900">
                  Especificaciones - {printedFormat === 'menu' ? 'Menú horizontal' : 'Tienda Online horizontal'}
                </span>
                <ul className="list-disc list-inside text-slate-600 text-[11px] space-y-1">
                  <li>Diseño impreso: 1 por hoja</li>
                  <li>Tamaño A4</li>
                  <li>Papel de impresión recomendado: papel ilustración 250 grs</li>
                  <li>Recomendación: Plastificar una vez impreso</li>
                </ul>
              </div>

              <button
                type="button"
                className="flex items-center gap-2 px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg transition-colors cursor-pointer"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>Descargar diseño</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          SUBTAB 5: MARKETING
          =================================================== */}
      {activeSubTab === 'marketing' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Estrategias de Marketing</h2>
            <p className="text-xs text-slate-500 mt-1">
              Herramientas y guías prácticas para aumentar el tráfico y las ventas de tu tienda online.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Card 1: Meta Ads & Facebook Pixel */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                  f
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Píxel de Meta & Catálogo</h4>
                  <p className="text-[11px] text-slate-500">Mide conversiones y sincroniza tus productos</p>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed text-[11px]">
                Integra tu Píxel de Facebook y tu feed de productos XML en Configuración &gt; Facebook Shops para crear anuncios dinámicos de retargeting y etiquetar tus productos en Instagram Stories.
              </p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-emerald-700 font-semibold">Listo para vincular</span>
                <button
                  type="button"
                  onClick={() => alert('Dirígete a Configuración > Facebook Shops para configurar tu píxel y feed de catálogo.')}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Configurar Píxel
                </button>
              </div>
            </div>

            {/* Card 2: WhatsApp Marketing & Listas de difusión */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 font-bold">
                  💬
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Listas de Difusión por WhatsApp</h4>
                  <p className="text-[11px] text-slate-500">Comunícate directamente con tus clientes recurrentes</p>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed text-[11px]">
                Avisa a tus clientes sobre nuevas colecciones, ofertas flash de fin de semana o productos en liquidación enviando el enlace directo a tu catálogo por WhatsApp.
              </p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">Plantilla sugerida</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(`¡Hola! 👋 Te compartimos nuestras últimas novedades y promociones exclusivas en nuestro catálogo online: ${storeUrl}`);
                    alert('¡Texto de difusión copiado al portapapeles!');
                  }}
                  className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Copiar mensaje
                </button>
              </div>
            </div>

            {/* Card 3: QR Stand para tienda física o empaque */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center text-purple-600 font-bold">
                  🖨️
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Cartel QR para Mostrador o Paquetes</h4>
                  <p className="text-[11px] text-slate-500">Facilita el acceso a tu menú o catálogo digital</p>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed text-[11px]">
                Imprime un cartel con tu código QR para colocar en tu mostrador o incluirlo como tarjeta dentro de los pedidos entregados para fomentar compras recurrentes.
              </p>
              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('disenos-impresos')}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Ver diseños imprimibles
                </button>
              </div>
            </div>

            {/* Card 4: Asistente con Inteligencia Artificial */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-[#1b4d3e] font-bold">
                  🤖
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Asistente IA para WhatsApp</h4>
                  <p className="text-[11px] text-slate-500">Convierte visitantes en clientes al instante</p>
                </div>
              </div>
              <p className="text-slate-600 leading-relaxed text-[11px]">
                Activa el asistente con Inteligencia Artificial en la pestaña Chatbot para que responda dudas sobre precios, stock y envíos de forma inmediata las 24 horas del día.
              </p>
              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => alert('Para acceder al asistente IA, haz clic en la pestaña "Chatbot" en la barra de navegación superior.')}
                  className="px-3.5 py-1.5 bg-[#1b4d3e] hover:bg-[#164034] text-white font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Ir a Chatbot
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
