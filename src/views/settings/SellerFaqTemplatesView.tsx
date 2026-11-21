import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  CustomFaqItem,
  FaqCategory,
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';
import { simulateChatbotApi } from '../../services/chatbotService';
import { formatPublishedLabel } from './SellerPageHeader';
import { getCurrencySymbol } from '../orders/orderHelpers';
import { notifyAction } from '../../components/ActionToast';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCreateOutline,
  IoLockClosedOutline,
  IoOpenOutline,
  IoSchoolOutline,
  IoSearchOutline,
  IoSparklesOutline,
  IoTrashOutline,
} from '../../components/Icons';

interface SellerFaqViewProps {
  settings: StoreSettings;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

const FAQ_CATEGORIES: FaqCategory[] = [
  'Productos',
  'Horarios',
  'Envíos',
  'Pagos',
  'Devoluciones',
  'Otros',
];

interface AutoShippingFaq {
  id: string;
  question: string;
  answer: string;
}

export const SellerFaqView: React.FC<SellerFaqViewProps> = ({ settings, onNavigateSubTab }) => {
  const [faqs, setFaqs] = useState<CustomFaqItem[]>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).faqs
  );
  const [sellerName, setSellerName] = useState<string>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).personality.sellerName || 'Maya'
  );
  const [lastPublishedAt, setLastPublishedAt] = useState<string | undefined>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).sellerOverview.lastPublishedAt || settings.lastPublishedAt
  );
  const [hasUnpublishedDraft, setHasUnpublishedDraft] = useState<boolean>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).sellerOverview.hasUnpublishedDraft
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<FaqCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [shippingGroupExpanded, setShippingGroupExpanded] = useState(true);
  const [inspectAutoFaq, setInspectAutoFaq] = useState<AutoShippingFaq | null>(null);
  const [autoAiTestLoading, setAutoAiTestLoading] = useState(false);
  const [autoAiTestReply, setAutoAiTestReply] = useState<string | null>(null);
  const [autoAiTestError, setAutoAiTestError] = useState<string | null>(null);

  const [editingModalFaq, setEditingModalFaq] = useState<CustomFaqItem | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formQuestion, setFormQuestion] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formCategory, setFormCategory] = useState<FaqCategory>('Otros');
  const [formMediaLabel, setFormMediaLabel] = useState('');
  const [formMediaUrl, setFormMediaUrl] = useState('');
  const [modalAiTestLoading, setModalAiTestLoading] = useState(false);
  const [modalAiTestReply, setModalAiTestReply] = useState<string | null>(null);
  const [modalAiTestError, setModalAiTestError] = useState<string | null>(null);

  const [isPublishingFaq, setIsPublishingFaq] = useState(false);

  useEffect(() => {
    const sync = () => {
      const ws = loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      });
      setFaqs(ws.faqs);
      setSellerName(ws.personality.sellerName || 'Maya');
      setLastPublishedAt(ws.sellerOverview.lastPublishedAt || settings.lastPublishedAt);
      setHasUnpublishedDraft(Boolean(ws.sellerOverview.hasUnpublishedDraft));
    };
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [
    settings.username,
    settings.businessName,
    settings.email,
    settings.whatsappNumber,
    settings.country,
    settings.lastPublishedAt,
  ]);

  const persistFaqs = (next: CustomFaqItem[]) => {
    setFaqs(next);
    saveWorkspaceConfigSection(settings.username, 'faqs', next);
    markSellerDraftDirty(settings.username, true);
    setHasUnpublishedDraft(true);
  };

  const handlePublishFaqs = async () => {
    if (isPublishingFaq) return;
    setIsPublishingFaq(true);
    try {
      const ts = new Date().toISOString();
      await publishAgentSnapshot(settings.username, ts, settings.id);
      setLastPublishedAt(ts);
      setHasUnpublishedDraft(false);
      notifyAction('Preguntas frecuentes publicadas para tu vendedor IA', 'success');
    } finally {
      setIsPublishingFaq(false);
    }
  };

  const runLiveFaqAiTest = async (
    questionText: string,
    draftFaqsOverride: CustomFaqItem[],
    target: 'auto' | 'modal'
  ) => {
    const cleanQ = questionText.trim();
    if (!cleanQ) return;
    const ws = loadWorkspaceConfig(settings.username);
    if (target === 'auto') {
      setAutoAiTestLoading(true);
      setAutoAiTestReply(null);
      setAutoAiTestError(null);
    } else {
      setModalAiTestLoading(true);
      setModalAiTestReply(null);
      setModalAiTestError(null);
    }
    try {
      const res = await simulateChatbotApi(
        {
          message: cleanQ,
          mode: 'borrador',
          draftOverride: {
            personality: ws.personality,
            messages: ws.messages,
            flows: ws.flows,
            faqs: draftFaqsOverride,
          },
        },
        settings.username,
        settings.id
      );
      if (!res.success) {
        const errMsg = res.error || 'No se pudo obtener respuesta real de la IA.';
        if (target === 'auto') setAutoAiTestError(errMsg);
        else setModalAiTestError(errMsg);
      } else {
        const reply = (res.replyText || '').trim();
        if (!reply) {
          const emptyMsg =
            'El vendedor IA derivaría o no respondería automáticamente esta consulta según la configuración actual.';
          if (target === 'auto') setAutoAiTestError(emptyMsg);
          else setModalAiTestError(emptyMsg);
        } else {
          if (target === 'auto') setAutoAiTestReply(reply);
          else setModalAiTestReply(reply);
        }
      }
    } finally {
      if (target === 'auto') setAutoAiTestLoading(false);
      else setModalAiTestLoading(false);
    }
  };

  // Auto-generated shipping FAQ reference list strictly derived from real active shippingZones
  const activeShippingZones = useMemo(
    () => (settings.shippingZones || []).filter((z) => z.isActive),
    [settings.shippingZones]
  );

  const autoShippingFaqs = useMemo<AutoShippingFaq[]>(() => {
    const zones = activeShippingZones;
    if (zones.length === 0) return [];
    const curSym = getCurrencySymbol(settings.currency);

    const items: AutoShippingFaq[] = [
      {
        id: 'auto-hacen-envios',
        question: '¿Hacen envíos?',
        answer: `Sí, hacemos envíos a ${zones.map((z) => z.name).join(' y ')}.${
          settings.minOrder?.delivery
            ? ` Pedido mínimo para envío: ${curSym} ${settings.minOrder.delivery}.`
            : ''
        }`,
      },
    ];

    zones.forEach((zone) => {
      const deliveryMethods = zone.deliveryTypes || [];
      if (deliveryMethods.length > 0) {
        const methodSummaries = deliveryMethods.map((dt) => {
          const methodLabel =
            dt.template === 'motorizado'
              ? 'Motorizado'
              : dt.template === 'olva'
                ? 'Olva Courier'
                : dt.template === 'recojo_tienda'
                  ? 'Retiro en tienda'
                  : dt.customName || 'Courier';

          const costText =
            dt.costMode === 'gratis'
              ? 'gratis'
              : dt.costMode === 'fijo' && dt.fixedCost != null
                ? `${curSym} ${dt.fixedCost}`
                : dt.costMode === 'rango' && dt.minCost != null
                  ? dt.maxCost != null
                    ? `${curSym} ${dt.minCost} - ${curSym} ${dt.maxCost}`
                    : `desde ${curSym} ${dt.minCost}`
                  : 'a coordinar según destino';

          const promiseText =
            dt.deliverySchedules?.[0]?.promise
              ? ` (${dt.deliverySchedules[0].promise})`
              : dt.pickupPromiseText
                ? ` (${dt.pickupPromiseText})`
                : '';

          const extras: string[] = [];
          if (dt.freeShippingFrom) extras.push(`gratis desde ${curSym} ${dt.freeShippingFrom}`);
          if (dt.paymentOnDelivery) extras.push('acepta pago contra entrega');
          if (dt.pickupAddress) extras.push(`punto: ${dt.pickupPointName || ''} ${dt.pickupAddress}`.trim());

          return `${methodLabel}: ${costText}${promiseText}${extras.length ? ` · ${extras.join(', ')}` : ''}`;
        });

        items.push({
          id: `auto-cost-${zone.id}`,
          question: `¿Cuánto cuesta y qué modalidades hay para ${zone.name}?`,
          answer: `Para ${zone.name}: ${methodSummaries.join(' | ')}.`,
        });
      }

      if (zone.regions.length > 0) {
        items.push({
          id: `auto-cov-${zone.id}`,
          question: `¿Cuál es la cobertura en ${zone.name}?`,
          answer: `Cobertura configurada para ${zone.name}: ${zone.regions.slice(0, 10).join(', ')}${
            zone.regions.length > 10 ? ` (+${zone.regions.length - 10} más)` : ''
          }.`,
        });
      }

      const uniqueRequiredFields = Array.from(
        new Set(deliveryMethods.flatMap((dt) => dt.requiredFields || []))
      );
      if (uniqueRequiredFields.length > 0) {
        const mapLabel: Record<string, string> = {
          nombre: 'Nombre completo',
          telefono: 'Teléfono',
          correo: 'Correo',
          dni: 'DNI',
          direccion: 'Dirección exacta',
          ciudad_departamento: 'Ciudad / departamento',
          ubicacion: 'Ubicación',
          agencia_recojo: 'Agencia de recojo',
        };
        items.push({
          id: `auto-data-${zone.id}`,
          question: `¿Qué datos necesitan para el envío a ${zone.name}?`,
          answer: `Campos configurados para ${zone.name}: ${uniqueRequiredFields
            .map((f) => mapLabel[f] || f)
            .join(', ')}.`,
        });
      }
    });

    return items;
  }, [activeShippingZones, settings.currency, settings.minOrder?.delivery]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const matchesCategory = (cat: FaqCategory) =>
    selectedCategories.length === 0 || selectedCategories.includes(cat);

  const filteredAutoFaqs = useMemo(() => {
    if (!matchesCategory('Envíos') || statusFilter === 'inactive') return [];
    if (!normalizedSearch) return autoShippingFaqs;
    return autoShippingFaqs.filter(
      (f) =>
        f.question.toLowerCase().includes(normalizedSearch) ||
        f.answer.toLowerCase().includes(normalizedSearch)
    );
  }, [autoShippingFaqs, selectedCategories, statusFilter, normalizedSearch]);

  const filteredCustomFaqs = useMemo(() => {
    return faqs.filter((f) => {
      if (!matchesCategory(f.category)) return false;
      if (statusFilter === 'active' && !f.isActive) return false;
      if (statusFilter === 'inactive' && f.isActive) return false;
      if (
        normalizedSearch &&
        !f.question.toLowerCase().includes(normalizedSearch) &&
        !f.answer.toLowerCase().includes(normalizedSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [faqs, selectedCategories, statusFilter, normalizedSearch]);

  const totalVisible = filteredAutoFaqs.length + filteredCustomFaqs.length;

  const openAddModal = () => {
    setEditingModalFaq(null);
    setFormQuestion('');
    setFormAnswer('');
    setFormCategory('Otros');
    setFormMediaLabel('');
    setFormMediaUrl('');
    setModalAiTestReply(null);
    setModalAiTestError(null);
    setIsAddModalOpen(true);
  };

  const openEditModal = (item: CustomFaqItem) => {
    setEditingModalFaq(item);
    setFormQuestion(item.question);
    setFormAnswer(item.answer);
    setFormCategory(item.category);
    setFormMediaLabel(item.mediaLabel || '');
    setFormMediaUrl(item.mediaUrl || '');
    setModalAiTestReply(null);
    setModalAiTestError(null);
    setIsAddModalOpen(true);
  };

  const handleSaveFaq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formQuestion.trim() || !formAnswer.trim()) return;
    const cleanMediaLabel = formMediaLabel.trim() || undefined;
    const cleanMediaUrl = formMediaUrl.trim() || undefined;
    if (editingModalFaq) {
      persistFaqs(
        faqs.map((f) =>
          f.id === editingModalFaq.id
            ? {
                ...f,
                question: formQuestion.trim(),
                answer: formAnswer.trim(),
                category: formCategory,
                mediaLabel: cleanMediaLabel,
                mediaUrl: cleanMediaUrl,
                updatedAt: 'Ahora',
              }
            : f
        )
      );
      notifyAction('Instrucción actualizada', 'success');
    } else {
      persistFaqs([
        {
          id: `faq-${Date.now()}`,
          question: formQuestion.trim(),
          answer: formAnswer.trim(),
          category: formCategory,
          mediaLabel: cleanMediaLabel,
          mediaUrl: cleanMediaUrl,
          isActive: true,
          updatedAt: 'Ahora',
        },
        ...faqs,
      ]);
      notifyAction('Instrucción agregada', 'success');
    }
    setIsAddModalOpen(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-slate-900">
            Preguntas frecuentes
          </h1>
          <p className="text-[13.5px] text-slate-500 mt-1">
            Instrucciones y respuestas verificadas que {sellerName} prioriza al atender por chat.
          </p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {hasUnpublishedDraft && (
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[12px] font-medium">
                Cambios pendientes
              </span>
            )}
            <button
              type="button"
              disabled={isPublishingFaq}
              onClick={() => void handlePublishFaqs()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-[#164e43]/30 bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#164e43] text-[13px] font-semibold cursor-pointer disabled:opacity-60"
            >
              <span>{isPublishingFaq ? 'Publicando...' : 'Publicar al vendedor'}</span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold shadow-2xs cursor-pointer"
            >
              <IoAddOutline className="w-4 h-4" />
              <span>Agregar instrucción</span>
            </button>
          </div>
          <p className="text-[11.5px] text-slate-400">
            Última publicación: {formatPublishedLabel(lastPublishedAt)}
          </p>
        </div>
      </div>

      {activeShippingZones.length === 0 && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] text-amber-900">
            Aún no tienes zonas de envío activas. Configura tus modalidades en Envíos y plazos para que {sellerName} responda costos y cobertura real.
          </p>
          <button
            type="button"
            onClick={() => onNavigateSubTab('envios-plazos')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-[12px] font-semibold text-amber-900 cursor-pointer shrink-0"
          >
            <span>Configurar envíos</span>
            <IoOpenOutline className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar instrucciones..."
          className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13.5px] text-slate-900 outline-none focus:border-[#164e43]"
        />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 relative">
        <span className="text-[13px] text-slate-500 font-medium">Filtros:</span>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setCategoryMenuOpen((v) => !v);
              setStatusMenuOpen(false);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[13px] font-medium cursor-pointer ${
              selectedCategories.length > 0
                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>
              Categorías{selectedCategories.length > 0 ? ` (${selectedCategories.length})` : ''}
            </span>
            <IoChevronDownOutline className="w-3.5 h-3.5" />
          </button>

          {categoryMenuOpen && (
            <div className="absolute left-0 top-10 z-20 w-52 rounded-2xl border border-slate-200 bg-white shadow-xl p-2 space-y-1">
              {FAQ_CATEGORIES.map((cat) => {
                const checked = selectedCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl hover:bg-slate-50 text-[13px] text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCategories((prev) =>
                          prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                        )
                      }
                      className="accent-[#164e43] w-4 h-4 rounded"
                    />
                    <span>{cat}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setStatusMenuOpen((v) => !v);
              setCategoryMenuOpen(false);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[13px] font-medium cursor-pointer ${
              statusFilter !== 'all'
                ? 'border-[#164e43] bg-[#ecfdf5] text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>
              Estado{statusFilter === 'active' ? ': Activo' : statusFilter === 'inactive' ? ': Inactivo' : ''}
            </span>
            <IoChevronDownOutline className="w-3.5 h-3.5" />
          </button>

          {statusMenuOpen && (
            <div className="absolute left-0 top-10 z-20 w-44 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-0.5">
              {(
                [
                  ['all', 'Todos'],
                  ['active', 'Activo'],
                  ['inactive', 'Inactivo'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(id);
                    setStatusMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-xl text-[13px] cursor-pointer ${
                    statusFilter === id
                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {(selectedCategories.length > 0 || statusFilter !== 'all' || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              setSelectedCategories([]);
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="text-[12.5px] font-semibold text-[#164e43] hover:underline cursor-pointer ml-1"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {/* Table or Empty State */}
      {totalVisible === 0 ? (
        <div className="py-10 text-left text-[13.5px] text-slate-500 border-b border-slate-200">
          No hay preguntas que coincidan con el filtro.
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12px] font-semibold text-slate-600">
                  <th className="py-3 px-4 w-12"></th>
                  <th className="py-3 px-4">Preguntas frecuentes</th>
                  <th className="py-3 px-4">Multimedia</th>
                  <th className="py-3 px-4">Categoría</th>
                  <th className="py-3 px-4 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {/* Group: Envíos y cobertura (Automáticas) */}
                {filteredAutoFaqs.length > 0 && (
                  <>
                    <tr className="bg-white">
                      <td className="py-3.5 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => setShippingGroupExpanded((v) => !v)}
                          className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          {shippingGroupExpanded ? (
                            <IoChevronDownOutline className="w-4 h-4" />
                          ) : (
                            <IoChevronForwardOutline className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">Envíos y cobertura</span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-semibold">
                            <IoSparklesOutline className="w-3 h-3" />
                            <span>Automáticas</span>
                          </span>
                        </div>
                        <p className="text-[12px] text-slate-500 mt-0.5">
                          {filteredAutoFaqs.length} preguntas · El vendedor las arma con tus zonas, costos y datos de entrega.
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-400">—</td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-medium">
                          Envíos
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigateSubTab('envios-plazos')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] text-[12.5px] font-semibold text-slate-800 cursor-pointer"
                        >
                          <span>Editar en Envíos y plazos</span>
                          <IoOpenOutline className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>

                    {shippingGroupExpanded &&
                      filteredAutoFaqs.map((item) => (
                        <tr
                          key={item.id}
                          onClick={() => {
                            setInspectAutoFaq(item);
                            setAutoAiTestReply(null);
                            setAutoAiTestError(null);
                          }}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-4" />
                          <td className="py-3 px-4 pl-6">
                            <div className="flex items-start gap-2">
                              <IoLockClosedOutline className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-semibold text-slate-900">{item.question}</p>
                                <p className="text-[12px] text-slate-500 line-clamp-1 mt-0.5">
                                  {item.answer}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-400">—</td>
                          <td className="py-3 px-4">
                            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-medium">
                              Envíos
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#ecfdf5] text-[#164e43] text-[12px] font-semibold">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                              <span>Activo</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                  </>
                )}

                {/* User Custom FAQs */}
                {filteredCustomFaqs.map((faq) => (
                  <tr key={faq.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => openEditModal(faq)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#164e43] cursor-pointer"
                        title="Editar pregunta"
                      >
                        <IoCreateOutline className="w-4 h-4" />
                      </button>
                    </td>
                    <td className="py-3.5 px-4 cursor-pointer" onClick={() => openEditModal(faq)}>
                      <p className="font-semibold text-slate-900">{faq.question}</p>
                      <p className="text-[12px] text-slate-500 line-clamp-1 mt-0.5">{faq.answer}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {faq.mediaUrl ? (
                        <a
                          href={faq.mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#164e43] hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span>{faq.mediaLabel || 'Enlace adjunto'}</span>
                          <IoOpenOutline className="w-3 h-3" />
                        </a>
                      ) : (
                        faq.mediaLabel || '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-medium">
                        {faq.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            persistFaqs(
                              faqs.map((f) => (f.id === faq.id ? { ...f, isActive: !f.isActive } : f))
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold cursor-pointer ${
                            faq.isActive
                              ? 'bg-[#ecfdf5] text-[#164e43]'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              faq.isActive ? 'bg-[#10b981]' : 'bg-slate-400'
                            }`}
                          />
                          <span>{faq.isActive ? 'Activo' : 'Inactivo'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            persistFaqs(faqs.filter((f) => f.id !== faq.id))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <IoTrashOutline className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {/* Summary row */}
                <tr className="bg-slate-50/40">
                  <td colSpan={5} className="py-3 px-4 text-[13px] font-medium text-slate-700">
                    Total de preguntas frecuentes{' '}
                    <span className="ml-1 inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[12px] font-bold">
                      {totalVisible}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Aprende en 3 minutos footer */}
      <div className="pt-4 border-t border-slate-200/80 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#164e43]">
              <IoSchoolOutline className="w-4 h-4" />
              <span>APRENDE EN 3 MINUTOS</span>
            </p>
            <h3 className="text-[17px] font-bold text-slate-900 mt-0.5">
              Saca el máximo de tu vendedor
            </h3>
            <p className="text-[12.5px] text-slate-500">
              Guías rápidas de esta sección para mejorar respuestas y cierres por chat.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            {
              title: `Cómo responde ${sellerName} los envíos`,
              desc: 'Sincroniza tus zonas y plazos para que nunca cotice tarifas desactualizadas.',
              action: () => onNavigateSubTab('envios-plazos'),
            },
            {
              title: 'Buenas prácticas de instrucciones',
              desc: 'Redacta respuestas directas sobre garantía, devoluciones y tallas.',
              action: openAddModal,
            },
            {
              title: 'Prueba tu flujo en vivo',
              desc: 'Valida cómo responde tu vendedor en el simulador de chat.',
              action: () => onNavigateSubTab('agente-flujos'),
            },
          ].map((card, i) => (
            <button
              key={i}
              type="button"
              onClick={card.action}
              className="text-left rounded-2xl border border-slate-200/90 bg-white hover:border-[#164e43] p-4 transition-colors cursor-pointer space-y-1.5"
            >
              <span className="inline-flex px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
                Guía práctica
              </span>
              <p className="text-[13.5px] font-bold text-slate-900">{card.title}</p>
              <p className="text-[12px] text-slate-500 leading-snug">{card.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Auto Shipping FAQ Inspect Modal */}
      {inspectAutoFaq &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setInspectAutoFaq(null)}
          >
            <div
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in max-h-[88dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <h3 className="text-[18px] font-bold text-slate-900">{inspectAutoFaq.question}</h3>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Sincronizada desde Envíos y plazos
                </p>
              </div>

              <div className="rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] p-4 space-y-2.5">
                <p className="text-[13.5px] font-bold text-slate-900">
                  ✨ Conectada con tu base de datos de envíos
                </p>
                <p className="text-[12.5px] text-slate-600 leading-snug">
                  {sellerName} responde usando tus zonas, modalidades, costos y plazos configurados en Envíos y plazos, aplicando tu Personalidad.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={autoAiTestLoading}
                    onClick={() => void runLiveFaqAiTest(inspectAutoFaq.question, faqs, 'auto')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <IoSparklesOutline className="w-3.5 h-3.5" />
                    <span>{autoAiTestLoading ? 'Consultando IA...' : 'Probar respuesta real con IA'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectAutoFaq(null);
                      onNavigateSubTab('envios-plazos');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    <span>Editar en Envíos y plazos</span>
                    <IoOpenOutline className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {(autoAiTestReply || autoAiTestError) && (
                <div
                  className={`rounded-xl border p-3.5 text-[12.5px] leading-relaxed ${
                    autoAiTestError
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-[#ecfdf5]/70 border-[#bbf7d0] text-slate-800'
                  }`}
                >
                  <p className="font-semibold mb-1">
                    {autoAiTestError ? 'Resultado IA:' : `Respuesta en vivo de ${sellerName}:`}
                  </p>
                  <p className="whitespace-pre-wrap">{autoAiTestError || autoAiTestReply}</p>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                    Pregunta
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-700">
                    {inspectAutoFaq.question}
                  </div>
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                    Datos estructurados leídos de tu tienda
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-700 leading-relaxed">
                    {inspectAutoFaq.answer}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setInspectAutoFaq(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13px] font-semibold text-slate-800 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add / Edit FAQ Modal */}
      {isAddModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4 animate-fade-in"
            onClick={() => setIsAddModalOpen(false)}
          >
            <form
              onSubmit={handleSaveFaq}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold text-slate-900">
                  {editingModalFaq ? 'Editar instrucción' : 'Agregar instrucción'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                  Pregunta frecuente o situación
                </label>
                <input
                  type="text"
                  required
                  value={formQuestion}
                  onChange={(e) => setFormQuestion(e.target.value)}
                  placeholder="Ej: ¿Hacen cambios de talla?"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                  Respuesta o instrucción para {sellerName}
                </label>
                <textarea
                  rows={4}
                  required
                  value={formAnswer}
                  onChange={(e) => setFormAnswer(e.target.value)}
                  placeholder={`Escribe la respuesta o instrucción exacta que ${sellerName} debe aplicar...`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as FaqCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                  >
                    {FAQ_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                    Etiqueta multimedia (opcional)
                  </label>
                  <input
                    type="text"
                    value={formMediaLabel}
                    onChange={(e) => setFormMediaLabel(e.target.value)}
                    placeholder="Ej: Guía de tallas PDF"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                  Enlace multimedia / archivo (opcional)
                </label>
                <input
                  type="url"
                  value={formMediaUrl}
                  onChange={(e) => setFormMediaUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
              </div>

              {(modalAiTestReply || modalAiTestError) && (
                <div
                  className={`rounded-xl border p-3 text-[12.5px] leading-relaxed ${
                    modalAiTestError
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-[#ecfdf5]/70 border-[#bbf7d0] text-slate-800'
                  }`}
                >
                  <p className="font-semibold mb-1">
                    {modalAiTestError ? 'Prueba IA:' : `Así respondería ${sellerName}:`}
                  </p>
                  <p className="whitespace-pre-wrap">{modalAiTestError || modalAiTestReply}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={modalAiTestLoading || !formQuestion.trim() || !formAnswer.trim()}
                  onClick={() => {
                    const candidateFaq: CustomFaqItem = {
                      id: editingModalFaq?.id || 'faq-preview',
                      question: formQuestion.trim(),
                      answer: formAnswer.trim(),
                      category: formCategory,
                      mediaLabel: formMediaLabel.trim() || undefined,
                      mediaUrl: formMediaUrl.trim() || undefined,
                      isActive: true,
                      updatedAt: 'Ahora',
                    };
                    const draftList = editingModalFaq
                      ? faqs.map((f) => (f.id === editingModalFaq.id ? candidateFaq : f))
                      : [candidateFaq, ...faqs];
                    void runLiveFaqAiTest(formQuestion, draftList, 'modal');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#164e43]/30 bg-[#ecfdf5] text-[#164e43] text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  <IoSparklesOutline className="w-3.5 h-3.5" />
                  <span>{modalAiTestLoading ? 'Probando...' : 'Probar con IA'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-[13px] font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};


