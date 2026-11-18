import React, { useState } from 'react';
import {
  IoChevronBackOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoGlobeOutline,
  IoHelpCircleOutline,
  IoLogoFacebook,
  IoLogoInstagram,
  IoLogoTiktok,
  IoSchoolOutline,
} from '../../components/Icons';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import { SaveSyncStatus, SellerPageHeader } from './SellerPageHeader';

interface TuNegocioViewProps {
  businessName: string;
  setBusinessName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  targetAudience: string;
  setTargetAudience: (v: string) => void;
  websiteUrl: string;
  setWebsiteUrl: (v: string) => void;
  instagramUser: string;
  setInstagramUser: (v: string) => void;
  tiktokUser: string;
  setTiktokUser: (v: string) => void;
  facebookPage: string;
  setFacebookPage: (v: string) => void;
  lastPublishedAt?: string;
  saveStatus: SaveSyncStatus;
  hasPendingChanges: boolean;
  onPublish: () => void | Promise<void>;
  settings: StoreSettings;
  productsCount?: number;
  onNavigateSubTab?: (tab: ConfiguracionSubTab) => void;
  markDirty: () => void;
}

const LEARNING_CARDS = [
  {
    id: 'identidad',
    title: 'Cómo describir tu tienda para que Maya venda mejor',
    duration: '1:45',
    summary:
      'Una descripción clara de tus productos, diferenciales y rango de precios permite a Maya responder dudas frecuentes con precisión desde el primer mensaje.',
  },
  {
    id: 'audiencia',
    title: 'Define a tu cliente ideal en "¿A quién le vendes?"',
    duration: '1:20',
    summary:
      'Indicar tu público objetivo (edad, ciudad, estilo o tipo de compra) ajusta automáticamente el tono de conversación y recomendaciones de Maya.',
  },
  {
    id: 'redes',
    title: 'Conecta tus redes sociales y sitio web',
    duration: '2:10',
    summary:
      'Cuando los clientes piden ver referencias, catálogos externos o perfiles verificados, Maya comparte tus enlaces oficiales sin inventar URLs.',
  },
];

