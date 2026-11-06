import React, { useState } from 'react';
import { StoreSettings } from '../types';
import { 
  IoGiftOutline, 
  IoCheckmarkOutline, 
  IoCopyOutline, 
  IoShareSocialOutline 
} from 'react-icons/io5';

interface InviteViewProps {
  settings: StoreSettings;
}

export const InviteView: React.FC<InviteViewProps> = ({ settings }) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const referralCode = `PENCY.${(settings.username || 'DEMON1').toUpperCase()}`;
  const referralLink = `https://signup.pency.app/?ref=${referralCode}`;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header matching image_b92365f4.png */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 uppercase tracking-wider">
          <IoGiftOutline className="w-4 h-4 text-emerald-700" />
          <span>PROGRAMA DE REFERIDOS</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
          ¡Recomienda Pency y gana <span className="text-[#1b4d3e]">1 mes gratis</span> de tu plan por cada referido!
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">
          Comparte tu código con otros comercios. Por cada referido que se suscriba a un plan igual o superior al tuyo, ganas 1 mes más de tu plan actual de regalo.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-4">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-8">
          {/* Benefits Card */}
          <div className="bg-[#eff7f3] border border-emerald-200/80 rounded-xl p-6 flex items-center gap-6 shadow-2xs">
            <div className="w-16 h-16 rounded-xl bg-[#1b4d3e] text-white flex items-center justify-center shrink-0 shadow-sm">
              <IoGiftOutline className="w-8 h-8" />
            </div>
            <div className="space-y-2 text-xs font-bold text-slate-800">
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e] stroke-[3]" />
                <span>Sin límite de invitaciones</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e] stroke-[3]" />
                <span>Ganan los dos: tú y tu referido</span>
              </div>
              <div className="flex items-center gap-2">
                <IoCheckmarkOutline className="w-4 h-4 text-[#1b4d3e] stroke-[3]" />
                <span>1 mes gratis de tu plan por cada referido</span>
              </div>
            </div>
          </div>

          {/* Cómo funciona */}
          <div className="space-y-6">
            <h3 className="text-base font-bold text-slate-900">
              ¿Cómo funciona?
            </h3>

            <div className="space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-sm shrink-0">
                  1
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900">
                    Comparte tu código
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Envía tu código o link de invitación a los comercios que quieras sumar a Pency.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-sm shrink-0">
                  2
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900">
                    Tu referido crea su tienda
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Tu referido se registra en Pency con tu código y activa su tienda online.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-8 h-8 rounded-full bg-[#1b4d3e] text-white font-bold flex items-center justify-center text-sm shrink-0">
                  3
                </div>
                <div>
                  <h4 className="font-bold text-xs text-slate-900">
                    Ganan los dos
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Cuando tu referido se suscribe a un plan igual o superior al tuyo, sumas 1 mes gratis de tu plan actual.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Dark Green Referral Card */}
        <div className="lg:col-span-5 bg-[#183f34] text-white rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">
              Tu código de referido
            </h3>
            <p className="text-xs text-emerald-100/90 leading-relaxed">
              Comparte este código o tu link de invitación. Lo usas tú, lo gana tu referido.
            </p>
          </div>

          {/* TU CÓDIGO */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-emerald-200 tracking-wider">
              TU CÓDIGO
            </span>
            <div className="flex items-center justify-between bg-white text-slate-900 px-4 py-3 rounded-xl shadow-xs">
              <span className="font-extrabold text-sm sm:text-base tracking-wider font-mono">
                {referralCode}
              </span>
              <button
                onClick={handleCopyCode}
                className="text-slate-500 hover:text-slate-900 p-1 cursor-pointer transition-colors"
                title="Copiar código"
              >
                {copiedCode ? <IoCheckmarkOutline className="w-5 h-5 text-emerald-600" /> : <IoCopyOutline className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* LINK DE INVITACIÓN */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-emerald-200 tracking-wider">
              LINK DE INVITACIÓN
            </span>
            <div className="flex items-center justify-between bg-white text-slate-900 px-4 py-3 rounded-xl shadow-xs">
              <span className="text-xs text-slate-800 truncate pr-2 font-mono">
                {referralLink}
              </span>
              <button
                onClick={handleCopyLink}
                className="text-slate-500 hover:text-slate-900 p-1 cursor-pointer shrink-0 transition-colors"
                title="Copiar link"
              >
                {copiedLink ? <IoCheckmarkOutline className="w-5 h-5 text-emerald-600" /> : <IoCopyOutline className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Share Buttons */}
          <div className="flex gap-3 pt-2">
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent('¡Regístrate en Lidini con mi código de regalo! ' + referralLink)}`}
              target="_blank"
              rel="noreferrer"
              className="flex-1 py-3 bg-[#133229] hover:bg-[#0e271f] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 border border-emerald-700/60 transition-colors"
            >
              <span>💬 WhatsApp</span>
            </a>

            <a
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralLink)}`}
              target="_blank"
              rel="noreferrer"
              className="flex-1 py-3 bg-[#1877f2] hover:bg-[#1565cf] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <span>f Facebook</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
