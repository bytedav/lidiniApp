import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  CustomFaqItem,
  FaqCategory,
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  QuickTemplateItem,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';
import {
  createChatbotTemplateApi,
  deleteChatbotTemplateApi,
  fetchChatbotTemplates,
} from '../../services/chatbotService';
import { formatPublishedTimestamp } from './SellerPageHeader';
import { notifyAction } from '../../components/ActionToast';
import {
  IoAddOutline,
  IoChevronDownOutline,
  IoChevronForwardOutline,
  IoCloseOutline,
  IoCopyOutline,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<FaqCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [shippingGroupExpanded, setShippingGroupExpanded] = useState(true);
  const [inspectAutoFaq, setInspectAutoFaq] = useState<AutoShippingFaq | null>(null);
  const [editingModalFaq, setEditingModalFaq] = useState<CustomFaqItem | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formQuestion, setFormQuestion] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formCategory, setFormCategory] = useState<FaqCategory>('Otros');

  const [isPublishingFaq, setIsPublishingFaq] = useState(false);

  useEffect(() => {
    const sync = () => {
      setFaqs(
        loadWorkspaceConfig(settings.username, {
          storeName: settings.businessName,
          email: settings.email,
          phone: settings.whatsappNumber,
          country: settings.country,
        }).faqs
      );
    };
    sync();
    window.addEventListener('lidini:workspace-cfg-changed', sync);
    return () => window.removeEventListener('lidini:workspace-cfg-changed', sync);
  }, [settings.username, settings.businessName, settings.email, settings.whatsappNumber, settings.country]);

  const persistFaqs = (next: CustomFaqItem[]) => {
    setFaqs(next);
    saveWorkspaceConfigSection(settings.username, 'faqs', next);
    markSellerDraftDirty(settings.username, true);
  };

  const handlePublishFaqs = async () => {
    if (isPublishingFaq) return;
    setIsPublishingFaq(true);
    try {
      const ts = formatPublishedTimestamp(new Date());
      await publishAgentSnapshot(settings.username, ts, settings.id);
      notifyAction('Preguntas frecuentes publicadas para tu vendedor IA', 'success');
    } finally {
      setIsPublishingFaq(false);
    }
  };

  // Auto-generated shipping FAQs from real settings.shippingZones
  const autoShippingFaqs = useMemo<AutoShippingFaq[]>(() => {
    const zones = (settings.shippingZones || []).filter((z) => z.isActive);
    const items: AutoShippingFaq[] = [
      {
        id: 'auto-hacen-envios',
        question: '¿Hacen envíos?',
        answer:
          zones.length > 0
            ? `Sí, hacemos envíos a ${zones.map((z) => z.name).join(' y ')}. El costo y el tiempo de entrega dependen del destino y el método que elijas.`
            : 'Sí, realizamos envíos. El costo y el tiempo de entrega dependen de la zona de cobertura.',
      },
    ];

    zones.forEach((zone) => {
      const firstDelivery = zone.deliveryTypes[0];
      const costText =
        firstDelivery?.costMode === 'gratis'
          ? 'es gratis'
          : firstDelivery?.costMode === 'fijo' && firstDelivery.fixedCost
            ? `cuesta S/ ${firstDelivery.fixedCost}`
            : firstDelivery?.costMode === 'rango' && firstDelivery.minCost
              ? `va desde S/ ${firstDelivery.minCost}`
              : 'se coordina según el transportista';

      const methodLabel =
        firstDelivery?.template === 'motorizado'
          ? 'Motorizado'
          : firstDelivery?.template === 'shalom'
            ? 'Shalom'
            : firstDelivery?.template === 'olva'
              ? 'Olva Courier'
              : firstDelivery?.customName || 'Courier';

      items.push({
        id: `auto-cost-${zone.id}`,
        question: `¿Cuánto cuesta el envío a ${zone.name}?`,
        answer: `El envío a ${zone.name} con ${methodLabel} ${costText}${
          firstDelivery?.paymentOnDelivery ? ' y se puede pagar contra entrega (al recibir)' : ''
        }.`,
      });

      if (zone.regions.length > 0) {
        items.push({
          id: `auto-cov-${zone.id}`,
          question: `¿Hacen envíos a ${zone.name}?`,
          answer: `Sí, hacemos envíos a ${zone.name}. Cobertura: ${zone.regions.slice(0, 8).join(', ')}${
            zone.regions.length > 8 ? '...' : ''
          }.`,
        });
      }

      if (firstDelivery?.requiredFields?.length) {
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
          answer: `Para el envío a ${zone.name} necesitamos: ${firstDelivery.requiredFields
            .map((f) => mapLabel[f] || f)
            .join(', ')}.`,
        });
      }
    });

    return items;
  }, [settings.shippingZones]);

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
    setIsAddModalOpen(true);
  };

  const openEditModal = (item: CustomFaqItem) => {
    setEditingModalFaq(item);
    setFormQuestion(item.question);
    setFormAnswer(item.answer);
    setFormCategory(item.category);
    setIsAddModalOpen(true);
  };

  const handleSaveFaq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formQuestion.trim() || !formAnswer.trim()) return;
    if (editingModalFaq) {
      persistFaqs(
        faqs.map((f) =>
          f.id === editingModalFaq.id
            ? {
                ...f,
                question: formQuestion.trim(),
                answer: formAnswer.trim(),
                category: formCategory,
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
            Preguntas y respuestas que el vendedor usa para responder con precisión.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
      </div>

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
                          onClick={() => setInspectAutoFaq(item)}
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
                    <td className="py-3.5 px-4 text-slate-400">{faq.mediaLabel || '—'}</td>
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
              title: 'Cómo responde Maya los envíos',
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
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <h3 className="text-[18px] font-bold text-slate-900">{inspectAutoFaq.question}</h3>
                <p className="text-[12.5px] text-slate-500 mt-0.5">
                  Pregunta generada por tu vendedor
                </p>
              </div>

              <div className="rounded-2xl bg-[#ecfdf5] border border-[#bbf7d0] p-4 space-y-2.5">
                <p className="text-[13.5px] font-bold text-slate-900">
                  ✨ Tu vendedor escribe esta respuesta solo
                </p>
                <p className="text-[12.5px] text-slate-600 leading-snug">
                  La arma con lo que tienes configurado en Envíos y plazos. Cambia el dato ahí y la respuesta se actualiza al publicar.
                </p>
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
                    Respuesta que dará el vendedor
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-700 leading-relaxed">
                    {inspectAutoFaq.answer}
                  </div>
                </div>
                <div>
                  <label className="block text-[12.5px] font-semibold text-slate-700 mb-1">
                    Categoría
                  </label>
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-700">
                    Envíos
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
              className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-scale-in"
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
                  Respuesta o instrucción para el vendedor
                </label>
                <textarea
                  rows={4}
                  required
                  value={formAnswer}
                  onChange={(e) => setFormAnswer(e.target.value)}
                  placeholder="Escribe exactamente lo que Maya debe responder al cliente..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13px] outline-none focus:border-[#164e43]"
                />
              </div>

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

              <div className="flex justify-end gap-2 pt-2">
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
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

/* ============================================================================
   VENDEDOR -> PLANTILLAS (Quick snippets for team & Maya)
   ============================================================================ */

function mapBackendTemplateToQuickItem(dto: {
  id: string;
  name: string;
  content: string;
}): QuickTemplateItem {
  const rawName = String(dto.name || '').trim();
  let shortcut = '/nota';
  let title = rawName || 'Plantilla';
  let category: QuickTemplateItem['category'] = 'Ventas';

  const catMatch = rawName.match(/\[(Ventas|Pagos|Envíos|Seguimiento)\]\s*$/i);
  if (catMatch) {
    category = (catMatch[1].charAt(0).toUpperCase() + catMatch[1].slice(1).toLowerCase()) as QuickTemplateItem['category'];
  }
  const strippedCat = rawName.replace(/\s*\[(Ventas|Pagos|Envíos|Seguimiento)\]\s*$/i, '').trim();
  const slashMatch = strippedCat.match(/^(\/[a-z0-9_-]+)\s*[·\-:]\s*(.+)$/i);
  if (slashMatch) {
    shortcut = slashMatch[1];
    title = slashMatch[2].trim();
  } else if (strippedCat.startsWith('/')) {
    shortcut = strippedCat.split(/\s+/)[0];
    title = strippedCat.slice(shortcut.length).trim() || shortcut;
  } else if (strippedCat) {
    title = strippedCat;
    shortcut = `/${strippedCat.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'nota'}`;
  }

  return {
    id: dto.id,
    shortcut,
    title,
    category,
    content: dto.content,
    isActive: true,
    updatedAt: 'Sincronizada',
  };
}

export const SellerPlantillasView: React.FC<{ settings: StoreSettings }> = ({ settings }) => {
  const [templates, setTemplates] = useState<QuickTemplateItem[]>(
    () =>
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).templates
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QuickTemplateItem | null>(null);
  const [shortcut, setShortcut] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<QuickTemplateItem['category']>('Ventas');
  const [content, setContent] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);

  const persist = (next: QuickTemplateItem[]) => {
    setTemplates(next);
    saveWorkspaceConfigSection(settings.username, 'templates', next);
  };

  useEffect(() => {
    let active = true;
    void fetchChatbotTemplates(settings.username, settings.id).then((res) => {
      if (!active || !res.success || !Array.isArray(res.templates)) return;
      if (res.templates.length > 0) {
        const mapped = res.templates.map(mapBackendTemplateToQuickItem);
        persist(mapped);
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [settings.username, settings.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.shortcut.toLowerCase().includes(q) ||
        t.content.toLowerCase().includes(q)
    );
  }, [templates, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim() || savingTpl) return;
    const cleanShortcut = shortcut.trim().startsWith('/')
      ? shortcut.trim()
      : `/${shortcut.trim() || 'nota'}`;
    const serializedName = `${cleanShortcut} · ${title.trim()} [${category}]`;

    setSavingTpl(true);
    try {
      const createdRes = await createChatbotTemplateApi(
        serializedName,
        content.trim(),
        settings.username,
        settings.id
      );

      if (editing && createdRes.success) {
        await deleteChatbotTemplateApi(editing.id, settings.username, settings.id).catch(() => {});
      }

      if (createdRes.success && Array.isArray(createdRes.templates)) {
        persist(createdRes.templates.map(mapBackendTemplateToQuickItem));
      } else if (editing) {
        persist(
          templates.map((t) =>
            t.id === editing.id
              ? {
                  ...t,
                  shortcut: cleanShortcut,
                  title: title.trim(),
                  category,
                  content: content.trim(),
                  updatedAt: 'Ahora',
                }
              : t
          )
        );
      } else {
        persist([
          {
            id: createdRes.template?.id || `tpl-${Date.now()}`,
            shortcut: cleanShortcut,
            title: title.trim(),
            category,
            content: content.trim(),
            isActive: true,
            updatedAt: 'Ahora',
          },
          ...templates,
        ]);
      }

      notifyAction(editing ? 'Plantilla actualizada en tu base de datos' : 'Plantilla guardada en tu base de datos', 'success');
      setModalOpen(false);
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (tplId: string) => {
    const prev = templates;
    persist(templates.filter((t) => t.id !== tplId));
    const res = await deleteChatbotTemplateApi(tplId, settings.username, settings.id).catch(() => ({
      success: false,
      templates: undefined as any,
    }));
    if (res.success && Array.isArray(res.templates)) {
      persist(res.templates.map(mapBackendTemplateToQuickItem));
      notifyAction('Plantilla eliminada');
    } else if (!tplId.startsWith('tpl-')) {
      persist(prev);
      notifyAction('No se pudo eliminar la plantilla del servidor', 'error');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-slate-900">
            Plantillas
          </h1>
          <p className="text-[13.5px] text-slate-500 mt-1">
            Respuestas rápidas con atajos para que tu equipo y Maya contesten en segundos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setShortcut('/nuevo');
            setTitle('');
            setCategory('Ventas');
            setContent('');
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer"
        >
          <IoAddOutline className="w-4 h-4" />
          <span>Nueva plantilla</span>
        </button>
      </div>

      <div className="relative">
        <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por atajo o contenido..."
          className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-slate-200 bg-white text-[13.5px] outline-none focus:border-[#164e43]"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filtered.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5 flex flex-col justify-between"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ecfdf5] text-[#164e43] text-[11.5px] font-mono font-bold">
                    {tpl.shortcut}
                  </span>
                  <h3 className="text-[14px] font-bold text-slate-900 truncate">{tpl.title}</h3>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                  {tpl.category}
                </span>
              </div>
              <p className="text-[13px] text-slate-600 leading-relaxed">{tpl.content}</p>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(tpl.content).catch(() => {});
                  notifyAction('Texto copiado al portapapeles');
                }}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#164e43] hover:underline cursor-pointer"
              >
                <IoCopyOutline className="w-3.5 h-3.5" />
                <span>Copiar texto</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(tpl);
                    setShortcut(tpl.shortcut);
                    setTitle(tpl.title);
                    setCategory(tpl.category);
                    setContent(tpl.content);
                    setModalOpen(true);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <IoCreateOutline className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate(tpl.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <IoTrashOutline className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[150] bg-slate-900/45 flex items-center justify-center p-4"
            onClick={() => setModalOpen(false)}
          >
            <form
              onSubmit={handleSave}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4"
            >
              <h3 className="text-[16px] font-bold text-slate-900">
                {editing ? 'Editar plantilla' : 'Nueva plantilla'}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">Atajo</label>
                  <input
                    type="text"
                    value={shortcut}
                    onChange={(e) => setShortcut(e.target.value)}
                    placeholder="/pago"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-slate-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as QuickTemplateItem['category'])}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px]"
                  >
                    <option value="Ventas">Ventas</option>
                    <option value="Pagos">Pagos</option>
                    <option value="Envíos">Envíos</option>
                    <option value="Seguimiento">Seguimiento</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">Título</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 mb-1">Mensaje</label>
                <textarea
                  rows={4}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-[13px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-[12.5px] font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#164e43] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
