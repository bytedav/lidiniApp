import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChatbotTemplateDTO } from '../../services/chatbotService';
import { IoCloseOutline, IoTrashOutline } from '../../components/Icons';
import { EmojiPickerPopover } from './EmojiPickerPopover';
import { AnchoredPopover } from '../../components/AnchoredPopover';
import { Skeleton } from '../../components/Skeleton';

interface TemplatesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  templates: ChatbotTemplateDTO[];
  loading?: boolean;
  onCreateTemplate: (name: string, content: string) => Promise<boolean>;
  onDeleteTemplate: (templateId: string) => Promise<void>;
  onSelectTemplate: (content: string) => void;
}

export const TemplatesDrawer: React.FC<TemplatesDrawerProps> = ({
  isOpen,
  onClose,
  templates,
  loading = false,
  onCreateTemplate,
  onDeleteTemplate,
  onSelectTemplate,
}) => {
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setShowEmojiPicker(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showEmojiPicker) setShowEmojiPicker(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, showEmojiPicker]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanContent = content.trim();
    if (!cleanName || !cleanContent || saving) return;
    setSaving(true);
    try {
      const ok = await onCreateTemplate(cleanName, cleanContent);
      if (ok) {
        setName('');
        setContent('');
        setShowEmojiPicker(false);
      }
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="templates-drawer-title"
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/40 backdrop-blur-[1px] flex items-end md:items-stretch md:justify-end animate-fade-in"
    >
      <div
        onClick={(e) => {
          e.stopPropagation();
          if (showEmojiPicker) setShowEmojiPicker(false);
        }}
        className="w-full md:max-w-[440px] bg-white rounded-t-3xl md:rounded-none md:rounded-l-2xl shadow-2xl flex flex-col max-h-[90dvh] md:max-h-none md:h-full overflow-hidden"
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 id="templates-drawer-title" className="text-[17px] font-bold text-slate-900 leading-tight">
              Gestionar plantillas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aquí puedes gestionar las plantillas que has creado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar plantillas"
            className="p-1.5 -mr-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Tus plantillas */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2.5">Tus plantillas</h3>
            {loading ? (
              <div className="space-y-2 py-1">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="rounded-xl border border-slate-200/80 p-3 space-y-2">
                    <Skeleton className="w-28 h-3.5 rounded" />
                    <Skeleton className="w-full h-3 rounded" />
                    <Skeleton className="w-3/4 h-3 rounded" />
                  </div>
                ))}
              </div>
            ) : templates.length === 0 ? (
              <div className="py-10 text-center text-xs sm:text-sm text-slate-500">
                Crea una nueva plantilla para empezar
              </div>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-slate-200/90 bg-white hover:border-[#164e43]/40 hover:bg-[#f0fdf4]/40 p-3 transition-colors group flex items-start justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTemplate(tpl.content);
                        onClose();
                      }}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <p className="text-xs font-bold text-slate-900 truncate group-hover:text-[#164e43]">
                        {tpl.name}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-2 mt-0.5 whitespace-pre-wrap break-words">
                        {tpl.content}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteTemplate(tpl.id)}
                      title="Eliminar plantilla"
                      aria-label={`Eliminar plantilla ${tpl.name}`}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer transition-colors shrink-0"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Crear nueva plantilla</h3>
            <form onSubmit={handleCreate} className="space-y-3 relative">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nombre de la plantilla"
                maxLength={80}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 text-sm text-slate-900 placeholder-slate-400 outline-none transition-all"
              />

              <div className="relative">
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Contenido de la plantilla"
                  rows={4}
                  maxLength={2000}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 focus:border-[#164e43] focus:ring-2 focus:ring-[#164e43]/15 text-sm text-slate-900 placeholder-slate-400 outline-none resize-y transition-all"
                />
                <button
                  ref={emojiBtnRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowEmojiPicker((v) => !v);
                  }}
                  title="Insertar emoji"
                  aria-label="Insertar emoji"
                  className="absolute top-2.5 right-2.5 p-1 rounded-md text-slate-400 hover:text-[#164e43] hover:bg-[#ecfdf5] cursor-pointer transition-colors"
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M8.5 14.5a4 4 0 0 0 7 0" strokeLinecap="round" />
                    <circle cx="9.2" cy="10" r="1" fill="currentColor" stroke="none" />
                    <circle cx="14.8" cy="10" r="1" fill="currentColor" stroke="none" />
                  </svg>
                </button>

                <AnchoredPopover
                  open={showEmojiPicker}
                  anchorRef={emojiBtnRef}
                  onClose={() => setShowEmojiPicker(false)}
                  placement="top-end"
                  zIndex={10010}
                >
                  <EmojiPickerPopover
                    align="right"
                    onSelectEmoji={(emoji) => {
                      setContent((prev) => `${prev}${emoji}`);
                      setShowEmojiPicker(false);
                    }}
                  />
                </AnchoredPopover>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={!name.trim() || !content.trim() || saving}
                  className="px-4 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  {saving ? 'Creando...' : 'Crear plantilla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