export const TuNegocioView: React.FC<TuNegocioViewProps> = ({
  businessName,
  setBusinessName,
  description,
  setDescription,
  targetAudience,
  setTargetAudience,
  websiteUrl,
  setWebsiteUrl,
  instagramUser,
  setInstagramUser,
  tiktokUser,
  setTiktokUser,
  facebookPage,
  setFacebookPage,
  lastPublishedAt,
  saveStatus,
  hasPendingChanges,
  onPublish,
  settings,
  productsCount,
  onNavigateSubTab,
  markDirty,
}) => {
  const [socialOpen, setSocialOpen] = useState<boolean>(
    Boolean(websiteUrl || instagramUser || tiktokUser || facebookPage)
  );
  const [showProfileHelp, setShowProfileHelp] = useState(false);
  const [showDescHelp, setShowDescHelp] = useState(false);
  const [learningIndex, setLearningIndex] = useState(0);
  const [learningModalOpen, setLearningModalOpen] = useState(false);

  const activeLesson = LEARNING_CARDS[learningIndex] || LEARNING_CARDS[0];

  return (
    <div className="max-w-5xl mx-auto px-2 sm:px-6 py-3 sm:py-5 space-y-6">
      <SellerPageHeader
        title="Mi negocio"
        subtitle="Configura la identidad y las redes sociales de tu tienda."
        saveStatus={saveStatus}
        lastPublishedAt={lastPublishedAt}
        hasPendingChanges={hasPendingChanges}
        onPublish={onPublish}
        settings={settings}
        productsCount={productsCount}
        onNavigateSubTab={onNavigateSubTab}
      />

      {/* Perfil de la tienda */}
      <section className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 relative">
            <h2 className="text-[14.5px] font-semibold text-slate-900">Perfil de la tienda</h2>
            <button
              type="button"
              onClick={() => setShowProfileHelp((v) => !v)}
              aria-label="Ayuda sobre perfil de la tienda"
              className="text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
            >
              <IoHelpCircleOutline className="w-4 h-4" />
            </button>
            {showProfileHelp && (
              <div className="absolute left-0 top-7 z-30 w-72 sm:w-80 rounded-xl border border-slate-200 bg-white p-3 text-[12px] text-slate-600 shadow-lg">
                Maya utiliza esta información para presentarse, explicar qué vendes y dirigir clientes a tus canales oficiales.
              </div>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* Nombre de la tienda */}
          <div>
            <label className="block text-[13px] font-semibold text-slate-800 mb-1.5">
              Nombre de la tienda
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => {
                setBusinessName(e.target.value);
                markDirty();
              }}
              placeholder="Ej: Mi Tienda Perú"
              className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
            />
          </div>

          {/* Descripción */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5 relative">
              <div className="flex items-center gap-1.5">
                <label className="text-[13px] font-semibold text-slate-800">Descripción</label>
                <button
                  type="button"
                  onClick={() => setShowDescHelp((v) => !v)}
                  aria-label="Ayuda sobre descripción"
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <IoHelpCircleOutline className="w-4 h-4" />
                </button>
              </div>
              <span className="text-[12px] text-slate-400 tabular-nums">
                {description.length}/1500
              </span>
              {showDescHelp && (
                <div className="absolute left-0 top-6 z-30 w-72 rounded-xl border border-slate-200 bg-white p-3 text-[12px] text-slate-600 shadow-lg">
                  Describe tus productos principales, materiales, horarios o beneficios para que Maya responda con contexto real.
                </div>
              )}
            </div>
            <textarea
              value={description}
              onChange={(e) => {
                setDescription(e.target.value.slice(0, 1500));
                markDirty();
              }}
              maxLength={1500}
              rows={4}
              placeholder="Ej: Venta de zapatillas urbanas para hombres y mujeres con envíos a todo el Perú."
              className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all resize-y min-h-[104px]"
            />
          </div>

          {/* ¿A quién le vendes? */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-[13px] font-semibold text-slate-800">¿A quién le vendes?</label>
              <span className="text-[12px] text-slate-400 tabular-nums">
                {targetAudience.length}/400
              </span>
            </div>
            <textarea
              value={targetAudience}
              onChange={(e) => {
                setTargetAudience(e.target.value.slice(0, 400));
                markDirty();
              }}
              maxLength={400}
              rows={3}
              placeholder="Ej: Hombres y mujeres jóvenes en Lima y provincias."
              className="w-full rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all resize-y min-h-[88px]"
            />
          </div>

          {/* Redes sociales (Opcional) */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSocialOpen((v) => !v)}
              className="w-full flex items-center justify-between py-2 text-[13.5px] font-semibold text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <span>Redes sociales (Opcional)</span>
              {socialOpen ? (
                <IoChevronUpOutline className="w-4 h-4 text-slate-500" />
              ) : (
                <IoChevronDownOutline className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {socialOpen && (
              <div className="mt-1 divide-y divide-slate-100">
                {/* Sitio web */}
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-2 sm:gap-4">
                  <label className="sm:col-span-4 text-[13px] font-semibold text-slate-800">
                    Sitio web
                  </label>
                  <div className="sm:col-span-8 relative">
                    <IoGlobeOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={websiteUrl}
                      onChange={(e) => {
                        setWebsiteUrl(e.target.value);
                        markDirty();
                      }}
                      placeholder="https://misitioweb.com"
                      className="w-full rounded-xl border border-slate-200/90 bg-slate-50/60 focus:bg-white pl-10 pr-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
                    />
                  </div>
                </div>

                {/* Instagram */}
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-2 sm:gap-4">
                  <label className="sm:col-span-4 text-[13px] font-semibold text-slate-800">
                    Instagram
                  </label>
                  <div className="sm:col-span-8 relative">
                    <IoLogoInstagram className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={instagramUser}
                      onChange={(e) => {
                        setInstagramUser(e.target.value);
                        markDirty();
                      }}
                      placeholder="@minegocio"
                      className="w-full rounded-xl border border-slate-200/90 bg-slate-50/60 focus:bg-white pl-10 pr-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
                    />
                  </div>
                </div>

                {/* TikTok */}
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-2 sm:gap-4">
                  <label className="sm:col-span-4 text-[13px] font-semibold text-slate-800">
                    TikTok
                  </label>
                  <div className="sm:col-span-8 relative">
                    <IoLogoTiktok className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={tiktokUser}
                      onChange={(e) => {
                        setTiktokUser(e.target.value);
                        markDirty();
                      }}
                      placeholder="@minegocio"
                      className="w-full rounded-xl border border-slate-200/90 bg-slate-50/60 focus:bg-white pl-10 pr-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
                    />
                  </div>
                </div>

                {/* Facebook */}
                <div className="pt-3 grid grid-cols-1 sm:grid-cols-12 sm:items-center gap-2 sm:gap-4">
                  <label className="sm:col-span-4 text-[13px] font-semibold text-slate-800">
                    Facebook
                  </label>
                  <div className="sm:col-span-8 relative">
                    <IoLogoFacebook className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={facebookPage}
                      onChange={(e) => {
                        setFacebookPage(e.target.value);
                        markDirty();
                      }}
                      placeholder="https://facebook.com/minegocio"
                      className="w-full rounded-xl border border-slate-200/90 bg-slate-50/60 focus:bg-white pl-10 pr-3.5 py-2.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 transition-all"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Learning Section: APRENDE EN 3 MINUTOS */}
      <section className="pt-6 border-t border-slate-100">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-[#164e43]">
              <IoSchoolOutline className="w-3.5 h-3.5" />
              <span>Aprende en 3 minutos</span>
            </div>
            <h3 className="mt-1 text-[18px] sm:text-[20px] font-bold text-slate-900">
              Saca el máximo de tu vendedor
            </h3>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Videos cortos de esta sección. Se abren aquí mismo, sin salir de la página.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setLearningIndex((i) => (i - 1 + LEARNING_CARDS.length) % LEARNING_CARDS.length)
              }
              aria-label="Lección anterior"
              className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <IoChevronBackOutline className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLearningIndex((i) => (i + 1) % LEARNING_CARDS.length)}
              aria-label="Siguiente lección"
              className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-400 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <IoChevronForwardOutline className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLearningModalOpen(true)}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              <span>Ver todo</span>
              <IoChevronForwardOutline className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Modal de cápsulas rápidas (sin salir de la página) */}
      {learningModalOpen && (
        <div
          className="fixed inset-0 z-[160] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setLearningModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
                  <IoSchoolOutline className="w-3.5 h-3.5" />
                  Guía rápida de Maya
                </span>
                <h3 className="mt-1 text-lg font-bold text-slate-900">{activeLesson.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setLearningModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#ecfdf5] border border-[#bbf7d0] p-4 space-y-2">
              <div className="flex items-center justify-between text-[12px] font-semibold text-[#164e43]">
                <span>Cápsula #{learningIndex + 1}</span>
                <span>Duración: {activeLesson.duration} min</span>
              </div>
              <p className="text-[13.5px] text-slate-700 leading-relaxed">{activeLesson.summary}</p>
            </div>

            <div className="space-y-1.5">
              {LEARNING_CARDS.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setLearningIndex(idx)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-[13px] flex items-center justify-between transition-colors cursor-pointer ${
                    idx === learningIndex
                      ? 'border-[#164e43] bg-[#ecfdf5]/60 text-[#164e43] font-semibold'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="truncate pr-2">{card.title}</span>
                  <span className="text-[11.5px] opacity-75 shrink-0">{card.duration}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
