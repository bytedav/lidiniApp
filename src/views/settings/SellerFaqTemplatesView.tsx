import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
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
import { Button } from '../../components/ui/button';
import { Checkbox } from '../../components/ui/checkbox';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../../components/ui/empty';
import { FileUpload } from '../../components/ui/file-upload';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '../../components/ui/input-group';
import { AudioPlayerBox, VideoPlayerBox } from '../../components/MediaPlayers';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui/table';
import { Textarea } from '../../components/ui/textarea';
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
import { resolveStorePermissions } from '../../utils/rolePermissions';
import { formatPriceNumber } from '../../utils/formatMoney';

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

type StatusBadgeProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  status: FaqStatus;
  interactive?: boolean;
};

const StatusBadge = React.forwardRef<HTMLButtonElement, StatusBadgeProps>(
  ({ status, interactive = false, className = '', ...props }, ref) => {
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
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${styles}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
          <span>{label}</span>
        </span>
      );
    }

    return (
      <button
        ref={ref}
        type="button"
        {...props}
        className={`relative before:absolute before:-inset-y-2 before:-inset-x-1 md:before:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium cursor-pointer transition-colors hover:brightness-95 ${styles} ${className}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        <span>{label}</span>
        <ChevronDown className="w-3.5 h-3.5 md:w-3 md:h-3 opacity-80" />
      </button>
    );
  }
);
StatusBadge.displayName = 'StatusBadge';

export const SellerFaqView: React.FC<SellerFaqViewProps> = ({ settings, onNavigateSubTab }) => {
  const perms = resolveStorePermissions(settings);
  const canEdit = perms.canConfigureSellerAgent;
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
  const [shippingGroupExpanded, setShippingGroupExpanded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  // Modal category popover
  const [modalCategoryDropdownOpen, setModalCategoryDropdownOpen] = useState(false);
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
    if (!canEdit) return;
    setFaqs(next);
    saveWorkspaceConfigSection(settings.username, 'faqs', next);
    markSellerDraftDirty(settings.username, true);
    setHasPendingFaqChanges(true);
  };

  const handlePublishFaqs = async () => {
    if (!canEdit || isPublishingFaqs) return;
    setIsPublishingFaqs(true);
    try {
      const stamp = new Date().toISOString();
      const ok = await publishAgentSnapshot(settings.username, stamp, settings.id);
      if (!ok) {
        notifyAction('No se pudieron publicar los cambios en el servidor. Inténtalo de nuevo.', 'error');
        return;
      }
      setHasPendingFaqChanges(false);
      setShippingGroupExpanded(false);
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
            ? ` Pedido mínimo para envío: ${curSym} ${formatPriceNumber(Number(settings.minOrder.delivery), { trimZeroDecimals: true })}.`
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
                    ? 'Recojo en tienda'
                    : 'Personalizado / Otro');

          const costText =
            dt.costMode === 'gratis'
              ? 'gratis'
              : dt.costMode === 'fijo' && dt.fixedCost != null
                ? `${curSym} ${formatPriceNumber(Number(dt.fixedCost), { trimZeroDecimals: true })}`
                : dt.costMode === 'rango' && dt.minCost != null
                  ? dt.maxCost != null
                    ? `${curSym} ${formatPriceNumber(Number(dt.minCost), { trimZeroDecimals: true })} - ${curSym} ${formatPriceNumber(Number(dt.maxCost), { trimZeroDecimals: true })}`
                    : `desde ${curSym} ${formatPriceNumber(Number(dt.minCost), { trimZeroDecimals: true })}`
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
          if (dt.freeShippingFrom) {
            extras.push(
              `gratis desde ${curSym} ${formatPriceNumber(Number(dt.freeShippingFrom), { trimZeroDecimals: true })}`
            );
          }
          if (dt.paymentAhead) {
            extras.push(
              dt.allowPartialPayments && dt.partialPaymentMin
                ? `requiere adelanto mínimo de ${
                    dt.partialPaymentUnit === 'S/'
                      ? `${curSym} ${formatPriceNumber(Number(dt.partialPaymentMin), { trimZeroDecimals: true })}`
                      : `${dt.partialPaymentMin}%`
                  }`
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

  type VirtualFaqRow =
    | { kind: 'custom'; key: string; faq: CustomFaqItem }
    | { kind: 'auto_header'; key: string }
    | { kind: 'auto_item'; key: string; item: AutoShippingFaq };

  const virtualFaqRows = useMemo<VirtualFaqRow[]>(() => {
    const rows: VirtualFaqRow[] = filteredCustomFaqs.map((faq) => ({
      kind: 'custom',
      key: faq.id,
      faq,
    }));
    if (filteredAutoFaqs.length > 0) {
      rows.push({ kind: 'auto_header', key: '__auto_header__' });
      if (shippingGroupExpanded) {
        filteredAutoFaqs.forEach((item) => {
          rows.push({ kind: 'auto_item', key: item.id, item });
        });
      }
    }
    return rows;
  }, [filteredCustomFaqs, filteredAutoFaqs, shippingGroupExpanded]);

  const shouldVirtualizeFaqTable = virtualFaqRows.length > 20;
  const faqTableScrollRef = useRef<HTMLDivElement>(null);
  const faqRowVirtualizer = useVirtualizer({
    count: shouldVirtualizeFaqTable ? virtualFaqRows.length : 0,
    getScrollElement: () => faqTableScrollRef.current,
    estimateSize: () => 60,
    overscan: 8,
    getItemKey: (index) => virtualFaqRows[index]?.key ?? index,
  });

  const faqVirtualItems = shouldVirtualizeFaqTable ? faqRowVirtualizer.getVirtualItems() : [];
  const faqPaddingTop = faqVirtualItems.length > 0 ? faqVirtualItems[0].start : 0;
  const faqPaddingBottom =
    faqVirtualItems.length > 0
      ? Math.max(0, faqRowVirtualizer.getTotalSize() - faqVirtualItems[faqVirtualItems.length - 1].end)
      : 0;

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
    setIsCreatingCategory(false);
    setIsAddModalOpen(false);
  };

  const openAddModal = () => {
    if (!canEdit) return;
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
    setIsCreatingCategory(false);
    setNewCategoryName('');
    setIsAddModalOpen(true);
  };

  const handleDuplicateFaq = (item: CustomFaqItem) => {
    if (!canEdit) return;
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
    notifyAction('Instrucción duplicada', 'success');
  };

  const handleDeleteFaq = (id: string) => {
    if (!canEdit) return;
    persistFaqs(faqs.filter((f) => f.id !== id));
    setSelectedIds((prev) => prev.filter((item) => item !== id));
    notifyAction('Instrucción eliminada', 'success');
  };

  const handleUpdateFaqStatus = (id: string, nextStatus: FaqStatus) => {
    if (!canEdit) return;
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
  };

  const handleBulkStatus = (nextStatus: FaqStatus) => {
    if (!canEdit || selectedIds.length === 0) return;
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
    if (!canEdit || selectedIds.length === 0) return;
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
    if (!canEdit || !canSaveFaq) return;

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

  return (
    <div className="w-full space-y-2.5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div>
          <h1 className="text-[1.375rem] md:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
            Preguntas frecuentes
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!canEdit ? (
            <span className="inline-flex items-center px-2.5 py-1 md:py-0.5 rounded-full border border-slate-200 bg-slate-100 text-xs md:text-[0.71875rem] font-semibold text-slate-600">
              Solo lectura · Rol Usuario
            </span>
          ) : (
            <>
              {hasPendingFaqChanges && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPublishingFaqs}
                  onClick={handlePublishFaqs}
                  className="h-11 md:h-9 px-3.5 md:px-3 rounded-xl border-[#164e43]/30 bg-[#ecfdf5] hover:bg-[#d1fae5]/70 text-[#164e43] text-sm md:text-[0.78125rem] font-semibold cursor-pointer"
                >
                  <span>{isPublishingFaqs ? 'Publicando...' : 'Publicar cambios'}</span>
                </Button>
              )}
              <Button
                type="button"
                onClick={openAddModal}
                className="h-11 md:h-9 px-3.5 md:px-3 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold shadow-2xs cursor-pointer"
              >
                <Plus className="w-5 h-5 md:w-4 md:h-4" strokeWidth={2.2} />
                <span>Agregar instrucción</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Search Bar */}
      <InputGroup className="h-11 md:h-9 rounded-xl border-slate-200 bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#164e43] has-[[data-slot=input-group-control]:focus-visible]:ring-0">
        <InputGroupAddon align="inline-start" className="pl-3 text-slate-400">
          <Search className="w-5 h-5 md:w-4 md:h-4" />
        </InputGroupAddon>
        <InputGroupInput
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar instrucciones..."
          className="text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400"
        />
        {searchQuery && (
          <InputGroupAddon align="inline-end" className="pr-2">
            <InputGroupButton
              size="icon-xs"
              aria-label="Limpiar búsqueda"
              onClick={() => setSearchQuery('')}
              className="h-11 w-11 md:h-7 md:w-7 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 relative">
        <span className="text-sm md:text-[0.8125rem] text-slate-500 font-medium">Filtros:</span>

        {/* Categorías filter */}
        <Popover open={categoryFilterOpen} onOpenChange={setCategoryFilterOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={`h-11 md:h-[2.125rem] gap-2 px-3.5 py-1.5 rounded-xl text-sm md:text-[0.8125rem] font-medium cursor-pointer shadow-none ${
                categoryFilterOpen || selectedCategories.length > 0
                  ? 'border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43] hover:bg-[#ecfdf5]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>
                Categorías{selectedCategories.length > 0 ? ` (${selectedCategories.length})` : ''}
              </span>
              <ChevronDown className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 max-w-[calc(100vw-1.5rem)] rounded-2xl border-slate-200 bg-white p-1.5 shadow-xl space-y-0.5">
            {allCategories.map((cat) => {
              const checked = selectedCategories.includes(cat);
              return (
                <label
                  key={cat}
                  className="min-h-11 md:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-slate-50 text-sm md:text-[0.8125rem] text-slate-800 cursor-pointer"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() =>
                      setSelectedCategories((prev) =>
                        prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
                      )
                    }
                    className="border-slate-300 data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
                  />
                  <span className="truncate">{cat}</span>
                </label>
              );
            })}
          </PopoverContent>
        </Popover>

        {/* Estado filter */}
        <Select
          value={statusFilter}
          onValueChange={(val) => setStatusFilter(val as 'all' | FaqStatus)}
        >
          <SelectTrigger
            className={`w-auto min-w-[7.25rem] h-11 md:h-[2.125rem] px-3.5 py-1.5 rounded-xl border text-base md:text-[0.8125rem] font-medium cursor-pointer shadow-none focus:ring-0 ${
              statusFilter !== 'all'
                ? 'border-[#164e43] bg-[#ecfdf5]/70 text-[#164e43]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent className="rounded-2xl border-slate-200 bg-white shadow-xl">
            <SelectItem value="all" className="rounded-xl text-sm md:text-[0.8125rem] cursor-pointer">
              Estado: Todos
            </SelectItem>
            <SelectItem value="activo" className="rounded-xl text-sm md:text-[0.8125rem] cursor-pointer">
              Estado: Activo
            </SelectItem>
            <SelectItem value="pausado" className="rounded-xl text-sm md:text-[0.8125rem] cursor-pointer">
              Estado: Pausado
            </SelectItem>
            <SelectItem value="borrador" className="rounded-xl text-sm md:text-[0.8125rem] cursor-pointer">
              Estado: Borrador
            </SelectItem>
          </SelectContent>
        </Select>

        {(selectedCategories.length > 0 || statusFilter !== 'all' || searchQuery) && (
          <Button
            type="button"
            variant="link"
            onClick={() => {
              setSelectedCategories([]);
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="min-h-11 md:min-h-0 h-auto px-2 md:px-0 py-0 text-sm md:text-[0.78125rem] font-semibold text-[#164e43] hover:underline cursor-pointer ml-1"
          >
            Limpiar filtros
          </Button>
        )}
      </div>

      {/* Bulk selection bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-[#164e43]/25 bg-[#ecfdf5]/80 px-3.5 py-2.5 md:py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm md:text-[0.78125rem] font-semibold text-[#164e43]">
            {selectedIds.length}{' '}
            {selectedIds.length === 1 ? 'instrucción seleccionada' : 'instrucciones seleccionadas'}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleBulkStatus('activo')}
              className="min-h-11 md:min-h-0 h-auto px-3 md:px-2.5 py-1.5 md:py-1 rounded-lg bg-white border-slate-200 hover:border-emerald-500 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Activar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleBulkStatus('pausado')}
              className="min-h-11 md:min-h-0 h-auto px-3 md:px-2.5 py-1.5 md:py-1 rounded-lg bg-white border-slate-200 hover:border-amber-500 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Pausar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleBulkStatus('borrador')}
              className="min-h-11 md:min-h-0 h-auto px-3 md:px-2.5 py-1.5 md:py-1 rounded-lg bg-white border-slate-200 hover:border-slate-400 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Pasar a borrador
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBulkDelete}
              className="min-h-11 md:min-h-0 h-auto px-3 md:px-2.5 py-1.5 md:py-1 rounded-lg bg-white border-rose-200 hover:bg-rose-50 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
            >
              Eliminar
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
              className="min-h-11 md:min-h-0 h-auto text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 md:px-2 py-1.5 md:py-1 cursor-pointer"
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div
          ref={faqTableScrollRef}
          className={
            shouldVirtualizeFaqTable
              ? 'relative w-full overflow-auto max-h-[68vh]'
              : 'relative w-full overflow-x-auto'
          }
        >
          <Table noWrapper className="min-w-[45rem]">
            <TableHeader className={shouldVirtualizeFaqTable ? 'sticky top-0 z-10 bg-slate-50' : undefined}>
              <TableRow className="border-b border-slate-200/80 bg-slate-50/70 hover:bg-slate-50/70 text-xs font-semibold text-slate-800">
                <TableHead className="py-2 pl-3.5 pr-2 w-10">
                  {canEdit && (
                    <Checkbox
                      checked={allVisibleSelected}
                      onCheckedChange={toggleSelectAllVisible}
                      aria-label="Seleccionar todas las instrucciones"
                      className="border-slate-300 data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
                    />
                  )}
                </TableHead>
                <TableHead className="py-2 px-2.5 text-slate-800 font-semibold">
                  Preguntas frecuentes
                </TableHead>
                <TableHead className="py-2 px-2.5 w-44 text-slate-800 font-semibold">
                  Multimedia
                </TableHead>
                <TableHead className="py-2 px-2.5 w-36 text-slate-800 font-semibold">
                  Categoría
                </TableHead>
                <TableHead className="py-2 px-2.5 w-36 text-slate-800 font-semibold">
                  Estado
                </TableHead>
                <TableHead className="py-2 pr-3.5 pl-2 w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-slate-100 text-sm md:text-[0.8125rem]">
              {totalVisible === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="p-0">
                    <Empty className="py-6 px-4 border-0 gap-1.5">
                      <EmptyHeader>
                        <EmptyMedia variant="icon" className="bg-slate-100 text-slate-500">
                          <FileText className="w-5 h-5" />
                        </EmptyMedia>
                        <EmptyTitle className="text-sm md:text-[0.84375rem]">Sin instrucciones</EmptyTitle>
                        <EmptyDescription className="text-xs md:text-[0.78125rem]">
                          No hay preguntas que coincidan con el filtro actual.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {shouldVirtualizeFaqTable && faqPaddingTop > 0 && (
                    <TableRow aria-hidden="true" className="border-0 hover:bg-transparent">
                      <TableCell colSpan={6} style={{ height: `${faqPaddingTop}px`, padding: 0 }} />
                    </TableRow>
                  )}
                  {(shouldVirtualizeFaqTable
                    ? faqVirtualItems.map((vr) => ({
                        row: virtualFaqRows[vr.index],
                        index: vr.index,
                      }))
                    : virtualFaqRows.map((row, index) => ({ row, index }))
                  ).map(({ row, index }) => {
                    if (!row) return null;
                    if (row.kind === 'custom') {
                      const faq = row.faq;
                      const rowStatus = resolveFaqStatus(faq);
                      const checked = selectedIds.includes(faq.id);
                      const rowMediaType = faq.mediaUrl
                        ? inferMediaType(faq.mediaType, faq.mediaLabel, faq.mediaUrl)
                        : null;

                      return (
                        <TableRow
                          key={faq.id}
                          data-index={shouldVirtualizeFaqTable ? index : undefined}
                          ref={shouldVirtualizeFaqTable ? faqRowVirtualizer.measureElement : undefined}
                          className="hover:bg-slate-50/60 transition-colors group border-slate-100"
                        >
                      <TableCell className="py-2.5 pl-3.5 pr-2 align-middle">
                        {canEdit && (
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleSelectRow(faq.id)}
                            aria-label={`Seleccionar ${faq.question}`}
                            className="border-slate-300 data-[state=checked]:bg-[#164e43] data-[state=checked]:border-[#164e43]"
                          />
                        )}
                      </TableCell>

                      <TableCell
                        className={`py-2.5 px-2.5 ${canEdit ? 'cursor-pointer' : ''}`}
                        onClick={() => {
                          if (canEdit) openEditModal(faq);
                        }}
                      >
                        <p className="font-semibold text-sm md:text-[0.8125rem] text-slate-900 whitespace-normal">
                          {faq.question}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5 whitespace-normal">
                          {faq.answer}
                        </p>
                      </TableCell>

                      <TableCell className="py-2.5 px-2.5 text-slate-500">
                        {faq.mediaUrl && rowMediaType ? (
                          <a
                            href={faq.mediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex min-h-11 md:min-h-0 items-center gap-2 max-w-[10.625rem] px-2 py-1 rounded-lg border border-slate-200/80 bg-slate-50/70 hover:border-[#164e43]/40 transition-colors"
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
                            <span className="truncate text-xs font-medium text-slate-700">
                              {faq.mediaLabel || mediaTypeLabel(rowMediaType)}
                            </span>
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </TableCell>

                      <TableCell className="py-2 px-2.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-xs font-medium">
                          {faq.category}
                        </span>
                      </TableCell>

                      <TableCell className="py-2 px-2.5">
                        {canEdit ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <StatusBadge status={rowStatus} interactive />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="start"
                              className="w-36 rounded-xl border-slate-200 bg-white shadow-xl p-1"
                            >
                              {(
                                [
                                  ['activo', 'Activo'],
                                  ['pausado', 'Pausado'],
                                  ['borrador', 'Borrador'],
                                ] as const
                              ).map(([stKey, stLabel]) => (
                                <DropdownMenuItem
                                  key={stKey}
                                  onSelect={() => handleUpdateFaqStatus(faq.id, stKey)}
                                  className={`flex items-center justify-between px-2.5 py-2 md:py-1.5 rounded-lg text-sm md:text-[0.78125rem] cursor-pointer ${
                                    rowStatus === stKey
                                      ? 'bg-[#ecfdf5] text-[#164e43] font-semibold focus:bg-[#ecfdf5] focus:text-[#164e43]'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  <span>{stLabel}</span>
                                  {rowStatus === stKey && <Check className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#164e43]" />}
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : (
                          <StatusBadge status={rowStatus} />
                        )}
                      </TableCell>

                      <TableCell className="py-2 pr-3.5 pl-2 text-right">
                        {canEdit && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Acciones"
                                className="h-11 w-11 md:h-8 md:w-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <MoreHorizontal className="w-5 h-5 md:w-4 md:h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-44 rounded-2xl border-slate-200 bg-white shadow-xl p-1"
                            >
                              <DropdownMenuItem
                                onSelect={() => openEditModal(faq)}
                                className="flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-xl text-sm md:text-[0.78125rem] font-medium text-slate-700 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4 text-slate-500" />
                                <span>Editar</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => handleDuplicateFaq(faq)}
                                className="flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-xl text-sm md:text-[0.78125rem] font-medium text-slate-700 cursor-pointer"
                              >
                                <Copy className="w-4 h-4 text-slate-500" />
                                <span>Duplicar</span>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator className="my-1 bg-slate-100" />
                              <DropdownMenuItem
                                onSelect={() => handleDeleteFaq(faq.id)}
                                className="flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-xl text-sm md:text-[0.78125rem] font-medium text-rose-600 focus:text-rose-600 focus:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                                <span>Eliminar</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                        </TableRow>
                      );
                    }

                    if (row.kind === 'auto_header') {
                      return (
                        <TableRow
                          key="__auto_header__"
                          data-index={shouldVirtualizeFaqTable ? index : undefined}
                          ref={shouldVirtualizeFaqTable ? faqRowVirtualizer.measureElement : undefined}
                          className="bg-white hover:bg-slate-50/50 transition-colors cursor-pointer border-slate-100"
                          onClick={() => setShippingGroupExpanded((v) => !v)}
                        >
                          <TableCell className="py-2 pl-3.5 pr-2 align-middle">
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
                              className="w-11 h-11 md:w-7 md:h-7 rounded-full border border-slate-200 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              {shippingGroupExpanded ? (
                                <ChevronDown className="w-5 h-5 md:w-4 md:h-4" />
                              ) : (
                                <ChevronRight className="w-5 h-5 md:w-4 md:h-4" />
                              )}
                            </button>
                          </TableCell>
                          <TableCell className="py-2 px-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm md:text-[0.8125rem] text-slate-900">
                                Envíos y cobertura
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/15 text-xs md:text-[0.6875rem] font-semibold">
                                <Sparkles className="w-3.5 h-3.5 md:w-3 md:h-3" />
                                <span>Automáticas</span>
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 whitespace-normal">
                              {filteredAutoFaqs.length}{' '}
                              {filteredAutoFaqs.length === 1 ? 'pregunta' : 'preguntas'} · El vendedor las
                              arma con tus zonas, costos y datos de entrega.
                            </p>
                          </TableCell>
                          <TableCell className="py-2 px-2.5 text-slate-400">—</TableCell>
                          <TableCell className="py-2 px-2.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-xs font-medium">
                              Envíos
                            </span>
                          </TableCell>
                          <TableCell colSpan={2} className="py-2 pr-3.5 pl-2.5 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigateSubTab('envios-plazos');
                              }}
                              className="h-11 md:h-8 px-3 md:px-2.5 rounded-xl border-slate-200 bg-white hover:border-[#164e43] hover:text-[#164e43] text-xs font-medium text-slate-800 cursor-pointer whitespace-nowrap"
                            >
                              <span>Editar en Envíos y plazos</span>
                              <ExternalLink className="w-4 h-4 md:w-3.5 md:h-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    }

                    const item = row.item;
                    return (
                      <TableRow
                        key={item.id}
                        data-index={shouldVirtualizeFaqTable ? index : undefined}
                        ref={shouldVirtualizeFaqTable ? faqRowVirtualizer.measureElement : undefined}
                        onClick={() => setInspectAutoFaq(item)}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer border-slate-100"
                      >
                        <TableCell className="py-2 pl-3.5 pr-2" />
                        <TableCell className="py-2 px-2.5 pl-4">
                          <div className="flex items-start gap-2">
                            <Lock className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="font-semibold text-sm md:text-[0.8125rem] text-slate-900 whitespace-normal">
                                {item.question}
                              </p>
                              <p className="text-xs text-slate-500 line-clamp-1 mt-0.5 whitespace-normal">
                                {item.answer}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="py-2 px-2.5 text-slate-400">—</TableCell>
                        <TableCell className="py-2 px-2.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100/90 border border-slate-200/70 text-slate-700 text-xs font-medium">
                            Envíos
                          </span>
                        </TableCell>
                        <TableCell className="py-2 px-2.5">
                          <StatusBadge status="activo" />
                        </TableCell>
                        <TableCell className="py-2 pr-3.5 pl-2" />
                      </TableRow>
                    );
                  })}
                  {shouldVirtualizeFaqTable && faqPaddingBottom > 0 && (
                    <TableRow aria-hidden="true" className="border-0 hover:bg-transparent">
                      <TableCell colSpan={6} style={{ height: `${faqPaddingBottom}px`, padding: 0 }} />
                    </TableRow>
                  )}
                </>
              )}

              {/* Footer Summary Row */}
              <TableRow className="bg-slate-50/40 hover:bg-slate-50/40 border-0">
                <TableCell colSpan={6} className="py-2.5 md:py-2 px-3.5 text-xs md:text-[0.78125rem] text-slate-600">
                  <span className="font-medium">Total de preguntas frecuentes</span>
                  <span className="ml-2 inline-flex items-center justify-center px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200/70 text-slate-700 text-xs font-semibold">
                    {totalVisible}
                  </span>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Empty shipping zones hint if none configured */}
      {activeShippingZones.length === 0 && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 md:py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-sm md:text-[0.78125rem] text-amber-900">
            Aún no tienes zonas de envío activas. Configura tus modalidades en Envíos y plazos para que {sellerName} genere y responda las preguntas automáticas de envíos y cobertura.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigateSubTab('envios-plazos')}
            className="h-11 md:h-8 rounded-xl border-amber-300 bg-white hover:bg-amber-50 text-xs font-semibold text-amber-900 shrink-0 gap-1.5"
          >
            <span>Editar en Envíos y plazos</span>
            <ExternalLink className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </Button>
        </div>
      )}

      {/* Aprende en 3 minutos footer */}
      <div className="pt-3 border-t border-slate-200/80 space-y-2.5">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs md:text-[0.65625rem] font-bold uppercase tracking-wider text-[#164e43]">
            <IoSchoolOutline className="w-4 h-4 md:w-3.5 md:h-3.5" />
            <span>APRENDE EN 3 MINUTOS</span>
          </p>
          <h3 className="text-base md:text-[0.96875rem] font-bold text-slate-900 mt-0.5">
            Saca el máximo de tu vendedor
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-2.5">
          {[
            {
              title: `Cómo responde ${sellerName} los envíos`,
              desc: 'Sincroniza tus zonas y plazos para que nunca cotice tarifas desactualizadas.',
              action: () => onNavigateSubTab('envios-plazos'),
            },
            {
              title: 'Buenas prácticas de instrucciones',
              desc: 'Redacta respuestas directas sobre garantía, devoluciones y tallas.',
              action: () => {
                if (canEdit) openAddModal();
              },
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
              className="text-left rounded-2xl border border-slate-200/90 bg-white hover:border-[#164e43] p-3.5 transition-colors cursor-pointer space-y-1"
            >
              <span className="inline-flex px-2 py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] text-xs md:text-[0.65625rem] font-semibold">
                Guía práctica
              </span>
              <p className="text-sm md:text-[0.8125rem] font-bold text-slate-900">{card.title}</p>
              <p className="hidden md:block text-xs text-slate-500 leading-snug">{card.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Auto Shipping FAQ Inspect Modal */}
      <Dialog
        open={Boolean(inspectAutoFaq)}
        onOpenChange={(open) => {
          if (!open) setInspectAutoFaq(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)] max-w-[25rem] md:max-w-[35rem] rounded-2xl p-0 gap-0 overflow-hidden max-h-[88dvh] flex flex-col">
          <div className="px-4 pt-4 pb-3 overflow-y-auto space-y-3">
            <DialogHeader className="text-left space-y-1">
              <DialogTitle className="text-base md:text-lg font-bold text-slate-900 leading-snug">
                {inspectAutoFaq?.question}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Pregunta generada por tu vendedor
              </DialogDescription>
            </DialogHeader>

            {/* Theme-tinted automated info box */}
            <div className="rounded-2xl bg-[#ecfdf5]/85 border border-[#164e43]/20 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white border border-[#164e43]/15 flex items-center justify-center shrink-0 text-[#164e43] shadow-2xs">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900">
                  Tu vendedor escribe esta respuesta solo
                </p>
                <p className="hidden md:block text-[0.78125rem] text-slate-600 mt-0.5 leading-snug">
                  La arma con lo que tienes configurado en Envíos y plazos. Cambia el dato ahí y la respuesta se actualiza al publicar.
                </p>
                <Button
                  type="button"
                  onClick={() => {
                    setInspectAutoFaq(null);
                    onNavigateSubTab('envios-plazos');
                  }}
                  className="mt-2.5 h-11 md:h-9 px-3.5 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.78125rem] font-semibold gap-1.5 select-none active:scale-[0.98]"
                >
                  <span>Editar en Envíos y plazos</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <Label className="block text-[0.78125rem] font-medium text-slate-800 mb-1">
                  Pregunta
                </Label>
                <div className="px-3 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[0.8125rem] text-slate-600">
                  {inspectAutoFaq?.question}
                </div>
              </div>
              <div>
                <Label className="block text-[0.78125rem] font-medium text-slate-800 mb-1">
                  Respuesta que dará el vendedor
                </Label>
                <div className="px-3 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[0.8125rem] text-slate-600 leading-snug">
                  {inspectAutoFaq?.answer}
                </div>
              </div>
              <div>
                <Label className="block text-[0.78125rem] font-medium text-slate-800 mb-1">
                  Categoría
                </Label>
                <div className="px-3 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 text-[0.8125rem] text-slate-600">
                  Envíos
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex-col-reverse sm:flex-row px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-white sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInspectAutoFaq(null)}
              className="w-full sm:w-auto h-12 md:h-9 rounded-xl border-slate-200 bg-white hover:bg-slate-50 text-sm md:text-[0.8125rem] font-medium text-slate-700 select-none active:scale-[0.98]"
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit FAQ Modal */}
      <Dialog
        open={isAddModalOpen}
        onOpenChange={(open) => {
          if (!open) closeAddEditModal();
        }}
      >
        <DialogContent className="h-dvh w-full max-w-none rounded-none md:h-auto md:max-h-[90dvh] md:max-w-[36rem] md:rounded-2xl p-0 gap-0 overflow-hidden flex flex-col">
          <form onSubmit={handleSaveFaq} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {/* Scrollable body */}
            <div className="flex-1 min-h-0 px-4 pt-[max(1rem,env(safe-area-inset-top))] md:pt-4 pb-3 overflow-y-auto space-y-3">
              <DialogHeader className="text-left space-y-1">
                <DialogTitle className="text-base md:text-lg font-bold text-slate-900">
                  {editingModalFaq ? 'Editar' : 'Añadir'}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Lo que tu vendedor IA necesita saber para responder con precisión.
                </DialogDescription>
              </DialogHeader>

              {/* Categoría & Estado de la pregunta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Categoría Popover */}
                <div>
                  <Label className="block text-[0.8125rem] font-medium text-slate-800 mb-1.5">
                    Categoría
                  </Label>
                  <Popover
                    open={modalCategoryDropdownOpen}
                    onOpenChange={(open) => {
                      setModalCategoryDropdownOpen(open);
                      if (!open) {
                        setIsCreatingCategory(false);
                      }
                    }}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className={`w-full justify-between px-3.5 h-11 md:h-9 rounded-xl border bg-white text-base md:text-[0.84375rem] font-normal shadow-none select-none active:scale-[0.99] ${
                          modalCategoryDropdownOpen
                            ? 'border-[#164e43] ring-2 ring-[#164e43]/10'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <span className={formCategory ? 'text-slate-900' : 'text-slate-400'}>
                          {formCategory || 'Seleccionar'}
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[var(--radix-popover-trigger-width)] max-w-[calc(100vw-1.5rem)] rounded-2xl border-slate-200 p-1.5 shadow-xl"
                    >
                      <div className="max-h-52 overflow-y-auto space-y-0.5">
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
                              className={`w-full min-h-11 md:min-h-9 flex items-center justify-between px-3 py-2 md:py-1.5 rounded-xl text-sm md:text-[0.84375rem] cursor-pointer text-left select-none active:scale-[0.99] ${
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

                      <div className="mt-1.5 pt-1.5 border-t border-slate-100 px-0.5 pb-0.5">
                        {isCreatingCategory ? (
                          <div className="flex items-center gap-1.5">
                            <Input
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
                              className="h-11 md:h-9 flex-1 min-w-0 px-3 rounded-xl border-[#164e43] text-base md:text-[0.8125rem] text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#164e43]/15"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={handleCreateCategoryConfirm}
                              disabled={!newCategoryName.trim()}
                              aria-label="Confirmar nueva categoría"
                              className="h-11 w-11 md:h-9 md:w-9 rounded-xl text-[#164e43] hover:bg-[#ecfdf5] shrink-0"
                            >
                              <Check className="w-4 h-4" />
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setIsCreatingCategory(true)}
                            className="w-full min-h-11 md:min-h-9 flex items-center gap-2 px-2.5 py-2 md:py-1.5 rounded-xl text-sm md:text-[0.84375rem] font-medium text-[#164e43] hover:bg-[#ecfdf5]/70 cursor-pointer select-none"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Crear categoría</span>
                          </button>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Estado de la pregunta Select */}
                <div>
                  <Label className="block text-[0.8125rem] font-medium text-slate-800 mb-1.5">
                    Estado de la pregunta
                  </Label>
                  <Select
                    value={formStatus}
                    onValueChange={(val) => setFormStatus(val as FaqStatus)}
                  >
                    <SelectTrigger className="w-full h-11 md:h-9 px-3.5 rounded-xl border-slate-200 bg-white text-base md:text-[0.84375rem] text-slate-900 shadow-none focus:border-[#164e43] focus:ring-[#164e43]/10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl border-slate-200 p-1">
                      <SelectItem value="activo" className="rounded-xl text-sm md:text-[0.84375rem]">
                        Activo
                      </SelectItem>
                      <SelectItem value="pausado" className="rounded-xl text-sm md:text-[0.84375rem]">
                        Pausado
                      </SelectItem>
                      <SelectItem value="borrador" className="rounded-xl text-sm md:text-[0.84375rem]">
                        Borrador
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Pregunta */}
              <div>
                <Label htmlFor="faq-form-question" className="block text-[0.8125rem] font-medium text-slate-800 mb-1.5">
                  Pregunta
                </Label>
                <Input
                  id="faq-form-question"
                  type="text"
                  value={formQuestion}
                  onChange={(e) => setFormQuestion(e.target.value)}
                  placeholder="¿La calidad de los productos es buena?"
                  className="h-11 md:h-9 px-3.5 rounded-xl border-slate-200 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/10"
                />
              </div>

              {/* Respuesta */}
              <div>
                <Label htmlFor="faq-form-answer" className="block text-[0.8125rem] font-medium text-slate-800 mb-1.5">
                  Respuesta
                </Label>
                <Textarea
                  id="faq-form-answer"
                  rows={3}
                  value={formAnswer}
                  onChange={(e) => setFormAnswer(e.target.value)}
                  placeholder="Sí, todos nuestros productos son originales y de alta calidad. Revisamos cada artículo uno por uno y, si algo sale defectuoso, lo cambiamos sin costo."
                  className="px-3.5 py-2.5 rounded-xl border-slate-200 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 focus-visible:border-[#164e43] focus-visible:ring-[#164e43]/10 resize-none leading-relaxed"
                />
              </div>

              {/* Etiquetas (opcional) */}
              <div>
                <Label className="block text-[0.8125rem] font-medium text-slate-800 mb-1.5">
                  Etiquetas (opcional)
                </Label>
                <div className="w-full px-3 py-2 rounded-xl border border-slate-200 focus-within:border-[#164e43] bg-white flex flex-wrap items-center gap-1.5 min-h-11 transition-colors">
                  {formTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 md:py-0.5 rounded-lg bg-[#ecfdf5] text-[#164e43] border border-[#164e43]/15 text-xs md:text-[0.78125rem] font-medium"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setFormTags((prev) => prev.filter((item) => item !== tag))
                        }
                        aria-label={`Quitar etiqueta ${tag}`}
                        className="relative before:absolute before:-inset-2.5 md:before:hidden text-[#164e43]/70 hover:text-[#164e43] cursor-pointer select-none active:scale-[0.95]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                  <Input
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
                    className="flex-1 min-w-[8.75rem] h-auto border-0 shadow-none px-0 py-0.5 text-base md:text-[0.84375rem] text-slate-900 placeholder:text-slate-400 bg-transparent focus-visible:ring-0"
                  />
                </div>
                {formTags.length === 0 && (
                  <p className="text-xs text-slate-400 mt-1.5">
                    Aún no agregaste etiquetas.
                  </p>
                )}
              </div>

              {/* Multimedia (opcional) */}
              <div className="space-y-2.5">
                <Label className="block text-[0.8125rem] font-medium text-slate-800">
                  Multimedia (opcional)
                </Label>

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
                          <p className="text-sm md:text-[0.84375rem] font-semibold text-slate-900 truncate">
                            {formMediaLabel || 'Archivo adjunto'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {mediaTypeLabel(
                              inferMediaType(formMediaType, formMediaLabel, formMediaUrl)
                            )}
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setFormMediaUrl('');
                          setFormMediaLabel('');
                          setFormMediaType(undefined);
                          setMediaError(null);
                        }}
                        aria-label="Quitar archivo multimedia"
                        className="h-11 w-11 md:h-8 md:w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </div>

                    {inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'audio' && (
                      <AudioPlayerBox src={formMediaUrl} />
                    )}
                    {inferMediaType(formMediaType, formMediaLabel, formMediaUrl) === 'video' && (
                      <VideoPlayerBox
                        src={formMediaUrl}
                        title={formMediaLabel || 'Video'}
                        mediaClassName="max-h-40"
                      />
                    )}
                  </div>
                )}

                {/* Grabar audio button or active recorder */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mediaUploading}
                    onClick={() => void handleStartOrStopAudioRecord()}
                    className={`h-11 md:h-9 rounded-xl text-sm md:text-[0.8125rem] font-medium gap-2 select-none active:scale-[0.98] ${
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
                  </Button>

                  {isRecordingAudio && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => stopActiveRecorderStream(true)}
                      className="h-11 md:h-9 rounded-xl text-sm md:text-[0.78125rem] font-medium text-slate-500 hover:text-slate-800 select-none active:scale-[0.98]"
                    >
                      Cancelar grabación
                    </Button>
                  )}
                </div>

                {/* FileUpload dropzone */}
                <FileUpload
                  accept=".jpg,.jpeg,.png,.mp4,.mp3,.m4a,.ogg,.aac,.pdf,image/jpeg,image/png,video/mp4,audio/mpeg,audio/mp4,audio/ogg,audio/aac,application/pdf"
                  multiple={false}
                  maxFiles={1}
                  maxSize={100 * 1024 * 1024}
                  disabled={mediaUploading || isRecordingAudio}
                  value={[]}
                  title={
                    mediaUploading
                      ? 'Subiendo archivo...'
                      : 'Suelta tu imagen, video, audio o PDF aquí'
                  }
                  description="JPG, PNG, MP4, MP3, M4A, OGG, AAC o PDF"
                  browseLabel="Elegir archivo"
                  onFilesAccepted={(accepted) => {
                    const f = accepted[0];
                    if (f) void handleUploadSelectedFile(f);
                  }}
                />

                {mediaError && (
                  <p className="text-xs font-medium text-rose-600">{mediaError}</p>
                )}

                <div className="flex items-start gap-2 text-xs text-slate-500 leading-snug pt-0.5">
                  <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    Formatos permitidos: JPG, PNG, MP4, MP3, M4A, OGG, AAC, PDF. Tamaño máximo: 5 MB imágenes, 16 MB videos y audios, 100 MB PDFs.
                  </span>
                </div>
              </div>
            </div>

            {/* Pinned footer */}
            <DialogFooter className="flex-col-reverse sm:flex-row px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-2.5 border-t border-slate-100 bg-white sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeAddEditModal}
                className="w-full sm:w-auto h-12 md:h-9 rounded-xl border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm md:text-[0.8125rem] font-medium text-slate-700 select-none active:scale-[0.98]"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={!canSaveFaq}
                className="w-full sm:w-auto h-12 md:h-9 rounded-xl bg-[#164e43] hover:bg-[#123e35] text-white text-sm md:text-[0.8125rem] font-semibold select-none active:scale-[0.98]"
              >
                Guardar pregunta frecuente
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
