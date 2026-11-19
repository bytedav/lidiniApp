import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { PromocionarSubTab, StoreSettings } from '../types';
import { SubTabsNav } from '../components/SubTabsNav';
import { pathFromState } from '../routing/dashboardRoutes';
import { 
  IoCopyOutline, 
  IoCheckmarkOutline, 
  IoShareSocialOutline, 
  IoDownloadOutline, 
  IoChevronForwardOutline, 
  IoChevronBackOutline,
  IoQrCodeOutline,
  IoDocumentTextOutline,
  IoBagHandleOutline
} from '../components/Icons';

interface PromoteViewProps {
  settings: StoreSettings;
  subTab?: PromocionarSubTab;
  onSubTabChange?: (tab: PromocionarSubTab) => void;
}

export const PromoteView: React.FC<PromoteViewProps> = ({
  settings,
  subTab: controlledSubTab,
  onSubTabChange,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<PromocionarSubTab>(controlledSubTab ?? 'compartir');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = (tab: PromocionarSubTab) => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };
  useEffect(() => {
    if (controlledSubTab) setInternalSubTab(controlledSubTab);
  }, [controlledSubTab]);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBioLink, setCopiedBioLink] = useState(false);

  // Printed designs format
  const [printedFormat, setPrintedFormat] = useState<'menu' | 'tienda'>('menu');
  const [printedSlideIndex, setPrintedSlideIndex] = useState(0);

  const storeUrl = `https://lidini.com/${settings.username || ''}`;
  const [qrCodeUrl, setQrCodeUrl] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(storeUrl, {
      width: 300,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((dataUrl) => {
        if (active) setQrCodeUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrCodeUrl('');
      });
    return () => {
      active = false;
    };
  }, [storeUrl]);

  const handleCopy = (text: string, type: 'store' | 'bio') => {
    navigator.clipboard?.writeText(text);
    if (type === 'store') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedBioLink(true);
      setTimeout(() => setCopiedBioLink(false), 2000);
    }
  };

  const handleDownloadPrintDesign = () => {
    const isVertical = printedSlideIndex === 1;
    const title = printedFormat === 'menu' ? 'MENÚ DIGITAL' : 'TIENDA ONLINE';
    const headerPrefix = printedFormat === 'menu' ? 'ACCEDÉ A NUESTRO' : 'ACCEDÉ A NUESTRA';
    const stepThreeText = printedFormat === 'menu' ? 'Accedé al menú' : 'Accedé al catálogo';
    const storeName = settings.businessName || settings.username || 'Nuestra Tienda';

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${storeName} - ${title} (${isVertical ? 'Vertical' : 'Horizontal'})</title>
  <style>
    @page { size: A4 ${isVertical ? 'portrait' : 'landscape'}; margin: 0; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
      padding: 24px;
      background: #f8fafc;
    }
    .flyer {
      background: #d8f3dc;
      border: 4px solid #34d399;
      border-radius: 24px;
      width: 100%;
      max-width: ${isVertical ? '460px' : '680px'};
      padding: ${isVertical ? '38px 32px' : '36px 40px'};
      text-align: center;
      box-shadow: 0 10px 25px rgba(0,0,0,0.08);
    }
    .store-name {
      font-size: 20px;
      font-weight: 800;
      color: #065f46;
      margin-bottom: 6px;
    }
    .header {
      font-size: ${isVertical ? '24px' : '22px'};
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
      line-height: 1.2;
      margin-bottom: 18px;
    }
    .url-badge {
      background: #ffffff;
      border-radius: 12px;
      padding: 10px 22px;
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 24px;
      display: block;
      width: 100%;
      word-break: break-all;
    }
    .card-body {
      background: rgba(255,255,255,0.95);
      border: 1.5px solid #a7f3d0;
      border-radius: 18px;
      padding: ${isVertical ? '28px 24px' : '24px 28px'};
      display: flex;
      flex-direction: ${isVertical ? 'column' : 'row'};
      align-items: center;
      justify-content: center;
      gap: ${isVertical ? '20px' : '28px'};
    }
    .qr-wrap {
      background: #ffffff;
      padding: 10px;
      border-radius: 14px;
      border: 1.5px solid #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .qr-img {
      width: ${isVertical ? '210px' : '175px'};
      height: ${isVertical ? '210px' : '175px'};
      display: block;
    }
    .steps {
      text-align: left;
      ${isVertical ? 'width: 100%; max-width: 280px;' : 'flex: 1;'}
    }
    .steps h3 {
      font-size: 18px;
      font-weight: 900;
      color: #064e3b;
      margin: 0 0 12px 0;
      ${isVertical ? 'text-align: center;' : ''}
    }
    .step-item {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 9px;
      font-size: 14px;
      font-weight: 500;
      color: #334155;
    }
    .step-item:last-child { margin-bottom: 0; }
    .step-num {
      width: 22px;
      height: 22px;
      background: #1b4d3e;
      color: #ffffff;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      flex-shrink: 0;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .flyer { box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="flyer">
    <div class="store-name">${storeName}</div>
    <div class="header">${headerPrefix} ${title}</div>
    <div class="url-badge">${storeUrl}</div>
    <div class="card-body">
      <div class="qr-wrap">
        <img src="${qrCodeUrl}" class="qr-img" alt="QR" />
      </div>
      <div class="steps">
        <h3>ESCANEÁ Y PEDÍ</h3>
        <div class="step-item"><span class="step-num">1</span><span>Abrí la cámara del celular</span></div>
        <div class="step-item"><span class="step-num">2</span><span>Escaneá el código QR</span></div>
        <div class="step-item"><span class="step-num">3</span><span>${stepThreeText}</span></div>
        <div class="step-item"><span class="step-num">4</span><span>Completá y enviá tu pedido</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;

    const existingFrame = document.getElementById('lidini-print-frame') as HTMLIFrameElement | null;
    if (existingFrame) existingFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'lidini-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Fallback: descarga directa como archivo HTML imprimible si la impresión en iframe está restringida
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `diseno-${printedFormat}-${isVertical ? 'vertical' : 'horizontal'}.html`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    }, 450);
  };

  return (
    <div className="w-full px-3 sm:px-5 pt-1 pb-6 space-y-6">
      {/* Subtab Navigation Row */}
      <SubTabsNav<PromocionarSubTab>
        activeTab={activeSubTab}
        onChange={setActiveSubTab}
        getTabHref={(id) => pathFromState({ tab: 'promocionar', subtab: id })}
        tabs={[
          { id: 'compartir', label: 'Compartir' },
          { id: 'disenos-impresos', label: 'Diseños impresos' },
        ]}
      />

      {/* ===================================================
          SUBTAB 1: COMPARTIR (screenshot 34)
          =================================================== */}
      {activeSubTab === 'compartir' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Link de tu sitio */}
            <div className="bg-[#eff7f3] border border-emerald-200/70 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-[#1b4d3e] shadow-2xs">
                  <IoShareSocialOutline className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-base text-slate-900">
                  Link de tu sitio
                </h3>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                Compartir el link de tu sitio en tus redes sociales te ayudará a recibir más pedidos y potenciar tu canal de ventas.
              </p>

              <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200">
                <span className="font-bold text-slate-800 text-xs truncate">
                  {storeUrl}
                </span>
                <button
                  onClick={() => handleCopy(storeUrl, 'store')}
                  className="icon-btn text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                  title="Copiar"
                >
                  {copiedLink ? <IoCheckmarkOutline className="w-4 h-4 text-emerald-600" /> : <IoCopyOutline className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Compartir en Whatsapp y Facebook */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 shadow-2xs">
              <h3 className="font-bold text-base text-slate-900">
                Compartir en Whatsapp y Facebook
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Envía el link de tu tienda a tus contactos para promocionar tu sitio y conseguir más ventas.
              </p>

              <div className="flex gap-3 pt-2">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent('¡Conoce mi espacio aquí!  ' + storeUrl)}`}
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
                <div className="flex justify-center gap-3 text-xs text-slate-500">
                  <span><b>29</b> Posts</span>
                  <span><b>1,334</b> Seguidores</span>
                </div>
                <div className="text-xs text-blue-600 truncate underline">
                  {storeUrl}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          SUBTAB 2: DISEÑOS IMPRESOS (screenshots 39, 40, 41)
          =================================================== */}
      {activeSubTab === 'disenos-impresos' && (
        <div className="space-y-6 text-xs text-slate-800">
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">Diseños impresos</h2>
            <p className="text-xs text-slate-600 mt-1">
              Imprime los diseños y colócalos donde prefieras, en tu comercio, para que tus clientes comiencen a pedir rápidamente.
            </p>
          </div>

          {/* Mobile Top Tabs (matching image_405166ed.png) */}
          <div className="grid grid-cols-2 md:hidden border-b border-slate-200 bg-white">
            <button
              type="button"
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
              type="button"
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
                type="button"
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
                type="button"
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

              <div className="relative flex items-center justify-center w-full px-8 sm:px-12 min-h-[290px]">
                {/* Previous slide button */}
                <button
                  type="button"
                  onClick={() => setPrintedSlideIndex((prev) => (prev === 0 ? 1 : 0))}
                  aria-label="Diseño anterior"
                  className="icon-btn absolute left-0 sm:left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 p-2 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoChevronBackOutline className="w-6 h-6" />
                </button>

                {printedSlideIndex === 0 ? (
                  /* Flyer banner HORIZONTAL preview */
                  <div className="w-full max-w-[340px] bg-[#d8f3dc] border-2 border-emerald-400/80 rounded-xl p-4 shadow-md text-slate-900 space-y-3 animate-fade-in">
                    <div className="text-center font-bold text-xs uppercase tracking-wider text-slate-900 leading-snug">
                      {printedFormat === 'menu' ? 'ACCEDÉ A NUESTRO MENÚ DIGITAL' : 'ACCEDÉ A NUESTRA TIENDA ONLINE'}
                    </div>

                    <div className="bg-white py-1.5 px-3 rounded-md text-xs font-bold text-center text-slate-700 shadow-2xs truncate">
                      {storeUrl}
                    </div>

                    <div className="flex items-center gap-3 bg-white/85 p-2.5 rounded-lg border border-emerald-200">
                      <div className="w-16 h-16 bg-white p-1 rounded border border-slate-300 flex items-center justify-center shrink-0 overflow-hidden">
                        {qrCodeUrl && (
                          <img
                            src={qrCodeUrl}
                            alt="QR Code"
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>
                      <div className="space-y-1 text-xs text-slate-700">
                        <div className="font-bold text-xs text-emerald-950">
                          ESCANEÁ Y PEDÍ
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">1</span>
                          <span>Abrí la cámara del celular</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">2</span>
                          <span>Escaneá el código QR</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">3</span>
                          <span>{printedFormat === 'menu' ? 'Accedé al menú' : 'Accedé al catálogo'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">4</span>
                          <span>Completá y enviá tu pedido</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Flyer banner VERTICAL preview */
                  <div className="w-full max-w-[235px] bg-[#d8f3dc] border-2 border-emerald-400/80 rounded-xl p-4 shadow-md text-slate-900 space-y-3 animate-fade-in">
                    <div className="text-center font-bold text-xs uppercase tracking-wider text-slate-900 leading-snug">
                      {printedFormat === 'menu' ? 'ACCEDÉ A NUESTRO MENÚ DIGITAL' : 'ACCEDÉ A NUESTRA TIENDA ONLINE'}
                    </div>

                    <div className="bg-white py-1.5 px-2.5 rounded-md text-xs font-bold text-center text-slate-700 shadow-2xs truncate">
                      {storeUrl}
                    </div>

                    <div className="flex flex-col items-center gap-3 bg-white/85 p-3.5 rounded-lg border border-emerald-200">
                      <div className="w-24 h-24 bg-white p-1.5 rounded-lg border border-slate-300 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
                        {qrCodeUrl && (
                          <img
                            src={qrCodeUrl}
                            alt="QR Code"
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>

                      <div className="w-full space-y-1.5 text-xs text-slate-700">
                        <div className="font-bold text-xs text-emerald-950 text-center">
                          ESCANEÁ Y PEDÍ
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">1</span>
                          <span>Abrí la cámara del celular</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">2</span>
                          <span>Escaneá el código QR</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">3</span>
                          <span>{printedFormat === 'menu' ? 'Accedé al menú' : 'Accedé al catálogo'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-4 h-4 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center text-xs font-bold shrink-0">4</span>
                          <span>Completá y enviá tu pedido</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Next slide button */}
                <button
                  type="button"
                  onClick={() => setPrintedSlideIndex((prev) => (prev === 0 ? 1 : 0))}
                  aria-label="Siguiente diseño"
                  className="icon-btn absolute right-0 sm:right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 p-2 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  <IoChevronForwardOutline className="w-6 h-6" />
                </button>
              </div>

              {/* Dots + orientation indicator */}
              <div className="flex items-center gap-2">
                {[
                  { idx: 0, label: 'Horizontal' },
                  { idx: 1, label: 'Vertical' },
                ].map((dot) => (
                  <button
                    key={dot.idx}
                    type="button"
                    aria-label={dot.label}
                    onClick={() => setPrintedSlideIndex(dot.idx)}
                    className={`icon-btn h-2.5 rounded-full transition-all cursor-pointer ${
                      printedSlideIndex === dot.idx
                        ? 'w-5 bg-slate-700'
                        : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                ))}
              </div>

              {/* Specifications */}
              <div className="text-left w-full space-y-1 text-xs">
                <span className="font-bold text-slate-900">
                  Especificaciones - {printedFormat === 'menu'
                    ? (printedSlideIndex === 0 ? 'Menú horizontal' : 'Menú vertical')
                    : (printedSlideIndex === 0 ? 'Tienda Online horizontal' : 'Tienda Online vertical')}
                </span>
                <ul className="list-disc list-inside text-slate-600 text-xs space-y-1">
                  <li>Diseño impreso: 1 por hoja</li>
                  <li>Tamaño A4 ({printedSlideIndex === 0 ? 'horizontal' : 'vertical'})</li>
                  <li>Papel de impresión recomendado: papel ilustración 250 grs</li>
                  <li>Recomendación: Plastificar una vez impreso</li>
                </ul>
              </div>

              <button
                type="button"
                onClick={handleDownloadPrintDesign}
                className="flex items-center gap-2 px-6 py-2.5 bg-[#1b4d3e] hover:bg-[#164034] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-sm active:scale-95"
              >
                <IoDownloadOutline className="w-4 h-4" />
                <span>Descargar diseño</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
