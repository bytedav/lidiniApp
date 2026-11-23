import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Info,
  Lock,
  Mic,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfiguracionSubTab, StoreSettings } from '../../types';
import {
  CustomFaqItem,
  DEFAULT_FAQ_CATEGORIES,
  FaqCategory,
  FaqMediaType,
  FaqStatus,
  loadWorkspaceConfig,
  markSellerDraftDirty,
  publishAgentSnapshot,
  saveWorkspaceConfigSection,
} from '../../services/workspaceConfigService';
import { uploadImageToR2 } from '../../services/r2Service';
import { getCurrencySymbol } from '../orders/orderHelpers';
import { notifyAction } from '../../components/ActionToast';
import { IoSchoolOutline } from '../../components/Icons';

interface SellerFaqViewProps {
  settings: StoreSettings;
  onNavigateSubTab: (tab: ConfiguracionSubTab) => void;
}

interface AutoShippingFaq {
  id: string;
  question: string;
  answer: string;
}

const CUSTOM_CATEGORIES_KEY_PREFIX = 'lidini_faq_custom_cats_';

function loadSavedCustomCategories(slug?: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const clean = (slug || 'default').toLowerCase().trim() || 'default';
    const raw = window.localStorage.getItem(`${CUSTOM_CATEGORIES_KEY_PREFIX}${clean}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((c) => String(c || '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function persistSavedCustomCategories(slug: string | undefined, cats: string[]) {
  if (typeof window === 'undefined') return;
  try {
    const clean = (slug || 'default').toLowerCase().trim() || 'default';
    window.localStorage.setItem(`${CUSTOM_CATEGORIES_KEY_PREFIX}${clean}`, JSON.stringify(cats));
  } catch {
    // ignore storage quota errors
  }
}

function resolveFaqStatus(faq: CustomFaqItem): FaqStatus {
  if (faq.status === 'activo' || faq.status === 'pausado' || faq.status === 'borrador') {
    return faq.status;
  }
  return faq.isActive ? 'activo' : 'pausado';
}

function inferMediaType(
  explicitType?: FaqMediaType,
  fileName?: string,
  url?: string,
  mimeType?: string
): FaqMediaType {
  if (explicitType) return explicitType;
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf') return 'pdf';

  const target = `${fileName || ''} ${url || ''}`.split('?')[0].toLowerCase();
  if (target.endsWith('.pdf')) return 'pdf';
  if (/\.(mp4|mov|webm|3gp)\b/.test(target)) return 'video';
  if (/\.(mp3|m4a|ogg|aac|wav|amr)\b/.test(target)) return 'audio';
  return 'image';
}

function mediaTypeLabel(type: FaqMediaType): string {
  switch (type) {
    case 'image':
      return 'Imagen';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Audio';
    case 'pdf':
      return 'PDF';
  }
}

function validateFaqMediaFile(file: File): { ok: true; mediaType: FaqMediaType } | { ok: false; error: string } {
  const nameLower = file.name.toLowerCase();
  const mimeLower = (file.type || '').toLowerCase();
  const ext = nameLower.includes('.') ? nameLower.split('.').pop() || '' : '';

  const isImage =
    ['jpg', 'jpeg', 'png'].includes(ext) ||
    mimeLower === 'image/jpeg' ||
    mimeLower === 'image/png' ||
    mimeLower === 'image/jpg';
  const isVideo = ext === 'mp4' || mimeLower === 'video/mp4';
  const isAudio =
    ['mp3', 'm4a', 'ogg', 'aac', 'webm'].includes(ext) ||
    ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/ogg', 'audio/aac', 'audio/webm'].includes(
      mimeLower
    );
  const isPdf = ext === 'pdf' || mimeLower === 'application/pdf';

  if (!isImage && !isVideo && !isAudio && !isPdf) {
    return {
      ok: false,
      error: 'Formato no permitido. Usa JPG, PNG, MP4, MP3, M4A, OGG, AAC o PDF.',
    };
  }

  if (isImage) {
    if (file.size > 5 * 1024 * 1024) {
      return { ok: false, error: 'Las imágenes deben pesar máximo 5 MB.' };
    }
    return { ok: true, mediaType: 'image' };
  }
  if (isVideo) {
    if (file.size > 16 * 1024 * 1024) {
      return { ok: false, error: 'Los videos deben pesar máximo 16 MB.' };
    }
    return { ok: true, mediaType: 'video' };
  }
  if (isAudio) {
    if (file.size > 16 * 1024 * 1024) {
      return { ok: false, error: 'Los audios deben pesar máximo 16 MB.' };
    }
    return { ok: true, mediaType: 'audio' };
  }
  if (file.size > 100 * 1024 * 1024) {
    return { ok: false, error: 'Los PDFs deben pesar máximo 100 MB.' };
  }
  return { ok: true, mediaType: 'pdf' };
}

function StatusBadge({
  status,
  interactive = false,
  onClick,
}: {
  status: FaqStatus;
  interactive?: boolean;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}) {
  const styles =
    status === 'activo'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
      : status === 'pausado'
        ? 'bg-amber-50 text-amber-700 border-amber-200/70'
        : 'bg-slate-100 text-slate-600 border-slate-200';
  const dot =
    status === 'activo'
      ? 'bg-emerald-500'
      : status === 'pausado'
        ? 'bg-amber-500'
        : 'bg-slate-400';
  const label = status === 'activo' ? 'Activo' : status === 'pausado' ? 'Pausado' : 'Borrador';

  if (!interactive) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] font-medium ${styles}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[12px] font-medium cursor-pointer transition-colors hover:brightness-95 ${styles}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span>{label}</span>
      <ChevronDown className="w-3 h-3 opacity-80" />
    </button>
  );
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
  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    const local = loadSavedCustomCategories(settings.username);
    const wsCats =
      loadWorkspaceConfig(settings.username, {
        storeName: settings.businessName,
        email: settings.email,
        phone: settings.whatsappNumber,
        country: settings.country,
      }).faqCategories || [];
    return Array.from(new Set([...local, ...wsCats].map((c) => String(c || '').trim()).filter(Boolean)));
  });
  const [hasPendingFaqChanges, setHasPendingFaqChanges] = useState<boolean>(
    () =>
      Boolean(
        loadWorkspaceConfig(settings.username, {
          storeName: settings.businessName,
          email: settings.email,
          phone: settings.whatsappNumber,
          country: settings.country,
        }).sellerOverview?.hasUnpublishedDraft
      )
  );
  const [isPublishingFaqs, setIsPublishingFaqs] = useState(false);

  // Filters & table state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<FaqCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | FaqStatus>('all');
  const [categoryFilterOpen, setCategoryFilterOpen] = useState(false);
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);
  const [shippingGroupExpanded, setShippingGroupExpanded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Row floating popovers (portaled to avoid overflow-x-auto clipping)
  const [openStatusMenu, setOpenStatusMenu] = useState<{
    id: string;
    top: number;
    left: number;
  } | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<{
    id: string;
    top: number;
    right: number;
  } | null>(null);

  // Auto FAQ Inspect Modal
  const [inspectAutoFaq, setInspectAutoFaq] = useState<AutoShippingFaq | null>(null);

  // Add / Edit Modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingModalFaq, setEditingModalFaq] = useState<CustomFaqItem | null>(null);
  const [formCategory, setFormCategory] = useState<string>('');
  const [formStatus, setFormStatus] = useState<FaqStatus>('activo');
  const [formQuestion, setFormQuestion] = useState('');
  const [formAnswer, setFormAnswer] = useState('');
  const [formTags, setFormTags] = useState<string[]>([]);
  const [tagDraftInput, setTagDraftInput] = useState('');
  const [formMediaLabel, setFormMediaLabel] = useState('');
  const [formMediaUrl, setFormMediaUrl] = useState('');
  const [formMediaType, setFormMediaType] = useState<FaqMediaType | undefined>(undefined);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Modal custom dropdowns
  const [modalCategoryDropdownOpen, setModalCategoryDropdownOpen] = useState(false);
  const [modalStatusDropdownOpen, setModalStatusDropdownOpen] = useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Audio recording inside modal
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const discardRecordingRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filterAreaRef = useRef<HTMLDivElement | null>(null);
  const modalCatRef = useRef<HTMLDivElement | null>(null);
  const modalStatusRef = useRef<HTMLDivElement | null>(null);

  // Sync workspace config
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
      setHasPendingFaqChanges(Boolean(ws.sellerOverview?.hasUnpublishedDraft));
      const mergedCats = Array.from(
        new Set(
          [...loadSavedCustomCategories(settings.username), ...(ws.faqCategories || [])]
            .map((c) => String(c || '').trim())
            .filter(Boolean)
        )
      );
      setCustomCategories(mergedCats);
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
  ]);

  // Close popovers on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (filterAreaRef.current && !filterAreaRef.current.contains(target)) {
        setCategoryFilterOpen(false);
        setStatusFilterOpen(false);
      }
      if (!target.closest('[data-faq-row-menu]')) {
        setOpenActionMenu(null);
      }
      if (!target.closest('[data-faq-row-status]')) {
        setOpenStatusMenu(null);
      }
      if (modalCatRef.current && !modalCatRef.current.contains(target)) {
        setModalCategoryDropdownOpen(false);
        setIsCreatingCategory(false);
      }
      if (modalStatusRef.current && !modalStatusRef.current.contains(target)) {
        setModalStatusDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Cleanup recorder if modal unmounts/closes
  const stopActiveRecorderStream = (discard: boolean) => {
    discardRecordingRef.current = discard;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingAudio(false);
    setRecordingSeconds(0);
  };

  useEffect(() => {
    return () => {
      stopActiveRecorderStream(true);
    };
  }, []);

  const allCategories = useMemo(() => {
    const set = new Set<string>([...DEFAULT_FAQ_CATEGORIES]);
    for (const c of customCategories) {
      if (c.trim()) set.add(c.trim());
    }
    for (const f of faqs) {
      if (f.category && f.category.trim()) set.add(f.category.trim());
    }
    return Array.from(set);
  }, [customCategories, faqs]);

  const persistFaqs = (next: CustomFaqItem[]) => {
    setFaqs(next);
    saveWorkspaceConfigSection(settings.username, 'faqs', next);
    markSellerDraftDirty(settings.username, true);
    setHasPendingFaqChanges(true);
  };

  const handlePublishFaqs = async () => {
    if (isPublishingFaqs) return;
    setIsPublishingFaqs(true);
    try {
      const stamp = new Date().toISOString();
      const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
      if (!ok) {
        notifyAction('No se pudieron publicar los cambios en el servidor. Inténtalo de nuevo.', 'error');
        return;
      }
      setHasPendingFaqChanges(false);
      notifyAction('Preguntas frecuentes publicadas para tu vendedor', 'success');
    } finally {
      setIsPublishingFaqs(false);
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
            (dt.customName || '').trim() ||
            (dt.template === 'motorizado'
              ? 'Motorizado'
              : dt.template === 'olva'
                ? 'Olva Courier'
                : dt.template === 'shalom'
                  ? 'Shalom'
                  : dt.template === 'recojo_tienda'
                    ? 'Retiro en tienda'
                    : 'Courier');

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
            dt.template === 'recojo_tienda'
              ? dt.pickupPromiseText
                ? ` (${dt.pickupPromiseText})`
                : ''
              : dt.deliverySchedules?.[0]?.promise
                ? ` (${dt.deliverySchedules[0].promise})`
                : dt.pickupPromiseText
                  ? ` (${dt.pickupPromiseText})`
                  : '';

          const extras: string[] = [];
          if (dt.freeShippingFrom) extras.push(`gratis desde ${curSym} ${dt.freeShippingFrom}`);
          if (dt.paymentAhead) {
            extras.push(
              dt.allowPartialPayments && dt.partialPaymentMin
                ? `requiere adelanto mínimo de ${dt.partialPaymentUnit === 'S/' ? `${curSym} ${dt.partialPaymentMin}` : `${dt.partialPaymentMin}%`}`
                : 'pago por adelantado'
            );
          } else if (dt.paymentOnDelivery) {
            extras.push('acepta pago contra entrega');
          }
          if (dt.pickupAddress) extras.push(`punto: ${dt.pickupPointName || ''} ${dt.pickupAddress}`.trim());

          return `${methodLabel}: ${costText}${promiseText}${extras.length ? ` · ${extras.join(', ')}` : ''}`;
        });

        items.push({
          id: `auto-cost-${zone.id}`,
          question: `¿Cuánto cuesta el envío a ${zone.name}?`,
          answer: `Para ${zone.name}: ${methodSummaries.join(' | ')}.`,
        });
      }

      if (zone.regions.length > 0) {
        items.push({
          id: `auto-cov-${zone.id}`,
          question: `¿Hacen envíos a ${zone.name}?`,
          answer: `Sí, hacemos envíos a ${zone.name}. Cobertura: ${zone.regions.slice(0, 10).join(', ')}${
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
          answer: `Para el envío a ${zone.name} necesitamos: ${uniqueRequiredFields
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
    if (!matchesCategory('Envíos')) return [];
    if (statusFilter !== 'all' && statusFilter !== 'activo') return [];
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
      const st = resolveFaqStatus(f);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (normalizedSearch) {
        const hay = [
          f.question,
          f.answer,
          f.category,
          ...(f.tags || []),
          f.mediaLabel || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [faqs, selectedCategories, statusFilter, normalizedSearch]);

  const totalVisible = filteredAutoFaqs.length + filteredCustomFaqs.length;

  const visibleCustomIds = useMemo(
    () => filteredCustomFaqs.map((f) => f.id),
    [filteredCustomFaqs]
  );

  const allVisibleSelected =
    visibleCustomIds.length > 0 && visibleCustomIds.every((id) => selectedIds.includes(id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleCustomIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleCustomIds])));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const closeAddEditModal = () => {
    stopActiveRecorderStream(true);
    setModalCategoryDropdownOpen(false);
    setModalStatusDropdownOpen(false);
    setIsCreatingCategory(false);
    setIsAddModalOpen(false);
  };

  const openAddModal = () => {
    stopActiveRecorderStream(true);
    setEditingModalFaq(null);
    setFormCategory('');
    setFormStatus('activo');
    setFormQuestion('');
    setFormAnswer('');
    setFormTags([]);
    setTagDraftInput('');
    setFormMediaLabel('');
    setFormMediaUrl('');
    setFormMediaType(undefined);
    setMediaError(null);
    setModalCategoryDropdownOpen(false);
    setModalStatusDropdownOpen(false);
    setIsCreatingCategory(false);
    setNewCategoryName('');
    setIsAddModalOpen(true);
  };

  const openEditModal = (item: CustomFaqItem) => {
    stopActiveRecorderStream(true);
    setEditingModalFaq(item);
    setFormCategory(item.category || '');
    setFormStatus(resolveFaqStatus(item));
    setFormQuestion(item.question);
    setFormAnswer(item.answer);
    setFormTags(Array.isArray(item.tags) ? [...item.tags] : []);
    setTagDraftInput('');
    setFormMediaLabel(item.mediaLabel || '');
    setFormMediaUrl(item.mediaUrl || '');
    setFormMediaType(
      item.mediaUrl
        ? inferMediaType(item.mediaType, item.mediaLabel, item.mediaUrl)
        : undefined
    );
    setMediaError(null);
    setModalCategoryDropdownOpen(false);
    setModalStatusDropdownOpen(false);
    setIsCreatingCategory(false);
    setNewCategoryName('');
    setIsAddModalOpen(true);
  };

  const handleDuplicateFaq = (item: CustomFaqItem) => {
    const duplicate: CustomFaqItem = {
      ...item,
      id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      question: `${item.question} (copia)`,
      updatedAt: 'Ahora',
    };
    const idx = faqs.findIndex((f) => f.id === item.id);
    const next = [...faqs];
    next.splice(idx >= 0 ? idx + 1 : 0, 0, duplicate);
    persistFaqs(next);
    setOpenActionMenu(null);
    notifyAction('Instrucción duplicada', 'success');
  };

  const handleDeleteFaq = (id: string) => {
    persistFaqs(faqs.filter((f) => f.id !== id));
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    setOpenActionMenu(null);
    notifyAction('Instrucción eliminada', 'success');
  };

  const handleUpdateFaqStatus = (id: string, nextStatus: FaqStatus) => {
    persistFaqs(
      faqs.map((f) =>
        f.id === id
          ? {
              ...f,
              status: nextStatus,
              isActive: nextStatus === 'activo',
              updatedAt: 'Ahora',
            }
          : f
      )
    );
    setOpenStatusMenu(null);
  };

  const handleBulkStatus = (nextStatus: FaqStatus) => {
    if (selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    persistFaqs(
      faqs.map((f) =>
        selectedSet.has(f.id)
          ? {
              ...f,
              status: nextStatus,
              isActive: nextStatus === 'activo',
              updatedAt: 'Ahora',
            }
          : f
      )
    );
    setSelectedIds([]);
    notifyAction('Estado actualizado en las instrucciones seleccionadas', 'success');
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    const selectedSet = new Set(selectedIds);
    persistFaqs(faqs.filter((f) => !selectedSet.has(f.id)));
    setSelectedIds([]);
    notifyAction('Instrucciones seleccionadas eliminadas', 'success');
  };

  const handleCreateCategoryConfirm = () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    const existing = allCategories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setFormCategory(existing);
    } else {
      const nextCustom = Array.from(new Set([...customCategories, clean]));
      setCustomCategories(nextCustom);
      persistSavedCustomCategories(settings.username, nextCustom);
      saveWorkspaceConfigSection(settings.username, 'faqCategories', nextCustom);
      setFormCategory(clean);
    }
    setNewCategoryName('');
    setIsCreatingCategory(false);
    setModalCategoryDropdownOpen(false);
  };

  const commitPendingTag = (raw: string) => {
    const clean = raw.replace(/,$/, '').trim();
    if (!clean) return;
    if (!formTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setFormTags((prev) => [...prev, clean]);
    }
    setTagDraftInput('');
  };

  const handleUploadSelectedFile = async (file: File) => {
    setMediaError(null);
    const check = validateFaqMediaFile(file);
    if (check.ok === false) {
      setMediaError(check.error);
      return;
    }

    setMediaUploading(true);
    try {
      const res = await uploadImageToR2(file, 'faq-media', formMediaUrl || undefined);
      if (!res.success || !res.url) {
        setMediaError(res.error || 'No se pudo subir el archivo multimedia.');
        return;
      }
      setFormMediaUrl(res.url);
      setFormMediaLabel(file.name);
      setFormMediaType(check.mediaType);
      notifyAction('Archivo multimedia adjuntado', 'success');
    } finally {
      setMediaUploading(false);
    }
  };

  const handleStartOrStopAudioRecord = async () => {
    if (isRecordingAudio) {
      stopActiveRecorderStream(false);
      return;
    }

    setMediaError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' || typeof MediaRecorder === 'undefined') {
      setMediaError('Tu navegador no permite grabar audio desde el micrófono.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMimes = [
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/webm;codecs=opus',
        'audio/webm',
      ];
      const supportedMime =
        preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      discardRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        if (discardRecordingRef.current) {
          recordedChunksRef.current = [];
          return;
        }
        const blobType = recorder.mimeType || supportedMime || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: blobType });
        recordedChunksRef.current = [];
        if (blob.size === 0) return;

        const cleanMime = blobType.split(';')[0].trim().toLowerCase();
        const ext = cleanMime.includes('ogg')
          ? 'ogg'
          : cleanMime.includes('mp4')
            ? 'm4a'
            : 'webm';
        const fileName = `audio-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`;
        const audioFile = new File([blob], fileName, { type: cleanMime });
        await handleUploadSelectedFile(audioFile);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingAudio(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMediaError('No se pudo acceder al micrófono. Revisa los permisos del navegador.');
    }
  };

  const canSaveFaq =
    Boolean(formCategory.trim()) &&
    Boolean(formQuestion.trim()) &&
    Boolean(formAnswer.trim()) &&
    !mediaUploading &&
    !isRecordingAudio;

  const handleSaveFaq = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveFaq) return;

    const cleanCategory = formCategory.trim();
    const cleanQuestion = formQuestion.trim();
    const cleanAnswer = formAnswer.trim();
    const pendingTag = tagDraftInput.replace(/,$/, '').trim();
    const finalTags = pendingTag
      ? Array.from(new Set([...formTags, pendingTag]))
      : formTags;
    const cleanMediaLabel = formMediaLabel.trim() || undefined;
    const cleanMediaUrl = formMediaUrl.trim() || undefined;
    const resolvedMediaType = cleanMediaUrl
      ? inferMediaType(formMediaType, cleanMediaLabel, cleanMediaUrl)
      : undefined;

    if (editingModalFaq) {
      persistFaqs(
        faqs.map((f) =>
          f.id === editingModalFaq.id
            ? {
                ...f,
                question: cleanQuestion,
                answer: cleanAnswer,
                category: cleanCategory,
                status: formStatus,
                isActive: formStatus === 'activo',
                tags: finalTags.length > 0 ? finalTags : undefined,
                mediaLabel: cleanMediaLabel,
                mediaUrl: cleanMediaUrl,
                mediaType: resolvedMediaType,
                updatedAt: 'Ahora',
              }
            : f
        )
      );
      notifyAction('Pregunta frecuente actualizada', 'success');
    } else {
      persistFaqs([
        {
          id: `faq-${Date.now()}`,
          question: cleanQuestion,
          answer: cleanAnswer,
          category: cleanCategory,
          status: formStatus,
          isActive: formStatus === 'activo',
          tags: finalTags.length > 0 ? finalTags : undefined,
          mediaLabel: cleanMediaLabel,
          mediaUrl: cleanMediaUrl,
          mediaType: resolvedMediaType,
          updatedAt: 'Ahora',
        },
        ...faqs,
      ]);
      notifyAction('Pregunta frecuente guardada', 'success');
    }
    closeAddEditModal();
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const statusFilterLabel =
    statusFilter === 'activo'
      ? 'Estado: Activo'
      : statusFilter === 'pausado'
        ? 'Estado: Pausado'
        : statusFilter === 'borrador'
          ? 'Estado: Borrador'
          : 'Estado';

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

        <div className="flex flex-wrap items-center gap-2.5">
          {hasPendingFaqChanges && (
            <button
              type="button"
              disabled={isPublishingFaqs}
              onClick={handlePublishFaqs}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#164e43]/30 bg-[#ecfdf5] hover:bg-[#d1fae5]/70 text-[#164e43] text-[13.5px] font-semibold cursor-pointer transition-colors disabled:opacity-60"
            >
              <span>{isPublishingFaqs ? 'Publicando...' : 'Publicar cambios'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13.5px] font-semibold shadow-2xs cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} />
            <span>Agregar instrucción</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar instrucciones..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] transition-colors"
        />
      </div>

      {/* Filters */}
      <div ref={filterAreaRef} className="flex flex-wrap items-center gap-2.5 relative">
        <span className="text-[13px] text-slate-500 font-medium">Filtros:</span>

        {/* Categorías filter */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setCategoryFilterOpen((v) => !v);
              setStatusFilterOpen(false);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors ${
              categoryFilterOpen || selectedCategories.length > 0
                ? 'border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>
              Categorías{selectedCategories.length > 0 ? ` (${selectedCategories.length})` : ''}
            </span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {categoryFilterOpen && (
            <div className="absolute left-0 top-10 z-30 w-52 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-0.5">
              {allCategories.map((cat) => {
                const checked = selectedCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 text-[13px] text-slate-800 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCategories((prev) =>
                          prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                        )
                      }
                      className="accent-[#164e43] w-4 h-4 rounded border-slate-300"
                    />
                    <span className="truncate">{cat}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Estado filter */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setStatusFilterOpen((v) => !v);
              setCategoryFilterOpen(false);
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors ${
              statusFilterOpen || statusFilter !== 'all'
                ? 'border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>{statusFilterLabel}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {statusFilterOpen && (
            <div className="absolute left-0 top-10 z-30 w-44 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-0.5">
              {(
                [
                  ['all', 'Todos'],
                  ['activo', 'Activo'],
                  ['pausado', 'Pausado'],
                  ['borrador', 'Borrador'],
                ] as const
              ).map(([id, label]) => {
                const selected = statusFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(id);
                      setStatusFilterOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#ecfdf5] text-[#164e43] font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#164e43]" />}
                  </button>
                );
              })}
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

      {/* Bulk selection bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-[#164e43]/25 bg-[#ecfdf5]/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[13px] font-semibold text-[#164e43]">
            {selectedIds.length}{' '}
            {selectedIds.length === 1 ? 'instrucción seleccionada' : 'instrucciones seleccionadas'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkStatus('activo')}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-500 text-[12px] font-medium text-slate-700 cursor-pointer"
            >
              Activar
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus('pausado')}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-amber-500 text-[12px] font-medium text-slate-700 cursor-pointer"
            >
              Pausar
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatus('borrador')}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-[12px] font-medium text-slate-700 cursor-pointer"
            >
              Pasar a borrador
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-[12px] font-medium text-rose-600 cursor-pointer"
            >
              Eliminar
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[12px] font-medium text-slate-500 hover:text-slate-800 px-2 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white">
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[12.5px] font-semibold text-slate-800">
                <th className="py-3 pl-4 pr-2 w-12 rounded-tl-2xl">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label="Seleccionar todas las instrucciones"
                    className="accent-[#164e43] w-4 h-4 rounded border-slate-300 cursor-pointer align-middle"
                  />
                </th>
                <th className="py-3 px-3">Preguntas frecuentes</th>
                <th className="py-3 px-3 w-44">Multimedia</th>
                <th className="py-3 px-3 w-36">Categoría</th>
                <th className="py-3 px-3 w-36">Estado</th>
                <th className="py-3 pr-4 pl-2 w-14 rounded-tr-2xl"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {totalVisible === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-[13.5px] text-slate-500">
                    No hay preguntas que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                <>
                  {/* User Custom FAQs */}
                  {filteredCustomFaqs.map((faq) => {
                    const rowStatus = resolveFaqStatus(faq);
                    const checked = selectedIds.includes(faq.id);
                    const rowMediaType = faq.mediaUrl
                      ? inferMediaType(faq.mediaType, faq.mediaLabel, faq.mediaUrl)
                      : null;

                    return (
                      <tr
                        key={faq.id}
                        className="hover:bg-slate-50/60 transition-colors group"
                      >
                        <td className="py-3.5 pl-4 pr-2 align-middle">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectRow(faq.id)}
                            aria-label={`Seleccionar ${faq.question}`}
                            className="accent-[#164e43] w-4 h-4 rounded border-slate-300 cursor-pointer align-middle"
                          />
                        </td>

                        <td
                          className="py-3.5 px-3 cursor-pointer"
                          onClick={() => openEditModal(faq)}
                        >
                          <p className="font-semibold text-[13.5px] text-slate-900">
                            {faq.question}
                          </p>
                          <p className="text-[12.5px] text-slate-500 line-clamp-1 mt-0.5">
                            {faq.answer}
                          </p>
                        </td>

                        <td className="py-3.5 px-3 text-slate-500">
                          {faq.mediaUrl && rowMediaType ? (
                            <a
                              href={faq.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-2 max-w-[170px] px-2 py-1 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:border-[#164e43]/40 transition-colors"
                              title={faq.mediaLabel || mediaTypeLabel(rowMediaType)}
                            >
                              {rowMediaType === 'image' ? (
                                <img
                                  src={faq.mediaUrl}
                                  alt={faq.mediaLabel || 'Imagen'}
                                  className="w-6 h-6 rounded object-cover shrink-0 bg-slate-200"
                                />
                              ) : rowMediaType === 'video' ? (
                                <Film className="w-4 h-4 text-[#164e43] shrink-0" />
                              ) : rowMediaType === 'audio' ? (
                                <Music className="w-4 h-4 text-[#164e43] shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-[#164e43] shrink-0" />
                              )}
                              <span className="truncate text-[12px] font-medium text-slate-700">
                                {faq.mediaLabel || mediaTypeLabel(rowMediaType)}
                              </span>
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-[12px] font-medium">
                            {faq.category}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 relative" data-faq-row-status>
                          <StatusBadge
                            status={rowStatus}
                            interactive
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setOpenActionMenu(null);
                              setOpenStatusMenu((prev) =>
                                prev?.id === faq.id
                                  ? null
                                  : {
                                      id: faq.id,
                                      top: rect.bottom + 6,
                                      left: rect.left,
                                    }
                              );
                            }}
                          />
                        </td>

                        <td className="py-3.5 pr-4 pl-2 text-right relative" data-faq-row-menu>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              setOpenStatusMenu(null);
                              setOpenActionMenu((prev) =>
                                prev?.id === faq.id
                                  ? null
                                  : {
                                      id: faq.id,
                                      top: rect.bottom + 6,
                                      right: window.innerWidth - rect.right,
                                    }
                              );
                            }}
                            aria-label="Acciones"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {/* Group: Envíos y cobertura (Automáticas) */}
                  {filteredAutoFaqs.length > 0 && (
                    <>
                      <tr
                        className="bg-white hover:bg-slate-50/50 transition-colors cursor-pointer"
                        onClick={() => setShippingGroupExpanded((v) => !v)}
                      >
                        <td className="py-3.5 pl-4 pr-2 align-middle">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShippingGroupExpanded((v) => !v);
                            }}
                            aria-label={
                              shippingGroupExpanded
                                ? 'Contraer Envíos y cobertura'
                                : 'Expandir Envíos y cobertura'
                            }
                            className="w-7 h-7 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            {shippingGroupExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[13.5px] text-slate-900">
                              Envíos y cobertura
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/15 text-[11.5px] font-semibold">
                              <Sparkles className="w-3 h-3" />
                              <span>Automáticas</span>
                            </span>
                          </div>
                          <p className="text-[12.5px] text-slate-500 mt-0.5">
                            {filteredAutoFaqs.length}{' '}
                            {filteredAutoFaqs.length === 1 ? 'pregunta' : 'preguntas'} · El vendedor las
                            arma con tus zonas, costos y datos de entrega.
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-slate-400">—</td>
                        <td className="py-3.5 px-3">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-[12px] font-medium">
                            Envíos
                          </span>
                        </td>
                        <td colSpan={2} className="py-3.5 pr-4 pl-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigateSubTab('envios-plazos');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-[#164e43] hover:text-[#164e43] text-[12.5px] font-medium text-slate-800 cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <span>Editar en Envíos y plazos</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>

                      {shippingGroupExpanded &&
                        filteredAutoFaqs.map((item) => (
                          <tr
                            key={item.id}
                            onClick={() => setInspectAutoFaq(item)}
                            className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                          >
                            <td className="py-3 pl-4 pr-2" />
                            <td className="py-3 px-3 pl-5">
                              <div className="flex items-start gap-2.5">
                                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <p className="font-semibold text-[13.5px] text-slate-900">
                                    {item.question}
                                  </p>
                                  <p className="text-[12.5px] text-slate-500 line-clamp-1 mt-0.5">
                                    {item.answer}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-slate-400">—</td>
                            <td className="py-3 px-3">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-[12px] font-medium">
                                Envíos
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <StatusBadge status="activo" />
                            </td>
                            <td className="py-3 pr-4 pl-2" />
                          </tr>
                        ))}
                    </>
                  )}
                </>
              )}

              {/* Footer Summary Row */}
              <tr className="bg-slate-50/40">
                <td colSpan={6} className="py-3 px-4 text-[13px] text-slate-600 rounded-b-2xl">
                  <span className="font-medium">Total de preguntas frecuentes</span>
                  <span className="ml-2 inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200/70 text-slate-700 text-[12px] font-semibold">
                    {totalVisible}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Empty shipping zones hint if none configured */}
      {activeShippingZones.length === 0 && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12.5px] text-amber-900">
            Aún no tienes zonas de envío activas. Configura tus modalidades en Envíos y plazos para que {sellerName} genere y responda las preguntas automáticas de envíos y cobertura.
          </p>
          <button
            type="button"
            onClick={() => onNavigateSubTab('envios-plazos')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-[12px] font-semibold text-amber-900 cursor-pointer shrink-0"
          >
            <span>Editar en Envíos y plazos</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Aprende en 3 minutos footer */}
      <div className="pt-4 border-t border-slate-200/80 space-y-3">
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
              <span className="inline-flex px-2 py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] text-[11px] font-semibold">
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
              className="w-full max-w-[540px] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[88dvh] overflow-hidden animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 pt-6 pb-4 overflow-y-auto space-y-5">
                <div>
                  <h3 className="text-[20px] font-bold text-slate-900 leading-snug">
                    {inspectAutoFaq.question}
                  </h3>
                  <p className="text-[13.5px] text-slate-500 mt-0.5">
                    Pregunta generada por tu vendedor
                  </p>
                </div>

                {/* Theme-tinted automated info box */}
                <div className="rounded-2xl bg-[#ecfdf5]/85 border border-[#164e43]/20 p-4 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-full bg-white border border-[#164e43]/15 flex items-center justify-center shrink-0 text-[#164e43] shadow-2xs">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-slate-900">
                      Tu vendedor escribe esta respuesta solo
                    </p>
                    <p className="text-[13px] text-slate-600 mt-1 leading-relaxed">
                      La arma con lo que tienes configurado en Envíos y plazos. Cambia el dato ahí y la respuesta se actualiza al publicar.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectAutoFaq(null);
                        onNavigateSubTab('envios-plazos');
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-[13px] font-semibold cursor-pointer transition-colors"
                    >
                      <span>Editar en Envíos y plazos</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                      Pregunta
                    </label>
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[13.5px] text-slate-600">
                      {inspectAutoFaq.question}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                      Respuesta que dará el vendedor
                    </label>
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[13.5px] text-slate-600 leading-relaxed">
                      {inspectAutoFaq.answer}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                      Categoría
                    </label>
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[13.5px] text-slate-600">
                      Envíos
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-100 bg-white flex justify-end">
                <button
                  type="button"
                  onClick={() => setInspectAutoFaq(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[13.5px] font-medium text-slate-700 cursor-pointer"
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
            onClick={closeAddEditModal}
          >
            <form
              onSubmit={handleSaveFaq}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[540px] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden animate-scale-in"
            >
              {/* Scrollable body */}
              <div className="px-6 pt-6 pb-5 overflow-y-auto space-y-4">
                <div>
                  <h3 className="text-[20px] font-bold text-slate-900">
                    {editingModalFaq ? 'Editar' : 'Añadir'}
                  </h3>
                  <p className="text-[13.5px] text-slate-500 mt-0.5">
                    Lo que tu vendedor IA necesita saber para responder con precisión.
                  </p>
                </div>

                {/* Categoría & Estado de la pregunta */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Categoría custom dropdown */}
                  <div className="relative" ref={modalCatRef}>
                    <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                      Categoría
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setModalCategoryDropdownOpen((v) => !v);
                        setModalStatusDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border bg-white text-[13.5px] cursor-pointer transition-colors ${
                        modalCategoryDropdownOpen
                          ? 'border-[#164e43] ring-2 ring-[#164e43]/10'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className={formCategory ? 'text-slate-900' : 'text-slate-400'}>
                        {formCategory || 'Seleccionar'}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    {modalCategoryDropdownOpen && (
                      <div className="absolute left-0 top-[74px] z-50 w-full rounded-2xl border border-slate-200 bg-white shadow-xl py-1.5">
                        <div className="max-h-52 overflow-y-auto px-1.5 space-y-0.5">
                          {allCategories.map((cat) => {
                            const selected = formCategory === cat;
                            return (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => {
                                  setFormCategory(cat);
                                  setModalCategoryDropdownOpen(false);
                                  setIsCreatingCategory(false);
                                }}
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] cursor-pointer text-left ${
                                  selected
                                    ? 'bg-[#ecfdf5] text-[#164e43] font-medium'
                                    : 'text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                <span className="truncate">{cat}</span>
                                {selected && <Check className="w-3.5 h-3.5 text-[#164e43]" />}
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-1.5 pt-1.5 border-t border-slate-100 px-2 pb-1">
                          {isCreatingCategory ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                autoFocus
                                value={newCategoryName}
                                onChange={(e) => setNewCategoryName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleCreateCategoryConfirm();
                                  } else if (e.key === 'Escape') {
                                    setIsCreatingCategory(false);
                                    setNewCategoryName('');
                                  }
                                }}
                                placeholder="Nombre de la categoría"
                                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-[#164e43] text-[13px] text-slate-900 placeholder:text-slate-400 outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleCreateCategoryConfirm}
                                disabled={!newCategoryName.trim()}
                                aria-label="Confirmar nueva categoría"
                                className="p-1.5 rounded-lg text-[#164e43] hover:bg-[#ecfdf5] disabled:opacity-40 cursor-pointer"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setIsCreatingCategory(true)}
                              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13.5px] font-medium text-[#164e43] hover:bg-[#ecfdf5]/70 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Crear categoría</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Estado de la pregunta custom dropdown */}
                  <div className="relative" ref={modalStatusRef}>
                    <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                      Estado de la pregunta
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setModalStatusDropdownOpen((v) => !v);
                        setModalCategoryDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border bg-white text-[13.5px] cursor-pointer transition-colors ${
                        modalStatusDropdownOpen
                          ? 'border-[#164e43] ring-2 ring-[#164e43]/10'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="text-slate-900">
                        {formStatus === 'activo'
                          ? 'Activo'
                          : formStatus === 'pausado'
                            ? 'Pausado'
                            : 'Borrador'}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    {modalStatusDropdownOpen && (
                      <div className="absolute left-0 top-[74px] z-50 w-full rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 space-y-0.5">
                        {(
                          [
                            ['activo', 'Activo'],
                            ['pausado', 'Pausado'],
                            ['borrador', 'Borrador'],
                          ] as const
                        ).map(([stKey, stLabel]) => {
                          const selected = formStatus === stKey;
                          return (
                            <button
                              key={stKey}
                              type="button"
                              onClick={() => {
                                setFormStatus(stKey);
                                setModalStatusDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13.5px] cursor-pointer ${
                                selected
                                  ? 'bg-[#ecfdf5] text-[#164e43] font-medium'
                                  : 'text-slate-800 hover:bg-slate-50'
                              }`}
                            >
                              <span>{stLabel}</span>
                              {selected && <Check className="w-4 h-4 text-[#164e43]" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Pregunta */}
                <div>
                  <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                    Pregunta
                  </label>
                  <input
                    type="text"
                    value={formQuestion}
                    onChange={(e) => setFormQuestion(e.target.value)}
                    placeholder="¿La calidad de los productos es buena?"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] transition-colors"
                  />
                </div>

                {/* Respuesta */}
                <div>
                  <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                    Respuesta
                  </label>
                  <textarea
                    rows={3}
                    value={formAnswer}
                    onChange={(e) => setFormAnswer(e.target.value)}
                    placeholder="Sí, todos nuestros productos son originales y de alta calidad. Revisamos cada artículo uno por uno y, si algo sale defectuoso, lo cambiamos sin costo."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#164e43] transition-colors resize-none leading-relaxed"
                  />
                </div>

                {/* Etiquetas (opcional) */}
                <div>
                  <label className="block text-[13px] font-medium text-slate-800 mb-1.5">
                    Etiquetas (opcional)
                  </label>
                  <div className="w-full px-3 py-2 rounded-xl border border-slate-200 focus-within:border-[#164e43] bg-white flex flex-wrap items-center gap-1.5 min-h-[44px] transition-colors">
                    {formTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/15 text-[12.5px] font-medium"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFormTags((prev) => prev.filter((item) => item !== tag))
                          }
                          aria-label={`Quitar etiqueta ${tag}`}
                          className="text-[#164e43]/70 hover:text-[#164e43] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={tagDraftInput}
                      onChange={(e) => setTagDraftInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          commitPendingTag(tagDraftInput);
                        } else if (e.key === 'Backspace' && !tagDraftInput && formTags.length > 0) {
                          setFormTags((prev) => prev.slice(0, -1));
                        }
                      }}
                      onBlur={() => {
                        if (tagDraftInput.trim()) commitPendingTag(tagDraftInput);
                      }}
                      placeholder={
                        formTags.length === 0 ? 'Escribe una etiqueta y presiona Enter' : ''
                      }
                      className="flex-1 min-w-[140px] py-0.5 text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none bg-transparent"
                    />
                  </div>
                  {formTags.length === 0 && (
                    <p className="text-[12px] text-slate-400 mt-1.5">
                      Aún no agregaste etiquetas.
                    </p>
                  )}
                </div>

                {/* Multimedia (opcional) */}
                <div className="space-y-2.5">
                  <label className="block text-[13px] font-medium text-slate-800">
                    Multimedia (opcional)
                  </label>

                  {/* Attached media preview card */}
                  {formMediaUrl && (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'image' ? (
                            <img
                              src={formMediaUrl}
                              alt={formMediaLabel || 'Vista previa'}
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200/80 shrink-0 bg-slate-100"
                            />
                          ) : inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'video' ? (
                            <div className="w-11 h-11 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                              <Film className="w-5 h-5" />
                            </div>
                          ) : inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'audio' ? (
                            <div className="w-11 h-11 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                              <Music className="w-5 h-5" />
                            </div>
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-[#ecfdf5] text-[#164e43] flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold text-slate-900 truncate">
                              {formMediaLabel || 'Archivo adjunto'}
                            </p>
                            <p className="text-[12px] text-slate-500">
                              {mediaTypeLabel(
                                inferMediaType(formMediaType, formMediaLabel, formMediaUrl)
                              )}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setFormMediaUrl('');
                            setFormMediaLabel('');
                            setFormMediaType(undefined);
                            setMediaError(null);
                          }}
                          aria-label="Quitar archivo multimedia"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'audio' && (
                        <audio controls src={formMediaUrl} className="w-full h-8" />
                      )}
                      {inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'video' && (
                        <video
                          controls
                          src={formMediaUrl}
                          className="w-full max-h-40 rounded-lg bg-black"
                        />
                      )}
                    </div>
                  )}

                  {/* Grabar audio button or active recorder */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={mediaUploading}
                      onClick={() => void handleStartOrStopAudioRecord()}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                        isRecordingAudio
                          ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {isRecordingAudio ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-rose-600 text-rose-600" />
                          <span>Detener ({formatTimer(recordingSeconds)})</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-4 h-4 text-slate-600" />
                          <span>Grabar audio</span>
                        </>
                      )}
                    </button>

                    {isRecordingAudio && (
                      <button
                        type="button"
                        onClick={() => stopActiveRecorderStream(true)}
                        className="px-3 py-2 rounded-xl text-[12.5px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Cancelar grabación
                      </button>
                    )}
                  </div>

                  {/* Dashed upload dropzone */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.mp4,.mp3,.m4a,.ogg,.aac,.pdf,image/jpeg,image/png,video/mp4,audio/mpeg,audio/mp4,audio/ogg,audio/aac,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleUploadSelectedFile(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={mediaUploading || isRecordingAudio}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (mediaUploading || isRecordingAudio) return;
                      const f = e.dataTransfer.files?.[0];
                      if (f) void handleUploadSelectedFile(f);
                    }}
                    className="w-full rounded-xl border border-dashed border-slate-300 hover:border-[#164e43] hover:bg-[#ecfdf5]/30 bg-white py-3 px-4 flex items-center justify-center gap-2 text-[13.5px] font-medium text-slate-800 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span>
                      {mediaUploading
                        ? 'Subiendo archivo...'
                        : 'Subir imagen, video, audio o PDF'}
                    </span>
                  </button>

                  {mediaError && (
                    <p className="text-[12px] font-medium text-rose-600">{mediaError}</p>
                  )}

                  <div className="flex items-start gap-2 text-[12px] text-slate-500 leading-snug pt-0.5">
                    <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      Formatos permitidos: JPG, PNG, MP4, MP3, M4A, OGG, AAC, PDF. Tamaño máximo: 5 MB imágenes, 16 MB videos y audios, 100 MB PDFs.
                    </span>
                  </div>
                </div>
              </div>

              {/* Pinned footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-white flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeAddEditModal}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[13.5px] font-medium text-slate-700 cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!canSaveFaq}
                  className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:bg-[#164e43]/40 disabled:cursor-not-allowed text-white text-[13.5px] font-semibold cursor-pointer transition-colors"
                >
                  Guardar pregunta frecuente
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Portaled Row Status Dropdown */}
      {openStatusMenu &&
        (() => {
          const targetFaq = faqs.find((f) => f.id === openStatusMenu.id);
          if (!targetFaq) return null;
          const rowStatus = resolveFaqStatus(targetFaq);
          return createPortal(
            <div
              data-faq-row-status
              style={{ top: openStatusMenu.top, left: openStatusMenu.left }}
              className="fixed z-[160] w-36 rounded-xl border border-slate-200 bg-white shadow-xl p-1 space-y-0.5"
            >
              {(
                [
                  ['activo', 'Activo'],
                  ['pausado', 'Pausado'],
                  ['borrador', 'Borrador'],
                ] as const
              ).map(([stKey, stLabel]) => (
                <button
                  key={stKey}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUpdateFaqStatus(targetFaq.id, stKey);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer ${
                    rowStatus === stKey
                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{stLabel}</span>
                  {rowStatus === stKey && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>,
            document.body
          );
        })()}

      {/* Portaled Row Actions (...) Menu */}
      {openActionMenu &&
        (() => {
          const targetFaq = faqs.find((f) => f.id === openActionMenu.id);
          if (!targetFaq) return null;
          return createPortal(
            <div
              data-faq-row-menu
              style={{ top: openActionMenu.top, right: openActionMenu.right }}
              className="fixed z-[160] w-44 rounded-2xl border border-slate-200 bg-white shadow-xl py-1.5 px-1.5"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenActionMenu(null);
                  openEditModal(targetFaq);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Pencil className="w-4 h-4 text-slate-500" />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDuplicateFaq(targetFaq);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-4 h-4 text-slate-500" />
                <span>Duplicar</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteFaq(targetFaq.id);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar</span>
              </button>
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
