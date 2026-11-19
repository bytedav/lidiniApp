import React, { useEffect, useState } from 'react';
import { StoreSettings } from '../types';
import {
  IoAddOutline,
  IoCheckmarkCircle,
  IoCloseOutline,
  IoInformationCircleOutline,
  IoLogoInstagram,
  IoLogoTiktok,
  IoTrashOutline,
} from '../components/Icons';
import { notifyAction } from '../components/ActionToast';
import {
  CommentReplyRule,
  CommentsModuleConfig,
  loadWorkspaceConfig,
  saveWorkspaceConfigSection,
} from '../services/workspaceConfigService';

interface ComentariosViewProps {
  settings: StoreSettings;
}

const InstagramBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <div
    className={`${className} rounded-xl flex items-center justify-center text-white shadow-2xs shrink-0`}
    style={{
      background:
        'radial-gradient(circle at 30% 107%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285aeb 90%)',
    }}
  >
    <IoLogoInstagram className="w-6 h-6" />
  </div>
);

const TiktokBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <div
    className={`${className} rounded-xl bg-slate-950 text-white flex items-center justify-center shadow-2xs shrink-0`}
  >
    <IoLogoTiktok className="w-5 h-5" />
  </div>
);

export const ComentariosView: React.FC<ComentariosViewProps> = ({ settings }) => {
  const slug = settings.username;
  const [config, setConfig] = useState<CommentsModuleConfig>(() => loadWorkspaceConfig(slug).comments);
  const [infoOpen, setInfoOpen] = useState(false);
  const [connectModal, setConnectModal] = useState<'instagram' | 'tiktok' | null>(null);
  const [handleInput, setHandleInput] = useState('');
  const [newKeyword, setNewKeyword] = useState('');
  const [newPublicReply, setNewPublicReply] = useState('');
  const [newDmMessage, setNewDmMessage] = useState('');

  useEffect(() => {
    setConfig(loadWorkspaceConfig(slug).comments);
  }, [slug]);

  const updateConfig = (patch: Partial<CommentsModuleConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    saveWorkspaceConfigSection(slug, 'comments', next);
  };

  const hasAnyConnected = config.instagramConnected || config.tiktokConnected;

  const openConnect = (network: 'instagram' | 'tiktok') => {
    setHandleInput(
      network === 'instagram'
        ? config.instagramHandle || settings.instagramUser || `@${slug || 'mitienda'}`
        : config.tiktokHandle || settings.tiktokUser || `@${slug || 'mitienda'}`
    );
    setConnectModal(network);
  };

  const confirmConnect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectModal) return;
    const raw = handleInput.trim() || `@${slug || 'mitienda'}`;
    const formatted = raw.startsWith('@') ? raw : `@${raw}`;
    if (connectModal === 'instagram') {
      updateConfig({ instagramConnected: true, instagramHandle: formatted });
      notifyAction(`Instagram ${formatted} conectado a Comentarios`, 'success');
    } else {
      updateConfig({ tiktokConnected: true, tiktokHandle: formatted });
      notifyAction(`TikTok ${formatted} conectado a Comentarios`, 'success');
    }
    setConnectModal(null);
  };

  const addRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyword.trim() || !newPublicReply.trim()) {
      notifyAction('Completa la palabra clave y la respuesta pública', 'error');
      return;
    }
    const nextRule: CommentReplyRule = {
      id: `rule-${Date.now()}`,
      keyword: newKeyword.trim(),
      publicReply: newPublicReply.trim(),
      dmMessage: newDmMessage.trim() || '¡Hola! Te escribimos al interno con todos los detalles.',
      active: true,
    };
    updateConfig({ rules: [nextRule, ...config.rules] });
    setNewKeyword('');
    setNewPublicReply('');
    setNewDmMessage('');
    notifyAction('Regla de comentarios creada', 'success');
  };

  return (
    <div className="w-full max-w-[920px] mx-auto px-3.5 sm:px-6 pt-4 pb-16 space-y-6">
      {/* Header */}
      <div className="relative flex items-center gap-2.5">
        <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900">
          Comentarios
        </h1>
        <button
          type="button"
          onClick={() => setInfoOpen((v) => !v)}
          aria-label="Información sobre Comentarios"
          className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <IoInformationCircleOutline className="w-5 h-5" />
        </button>

        {infoOpen && (
          <div className="absolute top-full left-0 mt-2 z-30 w-80 max-w-[calc(100vw-32px)] bg-white rounded-2xl border border-slate-200 shadow-xl p-4 text-[13px] text-slate-600 space-y-1.5 animate-scale-in">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Respuestas automáticas en posts</span>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <IoCloseOutline className="w-4 h-4" />
              </button>
            </div>
            <p className="leading-relaxed">
              Maya detecta comentarios en tus reels y publicaciones, responde en público y envía un DM automático para cerrar la venta.
            </p>
          </div>
        )}
      </div>

      {/* Connected Channels Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100 overflow-hidden shadow-2xs">
        {/* Instagram Row */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <InstagramBadgeIcon className="w-10 h-10" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-slate-900">Instagram</span>
                {config.instagramConnected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                    <IoCheckmarkCircle className="w-3.5 h-3.5" />
                    <span>{config.instagramHandle}</span>
                  </span>
                )}
              </div>
              {config.instagramConnected && (
                <p className="text-[12px] text-slate-500 mt-0.5">
                  Respondiendo comentarios en posts y reels
                </p>
              )}
            </div>
          </div>

          {config.instagramConnected ? (
            <button
              type="button"
              onClick={() => {
                updateConfig({ instagramConnected: false });
                notifyAction('Instagram desconectado de Comentarios', 'info');
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[13px] font-semibold text-slate-700 transition-colors cursor-pointer shrink-0"
            >
              Desconectar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openConnect('instagram')}
              className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer shrink-0"
            >
              Conectar
            </button>
          )}
        </div>

        {/* TikTok Row */}
        <div className="px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <TiktokBadgeIcon className="w-10 h-10" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-slate-900">TikTok</span>
                {config.tiktokConnected && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                    <IoCheckmarkCircle className="w-3.5 h-3.5" />
                    <span>{config.tiktokHandle}</span>
                  </span>
                )}
              </div>
              {config.tiktokConnected && (
                <p className="text-[12px] text-slate-500 mt-0.5">
                  Respondiendo comentarios en videos de TikTok
                </p>
              )}
            </div>
          </div>

          {config.tiktokConnected ? (
            <button
              type="button"
              onClick={() => {
                updateConfig({ tiktokConnected: false });
                notifyAction('TikTok desconectado de Comentarios', 'info');
              }}
              className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[13px] font-semibold text-slate-700 transition-colors cursor-pointer shrink-0"
            >
              Desconectar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openConnect('tiktok')}
              className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[13px] font-semibold text-slate-800 transition-colors cursor-pointer shrink-0"
            >
              Conectar
            </button>
          )}
        </div>
      </div>

      {/* Rules / Locked Overlay Section */}
      <div className="relative">
        <div
          className={`space-y-6 transition-all ${
            !hasAnyConnected ? 'blur-[6px] opacity-60 pointer-events-none select-none' : ''
          }`}
        >
          {/* Responde por publicación */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">Responde por publicación</h2>
                <p className="text-[13px] text-slate-500">
                  Elige una publicación y define qué comentario responderá automáticamente e iniciará un chat.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateConfig({ autoReplyEnabled: !config.autoReplyEnabled })
                }
                className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                  config.autoReplyEnabled
                    ? 'bg-[#ecfdf5] text-[#164e43] border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {config.autoReplyEnabled ? 'Activo' : 'Pausado'}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/85 p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-800 mb-1.5">
                    Respuesta pública por defecto
                  </label>
                  <input
                    type="text"
                    value={config.defaultPublicReply}
                    onChange={(e) => updateConfig({ defaultPublicReply: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13px]"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div>
                    <p className="text-[13px] font-semibold text-slate-900">
                      Enviar mensaje directo (DM) al responder
                    </p>
                    <p className="text-[12px] text-slate-500">
                      Inicia la conversación privada con el cliente al instante.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateConfig({ sendDmOnComment: !config.sendDmOnComment })}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                      config.sendDmOnComment ? 'bg-[#164e43]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        config.sendDmOnComment ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Reglas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[16px] font-bold text-slate-900">Reglas</h2>
                <p className="text-[13px] text-slate-500">
                  Palabras clave que activan una respuesta automática en cualquier post o reel.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/85 divide-y divide-slate-100">
              {config.rules.map((rule) => (
                <div key={rule.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                        Si comentan: {rule.keyword}
                      </span>
                    </div>
                    <p className="text-[13.5px] font-medium text-slate-900">
                      Respuesta pública: {rule.publicReply}
                    </p>
                    <p className="text-[12.5px] text-slate-500">DM automático: {rule.dmMessage}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({
                          rules: config.rules.map((r) =>
                            r.id === rule.id ? { ...r, active: !r.active } : r
                          ),
                        })
                      }
                      className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                        rule.active ? 'bg-[#164e43]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          rule.active ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({ rules: config.rules.filter((r) => r.id !== rule.id) })
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Quick add rule */}
              <form onSubmit={addRule} className="p-4 bg-slate-50/60 space-y-3">
                <p className="text-[12.5px] font-bold text-slate-700">Agregar nueva regla</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={newKeyword}
                    onChange={(e) => setNewKeyword(e.target.value)}
                    placeholder="Palabras clave (ej: precio, talla)"
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                  />
                  <input
                    type="text"
                    value={newPublicReply}
                    onChange={(e) => setNewPublicReply(e.target.value)}
                    placeholder="Respuesta en comentario..."
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newDmMessage}
                      onChange={(e) => setNewDmMessage(e.target.value)}
                      placeholder="Mensaje al DM (opcional)"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-slate-200 focus:border-[#164e43] outline-none text-[13px]"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <IoAddOutline className="w-4 h-4" />
                      <span>Sumar</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>

        {/* Center Connect Overlay when neither Instagram nor TikTok is connected */}
        {!hasAnyConnected && (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="w-full max-w-[330px] bg-white rounded-2xl border border-slate-200/80 shadow-xl p-7 text-center space-y-4">
              <div className="flex justify-center">
                <InstagramBadgeIcon className="w-11 h-11" />
              </div>
              <p className="text-[15.5px] font-bold text-slate-900 leading-snug">
                Conecta tu Instagram para responder comentarios
              </p>
              <button
                type="button"
                onClick={() => openConnect('instagram')}
                className="px-5 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold transition-colors cursor-pointer"
              >
                Conectar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Connect Channel Modal */}
      {connectModal && (
        <div
          className="fixed inset-0 z-[150] bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setConnectModal(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {connectModal === 'instagram' ? (
                  <InstagramBadgeIcon className="w-9 h-9" />
                ) : (
                  <TiktokBadgeIcon className="w-9 h-9" />
                )}
                <h3 className="text-[16px] font-bold text-slate-900">
                  Conectar {connectModal === 'instagram' ? 'Instagram' : 'TikTok'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConnectModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <IoCloseOutline className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={confirmConnect} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">
                  Cuenta oficial (@usuario)
                </label>
                <input
                  type="text"
                  value={handleInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  placeholder="@mitienda"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#164e43] outline-none text-[13.5px]"
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConnectModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Conectar cuenta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
