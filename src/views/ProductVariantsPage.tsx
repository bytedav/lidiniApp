import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Barcode, GripVertical } from 'lucide-react';
import {
  Product,
  ProductSku,
  ProductVariant,
  ProductVariantOption,
  ProductWholesaleTier,
  WholesaleDiscountType,
} from '../types';
import {
  MAX_VARIANT_OPTION_IMAGES,
  resolveProductCoverImage,
  resolveProductDirectImages,
  resolveVariantOptionImages,
} from '../../lib/variantImages';
import {
  MAX_HYBRID_SKU_COMBINATIONS,
  buildSkuCombinationKey,
  estimateHybridCombinationCount,
  generateHybridProductSkus,
  getCombinableVariants,
  isCombinableVariantAxis,
  resolveSkuImages,
} from '../../lib/variantCombinations';
import { uploadImageToR2, deleteImageFromR2 } from '../services/r2Service';
import { useUnsavedChanges, useUnsavedGuard } from '../hooks/useUnsavedChanges';
import { notifyAction } from '../components/ActionToast';
import { formatPriceNumber } from '../utils/formatMoney';
import {
  IoAddOutline,
  IoAlertCircleOutline,
  IoArrowBackOutline,
  IoCheckmarkOutline,
  IoChevronDownOutline,
  IoChevronUpOutline,
  IoCloseOutline,
  IoCubeOutline,
  IoEyeOffOutline,
  IoEyeOutline,
  IoLayersOutline,
  IoRefreshOutline,
  IoSearchOutline,
  IoTrashOutline,
} from '../components/Icons';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '../components/ui/input-group';
import { Label } from '../components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Spinner } from '../components/ui/spinner';
import { Switch } from '../components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';

const generateAutoBarcode = (used?: Set<string>): string => {
  for (let attempt = 0; attempt < 60; attempt++) {
    const timePart = String(Date.now()).slice(-6);
    const randPart = String(Math.floor(100 + Math.random() * 900));
    const base12 = `200${timePart}${randPart}`;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = parseInt(base12[i], 10);
      sum += i % 2 === 0 ? digit : digit * 3;
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    const candidate = `${base12}${checkDigit}`;
    if (!used || !used.has(candidate)) {
      used?.add(candidate);
      return candidate;
    }
  }
  const fallback = `200${String(Date.now()).slice(-6)}${String(Math.floor(1000 + Math.random() * 9000))}`.slice(0, 13);
  used?.add(fallback);
  return fallback;
};

const CameraPlusIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M14.5 4h-5L7.8 6.5H5a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-2.8L14.5 4Z" />
    <circle cx="12" cy="13" r="3.2" />
    <path d="M18.5 3.5v4M16.5 5.5h4" />
  </svg>
);

const VARIANT_PRESETS: Array<{ title: string; options: string[] }> = [
  { title: 'Talla', options: ['S', 'M', 'L'] },
  { title: 'Color', options: ['Negro', 'Blanco'] },
  { title: 'Versión', options: ['Estándar', 'Pro'] },
];

interface ProductVariantsPageProps {
  product: Product | null;
  catalogReady?: boolean;
  currency?: string;
  moduleMayoristas?: boolean;
  readOnly?: boolean;
  routeVariantSection?: string | null;
  onVariantSectionChange?: (section: string | null) => void;
  onSaveProduct: (product: Product) => Promise<any> | void;
  onBackToProduct: () => void;
  onBackToProducts: () => void;
}

const normalizeProductVariants = (source: Product | null): ProductVariant[] => {
  if (!source || !Array.isArray(source.variants)) return [];
  return source.variants.map((v) => {
    const selType = v.selectionType || 'una';
    return {
      ...v,
      selectionType: selType,
      isCombinable: Boolean(v.isCombinable) && selType === 'una',
      options: (v.options || []).map((o) => {
        const tracksOpt =
          o.manageStock !== undefined
            ? Boolean(o.manageStock)
            : Boolean(o.hasStock) && typeof o.stockQuantity === 'number';
        const normalizedOptImages = resolveVariantOptionImages(o);
        return {
          ...o,
          images: normalizedOptImages,
          imageUrl: normalizedOptImages[0] || undefined,
          manageStock: tracksOpt,
          hasStock: tracksOpt
            ? typeof o.stockQuantity === 'number'
              ? o.stockQuantity > 0
              : true
            : true,
        };
      }),
    };
  });
};

const normalizeProductSkus = (source: Product | null): ProductSku[] => {
  if (!source || !Array.isArray(source.skus)) return [];
  return source.skus.map((s) => {
    const skuImgs = resolveSkuImages(s);
    const tracksSku =
      s.manageStock !== undefined
        ? Boolean(s.manageStock)
        : Boolean(s.hasStock) && typeof s.stockQuantity === 'number';
    const skuQty =
      tracksSku && s.stockQuantity !== undefined && s.stockQuantity !== null
        ? Number(s.stockQuantity)
        : undefined;
    return {
      ...s,
      optionIds: Array.isArray(s.optionIds) ? s.optionIds : [],
      combinationKey:
        s.combinationKey || buildSkuCombinationKey(Array.isArray(s.optionIds) ? s.optionIds : []),
      manageStock: tracksSku,
      stockQuantity: skuQty,
      hasStock: tracksSku ? (skuQty !== undefined ? skuQty > 0 : s.hasStock !== false) : true,
      visible: s.visible !== false,
      images: skuImgs,
      imageUrl: skuImgs[0] || undefined,
    };
  });
};

/* ============================================================================
   SORTABLE OPTION ROW
   ============================================================================ */
interface SortableOptionRowProps {
  variantId: string;
  vIdx: number;
  opt: ProductVariantOption;
  oIdx: number;
  totalOptions: number;
  readOnly: boolean;
  showPriceColumn: boolean;
  showStockColumn: boolean;
  currencySymbol: string;
  basePricePlaceholder: string;
  productGalleryImages: string[];
  uploadingOptionKey: string | null;
  variantPhotoPopoverKey: string | null;
  setVariantPhotoPopoverKey: (key: string | null) => void;
  onMoveOption: (vIdx: number, oIdx: number, delta: -1 | 1) => void;
  onUpdateOption: (
    vIdx: number,
    oIdx: number,
    updater: (opt: ProductVariantOption) => ProductVariantOption
  ) => void;
  onRemoveOption: (vIdx: number, oIdx: number) => void;
  onAddOptionAfterEnter: (vIdx: number) => void;
  onTriggerOptionPhotoUpload: (vIdx: number, oIdx: number) => void;
  onAssignExistingProductImageToOption: (vIdx: number, oIdx: number, imgUrl: string) => void;
  onSetOptionCoverPhoto: (vIdx: number, oIdx: number, imgIdx: number) => void;
  onRemoveOptionPhoto: (vIdx: number, oIdx: number, imgIdx: number) => void;
  onClearOptionPhotos: (vIdx: number, oIdx: number) => void;
}

const SortableOptionRow: React.FC<SortableOptionRowProps> = ({
  variantId,
  vIdx,
  opt,
  oIdx,
  totalOptions,
  readOnly,
  showPriceColumn,
  showStockColumn,
  currencySymbol,
  basePricePlaceholder,
  productGalleryImages,
  uploadingOptionKey,
  variantPhotoPopoverKey,
  setVariantPhotoPopoverKey,
  onMoveOption,
  onUpdateOption,
  onRemoveOption,
  onAddOptionAfterEnter,
  onTriggerOptionPhotoUpload,
  onAssignExistingProductImageToOption,
  onSetOptionCoverPhoto,
  onRemoveOptionPhoto,
  onClearOptionPhotos,
}) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: opt.id,
      disabled: readOnly,
    });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const popKey = `page-${variantId}-${opt.id}`;
  const opUploadKey = `${vIdx}-${oIdx}`;
  const isUploadingOpt = uploadingOptionKey === opUploadKey;
  const optImages = resolveVariantOptionImages(opt);
  const coverOptImg = optImages[0];

  const photoPopover = !readOnly ? (
    <Popover
      open={variantPhotoPopoverKey === popKey}
      onOpenChange={(open) => setVariantPhotoPopoverKey(open ? popKey : null)}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title={
            optImages.length > 0
              ? `Fotos (${optImages.length})`
              : 'Agregar foto'
          }
          className="relative w-9 h-9 rounded-lg border border-dashed border-slate-300 hover:border-[#1b4d3e] bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isUploadingOpt ? (
            <Spinner className="size-3.5 text-[#1b4d3e]" />
          ) : coverOptImg ? (
            <>
              <img
                src={coverOptImg}
                alt={opt.name || 'Opción'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {optImages.length > 1 && (
                <span className="absolute bottom-0.5 right-0.5 px-1 min-w-[15px] h-3.5 rounded bg-slate-900/80 text-white text-[9px] font-semibold flex items-center justify-center leading-none tabular-nums">
                  {optImages.length}
                </span>
              )}
            </>
          ) : (
            <CameraPlusIcon className="w-4 h-4 text-slate-400" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3 rounded-xl space-y-2.5 z-[160]">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-semibold text-slate-800 truncate">
            Fotos · {opt.name?.trim() || 'Opción'}
          </span>
          {optImages.length > 0 && (
            <span className="text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
              {optImages.length}/{MAX_VARIANT_OPTION_IMAGES}
            </span>
          )}
        </div>

        {optImages.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {optImages.map((oImg, imgIdx) => (
              <div
                key={`${oImg}-${imgIdx}`}
                onClick={() => {
                  if (imgIdx > 0) onSetOptionCoverPhoto(vIdx, oIdx, imgIdx);
                }}
                title={imgIdx === 0 ? 'Principal' : 'Usar como principal'}
                className={`relative w-12 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0 ${
                  imgIdx === 0
                    ? 'border-2 border-[#1b4d3e]'
                    : 'border border-slate-200 hover:border-[#1b4d3e] cursor-pointer'
                }`}
              >
                <img
                  src={oImg}
                  alt={`Foto ${imgIdx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {imgIdx === 0 && (
                  <span className="absolute bottom-0 left-0 px-1 py-0.5 rounded-tr bg-[#1b4d3e] text-white text-[9px] font-semibold leading-none">
                    Principal
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveOptionPhoto(vIdx, oIdx, imgIdx);
                  }}
                  aria-label={`Quitar foto ${imgIdx + 1}`}
                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                >
                  <IoCloseOutline className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={isUploadingOpt || optImages.length >= MAX_VARIANT_OPTION_IMAGES}
          onClick={() => onTriggerOptionPhotoUpload(vIdx, oIdx)}
          className="w-full justify-start rounded-lg h-8 text-xs"
        >
          {isUploadingOpt ? (
            <Spinner className="size-3.5 text-[#1b4d3e]" />
          ) : (
            <CameraPlusIcon className="w-4 h-4 text-[#1b4d3e]" />
          )}
          <span>{optImages.length > 0 ? 'Agregar fotos' : 'Subir fotos'}</span>
        </Button>

        {productGalleryImages.length > 0 && (
          <div className="space-y-1.5 pt-1.5 border-t border-slate-100">
            <span className="text-[11px] text-slate-500 block">Fotos del producto:</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {productGalleryImages.map((gImg, gIdx) => {
                const isSelected = optImages.includes(gImg);
                return (
                  <button
                    key={`${gImg}-${gIdx}`}
                    type="button"
                    onClick={() => onAssignExistingProductImageToOption(vIdx, oIdx, gImg)}
                    className={`relative w-9 h-9 rounded-lg overflow-hidden border cursor-pointer ${
                      isSelected
                        ? 'border-2 border-[#1b4d3e]'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <img
                      src={gImg}
                      alt={`Producto ${gIdx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isSelected && (
                      <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-[#1b4d3e] text-white flex items-center justify-center">
                        <IoCheckmarkOutline className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {optImages.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onClearOptionPhotos(vIdx, oIdx)}
            className="w-full justify-start rounded-lg h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
          >
            <IoTrashOutline className="w-3.5 h-3.5" />
            <span>{optImages.length > 1 ? 'Quitar fotos' : 'Quitar foto'}</span>
          </Button>
        )}
      </PopoverContent>
    </Popover>
  ) : (
    <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
      {coverOptImg ? (
        <img
          src={coverOptImg}
          alt={opt.name || 'Opción'}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <IoCubeOutline className="w-4 h-4 text-slate-300" />
      )}
    </div>
  );

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`px-3 sm:px-4 py-2.5 transition-colors ${
        isDragging ? 'bg-emerald-50/70 opacity-85 shadow-sm z-10 relative' : 'hover:bg-slate-50/60'
      }`}
    >
      <div className="flex flex-wrap md:flex-nowrap items-center gap-2.5">
        {/* Reorder Controls */}
        {!readOnly && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Arrastrar opción ${opt.name || oIdx + 1}`}
              title="Arrastrar para reordenar"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center">
              <button
                type="button"
                disabled={oIdx === 0}
                onClick={() => onMoveOption(vIdx, oIdx, -1)}
                aria-label="Subir opción"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-25 disabled:cursor-default cursor-pointer"
              >
                <IoChevronUpOutline className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={oIdx === totalOptions - 1}
                onClick={() => onMoveOption(vIdx, oIdx, 1)}
                aria-label="Bajar opción"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 disabled:opacity-25 disabled:cursor-default cursor-pointer"
              >
                <IoChevronDownOutline className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Photo Trigger */}
        {photoPopover}

        {/* Option Name */}
        <Input
          type="text"
          disabled={readOnly}
          value={opt.name}
          placeholder="Ej.: M, Rojo, Matte"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !readOnly) {
              e.preventDefault();
              onAddOptionAfterEnter(vIdx);
            }
          }}
          onChange={(e) =>
            onUpdateOption(vIdx, oIdx, (curr) => ({ ...curr, name: e.target.value }))
          }
          className={`flex-1 min-w-[140px] h-9 bg-white text-sm md:text-xs font-medium ${
            opt.visible === false ? 'text-slate-400 line-through' : 'text-slate-900'
          }`}
        />

        {/* Optional Price Column */}
        {showPriceColumn && (
          <div className="w-28 shrink-0">
            <InputGroup className="h-9 rounded-lg border-slate-200 bg-white shadow-none">
              <InputGroupAddon align="inline-start" className="pl-2">
                <InputGroupText className="text-xs font-medium text-slate-400">
                  {currencySymbol}
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                type="number"
                step="any"
                min="0"
                disabled={readOnly}
                value={opt.price === 0 ? '' : opt.price}
                placeholder={basePricePlaceholder}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateOption(vIdx, oIdx, (curr) => ({
                    ...curr,
                    price: val === '' ? 0 : Math.max(0, parseFloat(val) || 0),
                  }));
                }}
                className="h-full px-1.5 text-sm md:text-xs text-slate-900 tabular-nums"
              />
            </InputGroup>
          </div>
        )}

        {/* Stock Control (for non-combinable or legacy option stock) */}
        {showStockColumn && (
          <div className="flex items-center gap-2 w-40 shrink-0 justify-end">
            <Switch
              checked={Boolean(opt.manageStock)}
              disabled={readOnly}
              aria-label={`Controlar stock de ${opt.name || 'opción'}`}
              onCheckedChange={(checked) =>
                onUpdateOption(vIdx, oIdx, (curr) => ({
                  ...curr,
                  manageStock: checked,
                  hasStock: checked
                    ? typeof curr.stockQuantity === 'number'
                      ? curr.stockQuantity > 0
                      : true
                    : true,
                }))
              }
            />
            {Boolean(opt.manageStock) ? (
              <Input
                type="number"
                min="0"
                disabled={readOnly}
                value={opt.stockQuantity ?? ''}
                placeholder="0"
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const parsed = raw === '' ? undefined : Math.max(0, parseInt(raw, 10) || 0);
                  onUpdateOption(vIdx, oIdx, (curr) => ({
                    ...curr,
                    stockQuantity: parsed,
                    hasStock: parsed !== undefined ? parsed > 0 : true,
                  }));
                }}
                className="w-20 h-9 px-2 bg-white font-semibold text-sm md:text-xs tabular-nums"
              />
            ) : (
              <span className="w-20 text-xs text-slate-400 tabular-nums">Ilimitado</span>
            )}
          </div>
        )}

        {/* Actions: Visibility & Remove */}
        <div className="flex items-center gap-0.5 shrink-0 ml-auto md:ml-0">
          <Button
            type="button"
            disabled={readOnly}
            variant="ghost"
            size="icon-xs"
            onClick={() =>
              onUpdateOption(vIdx, oIdx, (curr) => ({ ...curr, visible: !curr.visible }))
            }
            className="size-8"
            title={opt.visible !== false ? 'Visible en tienda' : 'Oculta en tienda'}
            aria-label={opt.visible !== false ? 'Ocultar opción' : 'Mostrar opción'}
          >
            {opt.visible !== false ? (
              <IoEyeOutline className="w-4 h-4 text-[#1b4d3e]" />
            ) : (
              <IoEyeOffOutline className="w-4 h-4 text-slate-400" />
            )}
          </Button>
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemoveOption(vIdx, oIdx)}
              className="size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              title="Eliminar opción"
              aria-label="Eliminar opción"
            >
              <IoTrashOutline className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Inline extra thumbnails when multiple photos are attached */}
      {optImages.length > 1 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-2 pl-7 sm:pl-16">
          {optImages.map((oImg, imgIdx) => (
            <div
              key={`${oImg}-${imgIdx}`}
              onClick={() => {
                if (!readOnly && imgIdx > 0) onSetOptionCoverPhoto(vIdx, oIdx, imgIdx);
              }}
              title={
                imgIdx === 0 ? 'Principal' : !readOnly ? 'Usar como principal' : undefined
              }
              className={`relative w-9 h-9 rounded-lg overflow-hidden bg-slate-50 shrink-0 ${
                imgIdx === 0
                  ? 'border-2 border-[#1b4d3e]'
                  : !readOnly
                    ? 'border border-slate-200 hover:border-[#1b4d3e] cursor-pointer'
                    : 'border border-slate-200'
              }`}
            >
              <img
                src={oImg}
                alt={`${opt.name || 'Opción'} ${imgIdx + 1}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {!readOnly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveOptionPhoto(vIdx, oIdx, imgIdx);
                  }}
                  aria-label={`Quitar foto ${imgIdx + 1}`}
                  className="absolute top-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
                >
                  <IoCloseOutline className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   SORTABLE VARIANT GROUP SECTION
   ============================================================================ */
interface SortableVariantGroupProps {
  variant: ProductVariant;
  vIdx: number;
  totalGroups: number;
  isCollapsed: boolean;
  readOnly: boolean;
  currencySymbol: string;
  basePricePlaceholder: string;
  productGalleryImages: string[];
  uploadingOptionKey: string | null;
  variantPhotoPopoverKey: string | null;
  setVariantPhotoPopoverKey: (key: string | null) => void;
  onToggleCollapse: (variantId: string) => void;
  onCollapseGroup: (variantId: string) => void;
  onMoveGroup: (vIdx: number, delta: -1 | 1) => void;
  onUpdateGroup: (vIdx: number, updater: (v: ProductVariant) => ProductVariant) => void;
  onRemoveGroup: (vIdx: number) => void;
  onAddOption: (vIdx: number) => void;
  onMoveOption: (vIdx: number, oIdx: number, delta: -1 | 1) => void;
  onReorderOptions: (vIdx: number, oldIndex: number, newIndex: number) => void;
  onUpdateOption: (
    vIdx: number,
    oIdx: number,
    updater: (opt: ProductVariantOption) => ProductVariantOption
  ) => void;
  onRemoveOption: (vIdx: number, oIdx: number) => void;
  onTriggerOptionPhotoUpload: (vIdx: number, oIdx: number) => void;
  onAssignExistingProductImageToOption: (vIdx: number, oIdx: number, imgUrl: string) => void;
  onSetOptionCoverPhoto: (vIdx: number, oIdx: number, imgIdx: number) => void;
  onRemoveOptionPhoto: (vIdx: number, oIdx: number, imgIdx: number) => void;
  onClearOptionPhotos: (vIdx: number, oIdx: number) => void;
}

const SortableVariantGroup: React.FC<SortableVariantGroupProps> = ({
  variant,
  vIdx,
  totalGroups,
  isCollapsed,
  readOnly,
  currencySymbol,
  basePricePlaceholder,
  productGalleryImages,
  uploadingOptionKey,
  variantPhotoPopoverKey,
  setVariantPhotoPopoverKey,
  onToggleCollapse,
  onCollapseGroup,
  onMoveGroup,
  onUpdateGroup,
  onRemoveGroup,
  onAddOption,
  onMoveOption,
  onReorderOptions,
  onUpdateOption,
  onRemoveOption,
  onTriggerOptionPhotoUpload,
  onAssignExistingProductImageToOption,
  onSetOptionCoverPhoto,
  onRemoveOptionPhoto,
  onClearOptionPhotos,
}) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({
      id: variant.id,
      disabled: readOnly,
    });

  const optionSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const isComb = isCombinableVariantAxis(variant);
  const showPriceColumn =
    !isComb || variant.options.some((o) => Number(o.price || 0) > 0);
  const showStockColumn =
    !isComb || variant.options.some((o) => Boolean(o.manageStock));

  const optionIds = useMemo(() => variant.options.map((o) => o.id), [variant.options]);

  const handleOptionDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = variant.options.findIndex((o) => o.id === active.id);
    const newIndex = variant.options.findIndex((o) => o.id === over.id);
    if (oldIndex !== -1 && newIndex !== -1) {
      onReorderOptions(vIdx, oldIndex, newIndex);
    }
  };

  const optionSummaryText =
    variant.options.length > 0
      ? variant.options.map((o) => o.name.trim() || 'Sin nombre').join(' · ')
      : 'Sin opciones';

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border bg-white overflow-hidden transition-shadow ${
        isDragging ? 'border-[#1b4d3e] shadow-md opacity-90 z-20 relative' : 'border-slate-200/90'
      }`}
    >
      {isCollapsed ? (
        /* Ultra-compact 1-row collapsed state for laptop & mobile */
        <div className="px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            {!readOnly && (
              <div className="flex items-center shrink-0">
                <button
                  ref={setActivatorNodeRef}
                  type="button"
                  {...attributes}
                  {...listeners}
                  aria-label={`Arrastrar grupo ${variant.title || vIdx + 1}`}
                  title="Arrastrar para reordenar"
                  className="p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-grab active:cursor-grabbing touch-none"
                >
                  <GripVertical className="w-4 h-4" />
                </button>
                <div className="hidden sm:flex items-center">
                  <button
                    type="button"
                    disabled={vIdx === 0}
                    onClick={() => onMoveGroup(vIdx, -1)}
                    aria-label="Mover grupo arriba"
                    className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                  >
                    <IoChevronUpOutline className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={vIdx === totalGroups - 1}
                    onClick={() => onMoveGroup(vIdx, 1)}
                    aria-label="Mover grupo abajo"
                    className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                  >
                    <IoChevronDownOutline className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => onToggleCollapse(variant.id)}
              className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5 text-left py-0.5 cursor-pointer"
            >
              <span className="text-sm font-semibold text-slate-900 truncate shrink-0">
                {variant.title.trim() || 'Sin nombre'}
              </span>
              <span className="text-xs text-slate-500 truncate">{optionSummaryText}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleCollapse(variant.id)}
              className="text-xs text-slate-500 tabular-nums cursor-pointer hover:text-slate-800 whitespace-nowrap"
            >
              <span className="font-medium text-[#1b4d3e]">{variant.options.length}</span>{' '}
              <span className="hidden sm:inline">
                {variant.options.length === 1 ? 'opción' : 'opciones'}
              </span>
              <span className="sm:hidden">opc.</span>
              {isComb && <span className="hidden sm:inline text-slate-400"> · SKU</span>}
            </button>

            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onToggleCollapse(variant.id)}
              aria-label="Expandir grupo"
              className="size-8 text-slate-500 hover:text-slate-800"
            >
              <IoChevronDownOutline className="w-4 h-4" />
            </Button>

            {!readOnly && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => onRemoveGroup(vIdx)}
                title="Eliminar grupo"
                aria-label={`Eliminar grupo ${variant.title || vIdx + 1}`}
                className="size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              >
                <IoTrashOutline className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Expanded Group Header Bar */}
          <div className="bg-slate-50/80 border-b border-slate-200/80 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Drag Handle + Order + Group Name */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-[200px]">
              {!readOnly && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    ref={setActivatorNodeRef}
                    type="button"
                    {...attributes}
                    {...listeners}
                    aria-label={`Arrastrar grupo ${variant.title || vIdx + 1}`}
                    title="Arrastrar para reordenar"
                    className="p-1.5 -ml-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-grab active:cursor-grabbing touch-none"
                  >
                    <GripVertical className="w-4 h-4" />
                  </button>
                  <div className="flex items-center">
                    <button
                      type="button"
                      disabled={vIdx === 0}
                      onClick={() => onMoveGroup(vIdx, -1)}
                      aria-label="Mover grupo arriba"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                    >
                      <IoChevronUpOutline className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={vIdx === totalGroups - 1}
                      onClick={() => onMoveGroup(vIdx, 1)}
                      aria-label="Mover grupo abajo"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                    >
                      <IoChevronDownOutline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <Input
                type="text"
                disabled={readOnly}
                value={variant.title}
                placeholder="Nombre (ej.: Talla, Color)"
                onChange={(e) =>
                  onUpdateGroup(vIdx, (curr) => ({ ...curr, title: e.target.value }))
                }
                className="h-9 bg-white font-semibold text-sm flex-1 min-w-[140px] max-w-xs"
              />
            </div>

            {/* Right: Inline Group Settings & Actions */}
            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-2 text-xs">
              {/* Selection Mode */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                {(
                  [
                    { id: 'una', label: 'Una' },
                    { id: 'definir', label: 'Rango' },
                    { id: 'ilimitadas', label: 'Múltiple' },
                  ] as const
                ).map((mode) => {
                  const active = (variant.selectionType || 'una') === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() =>
                        onUpdateGroup(vIdx, (curr) => ({
                          ...curr,
                          selectionType: mode.id,
                          isCombinable: mode.id === 'una' ? curr.isCombinable : false,
                        }))
                      }
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#1b4d3e] text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {/* Min / Max when 'definir' */}
              {variant.selectionType === 'definir' && (
                <div className="flex items-center gap-1.5">
                  <Label className="text-xs text-slate-500 font-medium">Mín</Label>
                  <Input
                    type="number"
                    min="1"
                    disabled={readOnly}
                    value={variant.minSelections ?? 1}
                    onChange={(e) =>
                      onUpdateGroup(vIdx, (curr) => ({
                        ...curr,
                        minSelections: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-14 h-8 bg-white text-xs text-center tabular-nums px-1.5"
                  />
                  <Label className="text-xs text-slate-500 font-medium">Máx</Label>
                  <Input
                    type="number"
                    min="1"
                    disabled={readOnly}
                    value={variant.maxSelections ?? 3}
                    onChange={(e) =>
                      onUpdateGroup(vIdx, (curr) => ({
                        ...curr,
                        maxSelections: Math.max(1, parseInt(e.target.value, 10) || 1),
                      }))
                    }
                    className="w-14 h-8 bg-white text-xs text-center tabular-nums px-1.5"
                  />
                </div>
              )}

              {/* Required Switch */}
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <Switch
                  checked={Boolean(variant.isRequired) || isComb}
                  disabled={readOnly || isComb}
                  aria-label={`Obligatorio en ${variant.title || 'grupo'}`}
                  onCheckedChange={(checked) =>
                    onUpdateGroup(vIdx, (curr) => ({ ...curr, isRequired: checked }))
                  }
                />
                <span className="font-medium text-slate-700 whitespace-nowrap">Obligatorio</span>
              </label>

              {/* Combinable SKU Switch (only when selectionType === 'una') */}
              {(variant.selectionType || 'una') === 'una' && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <Switch
                    checked={Boolean(variant.isCombinable)}
                    disabled={readOnly}
                    aria-label={`Combinar SKU en ${variant.title || 'grupo'}`}
                    onCheckedChange={(checked) => {
                      onUpdateGroup(vIdx, (curr) => ({
                        ...curr,
                        isCombinable: checked,
                        isRequired: checked ? true : curr.isRequired,
                      }));
                      if (checked) {
                        onCollapseGroup(variant.id);
                      }
                    }}
                  />
                  <span
                    className={`font-medium whitespace-nowrap ${
                      variant.isCombinable ? 'text-[#1b4d3e] font-semibold' : 'text-slate-700'
                    }`}
                  >
                    Combinar SKU
                  </span>
                </label>
              )}

              {/* Collapse & Delete */}
              <div className="flex items-center gap-0.5 pl-1 border-l border-slate-200">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onToggleCollapse(variant.id)}
                  aria-label="Contraer grupo"
                  className="size-8 text-slate-500 hover:text-slate-800"
                >
                  <IoChevronUpOutline className="w-4 h-4" />
                </Button>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onRemoveGroup(vIdx)}
                    title="Eliminar grupo"
                    aria-label={`Eliminar grupo ${variant.title || vIdx + 1}`}
                    className="size-8 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <IoTrashOutline className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Options Table */}
          <div>
            {variant.options.length > 0 && (
              <div className="hidden md:flex items-center gap-2.5 px-4 py-1.5 bg-slate-50/40 border-b border-slate-100 text-xs font-medium text-slate-400">
                {!readOnly && <div className="w-[62px] shrink-0" />}
                <div className="w-9 shrink-0">Foto</div>
                <div className="flex-1 min-w-[140px]">Opción</div>
                {showPriceColumn && <div className="w-28 shrink-0">Precio</div>}
                {showStockColumn && (
                  <div className="w-40 shrink-0 text-right pr-2">Stock</div>
                )}
                <div className="w-[68px] shrink-0 text-right">Acciones</div>
              </div>
            )}

            {variant.options.length === 0 ? (
              <div className="px-4 py-3 text-xs text-slate-400">Sin opciones</div>
            ) : (
              <DndContext
                sensors={optionSensors}
                collisionDetection={closestCenter}
                onDragEnd={handleOptionDragEnd}
              >
                <SortableContext items={optionIds} strategy={verticalListSortingStrategy}>
                  <div className="divide-y divide-slate-100">
                    {variant.options.map((opt, oIdx) => (
                      <SortableOptionRow
                        key={opt.id}
                        variantId={variant.id}
                        vIdx={vIdx}
                        opt={opt}
                        oIdx={oIdx}
                        totalOptions={variant.options.length}
                        readOnly={readOnly}
                        showPriceColumn={showPriceColumn}
                        showStockColumn={showStockColumn}
                        currencySymbol={currencySymbol}
                        basePricePlaceholder={basePricePlaceholder}
                        productGalleryImages={productGalleryImages}
                        uploadingOptionKey={uploadingOptionKey}
                        variantPhotoPopoverKey={variantPhotoPopoverKey}
                        setVariantPhotoPopoverKey={setVariantPhotoPopoverKey}
                        onMoveOption={onMoveOption}
                        onUpdateOption={onUpdateOption}
                        onRemoveOption={onRemoveOption}
                        onAddOptionAfterEnter={onAddOption}
                        onTriggerOptionPhotoUpload={onTriggerOptionPhotoUpload}
                        onAssignExistingProductImageToOption={onAssignExistingProductImageToOption}
                        onSetOptionCoverPhoto={onSetOptionCoverPhoto}
                        onRemoveOptionPhoto={onRemoveOptionPhoto}
                        onClearOptionPhotos={onClearOptionPhotos}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}

            {!readOnly && (
              <div className="px-4 py-1.5 bg-slate-50/40 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onAddOption(vIdx)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1b4d3e] hover:text-[#143a2f] py-1 cursor-pointer"
                >
                  <IoAddOutline className="w-4 h-4" />
                  <span>Agregar opción</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};

/* ============================================================================
   MAIN PAGE COMPONENT
   ============================================================================ */
export const ProductVariantsPage: React.FC<ProductVariantsPageProps> = ({
  product,
  catalogReady = true,
  currency = 'PEN',
  moduleMayoristas = false,
  readOnly = false,
  routeVariantSection,
  onVariantSectionChange,
  onSaveProduct,
  onBackToProduct,
  onBackToProducts,
}) => {
  const currencyCode = (currency || 'PEN').toUpperCase();
  const currencySymbol =
    currencyCode === 'USD' ? '$' : currencyCode === 'EUR' ? '€' : 'S/';

  const variantPhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadedImagesRef = useRef<Set<string>>(new Set());
  const autoBarcodeByKeyRef = useRef<Map<string, string>>(new Map());

  const COMBINATIONS_SECTION_ID = '__combinations__';
  const routeToExpandedId = (sec?: string | null): string | null => {
    const clean = sec?.trim();
    if (!clean) return null;
    if (clean.toLowerCase() === 'combinaciones' || clean === COMBINATIONS_SECTION_ID) {
      return COMBINATIONS_SECTION_ID;
    }
    return clean;
  };
  const expandedIdToRoute = (id: string | null): string | null => {
    if (!id) return null;
    return id === COMBINATIONS_SECTION_ID ? 'combinaciones' : id;
  };

  const [variants, setVariants] = useState<ProductVariant[]>(() =>
    normalizeProductVariants(product)
  );
  const [skus, setSkus] = useState<ProductSku[]>(() => normalizeProductSkus(product));
  const [variantsEnabled, setVariantsEnabled] = useState<boolean>(() =>
    Boolean(product?.variants && product.variants.length > 0)
  );
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(() =>
    routeToExpandedId(routeVariantSection)
  );
  const setExpandedSectionWithRoute = (
    updater: string | null | ((prev: string | null) => string | null)
  ) => {
    setExpandedSectionId((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      onVariantSectionChange?.(expandedIdToRoute(next));
      return next;
    });
  };
  useEffect(() => {
    if (routeVariantSection === undefined) return;
    const mapped = routeToExpandedId(routeVariantSection);
    setExpandedSectionId(mapped);
  }, [routeVariantSection]);

  const isCombinationsCollapsed = expandedSectionId !== COMBINATIONS_SECTION_ID;
  const [activeVariantPhotoTarget, setActiveVariantPhotoTarget] = useState<{
    vIdx: number;
    oIdx: number;
  } | null>(null);
  const [uploadingOptionKey, setUploadingOptionKey] = useState<string | null>(null);
  const [variantPhotoPopoverKey, setVariantPhotoPopoverKey] = useState<string | null>(null);

  const [skuFilter, setSkuFilter] = useState<'all' | 'active' | 'hidden'>('all');
  const [skuSearch, setSkuSearch] = useState('');
  const [bulkPopoverOpen, setBulkPopoverOpen] = useState(false);
  const [bulkPriceInput, setBulkPriceInput] = useState('');
  const [bulkStockInput, setBulkStockInput] = useState('');
  const [activeCodeModalKey, setActiveCodeModalKey] = useState<string | null>(null);
  const [modalBarcodeDraft, setModalBarcodeDraft] = useState('');
  const [modalSkuDraft, setModalSkuDraft] = useState('');
  const [activeWholesaleSkuKey, setActiveWholesaleSkuKey] = useState<string | null>(null);
  const [skuTierDraftQty, setSkuTierDraftQty] = useState('');
  const [skuTierDraftMode, setSkuTierDraftMode] = useState<WholesaleDiscountType>('fixed');
  const [skuTierDraftValue, setSkuTierDraftValue] = useState('');
  const [skuTierError, setSkuTierError] = useState<string | null>(null);

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { requestLeave } = useUnsavedChanges();

  // Sync state when switching product ID or once catalog finishes initial hydration
  const loadedProductKeyRef = useRef<string | null>(product?.id ?? null);
  useEffect(() => {
    if (!product) return;
    if (loadedProductKeyRef.current === product.id && isDirty) return;
    const isSameProduct = loadedProductKeyRef.current === product.id;
    loadedProductKeyRef.current = product.id;
    const normVars = normalizeProductVariants(product);
    const normSkus = normalizeProductSkus(product);
    setVariants(normVars);
    setSkus(normSkus);
    setVariantsEnabled(normVars.length > 0);
    if (!isSameProduct) {
      setExpandedSectionId(routeToExpandedId(routeVariantSection));
    }
    setVariantPhotoPopoverKey(null);
    setActiveCodeModalKey(null);
    setActiveWholesaleSkuKey(null);
    autoBarcodeByKeyRef.current.clear();
    setSaveError(null);
    setIsDirty(false);
    pendingUploadedImagesRef.current.clear();
  }, [product?.id, product]);

  useEffect(() => {
    if (product?.name) {
      document.title = `Variantes · ${product.name} · Lidini`;
    }
  }, [product?.name]);

  const productGalleryImages = useMemo(
    () => resolveProductDirectImages(product),
    [product]
  );

  const productCover = useMemo(() => resolveProductCoverImage(product), [product]);

  const effectiveSkus = useMemo(() => {
    if (!variantsEnabled || getCombinableVariants(variants).length === 0) return [];
    const generated = generateHybridProductSkus(variants, skus);
    const usedBarcodes = new Set<string>();
    for (const s of generated) {
      const existing = (s.barcode || '').trim();
      if (existing) usedBarcodes.add(existing);
    }
    return generated.map((s) => {
      const existing = (s.barcode || '').trim();
      if (existing) {
        autoBarcodeByKeyRef.current.set(s.combinationKey, existing);
        return { ...s, barcode: existing };
      }
      let auto = autoBarcodeByKeyRef.current.get(s.combinationKey);
      if (!auto || usedBarcodes.has(auto)) {
        auto = generateAutoBarcode(usedBarcodes);
        autoBarcodeByKeyRef.current.set(s.combinationKey, auto);
      } else {
        usedBarcodes.add(auto);
      }
      return { ...s, barcode: auto };
    });
  }, [variantsEnabled, variants, skus]);

  const estimatedSkuComboCount = useMemo(
    () => (variantsEnabled ? estimateHybridCombinationCount(variants) : 0),
    [variantsEnabled, variants]
  );

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return effectiveSkus.filter((item) => {
      const active = item.visible !== false;
      if (skuFilter === 'active' && !active) return false;
      if (skuFilter === 'hidden' && active) return false;
      if (!q) return true;
      return (
        (item.label || '').toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [effectiveSkus, skuFilter, skuSearch]);

  const cleanupPendingUnsavedImages = () => {
    if (pendingUploadedImagesRef.current.size === 0) return;
    const savedVariantImgs = (product?.variants || []).flatMap((v) =>
      (v.options || []).flatMap((o) => resolveVariantOptionImages(o))
    );
    const savedSkuImgs = (product?.skus || []).flatMap((s) => resolveSkuImages(s));
    const savedSet = new Set([
      ...(product?.images || []),
      ...(product?.imageUrl ? [product.imageUrl] : []),
      ...savedVariantImgs,
      ...savedSkuImgs,
    ]);
    for (const url of pendingUploadedImagesRef.current) {
      if (url && !savedSet.has(url)) {
        deleteImageFromR2(url);
      }
    }
    pendingUploadedImagesRef.current.clear();
  };

  const cleanupPendingImageIfUnused = (
    url: string,
    nextVariants: ProductVariant[],
    nextSkus: ProductSku[] = skus
  ) => {
    if (!url || !pendingUploadedImagesRef.current.has(url)) return;
    const stillInProduct = productGalleryImages.includes(url);
    const stillInVariants = nextVariants.some((v) =>
      (v.options || []).some((o) => resolveVariantOptionImages(o).includes(url))
    );
    const stillInSkus = nextSkus.some((s) => resolveSkuImages(s).includes(url));
    if (!stillInProduct && !stillInVariants && !stillInSkus) {
      pendingUploadedImagesRef.current.delete(url);
      deleteImageFromR2(url);
    }
  };

  const performSave = async (): Promise<boolean> => {
    if (!product || readOnly || isSaving) return false;
    setSaveError(null);

    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 6);
    const cleanedVariants: ProductVariant[] = variantsEnabled
      ? variants
          .map((v) => {
            const selType = v.selectionType || 'una';
            const isComb = Boolean(v.isCombinable) && selType === 'una';
            return {
              ...v,
              title: v.title.trim(),
              isCombinable: isComb,
              isRequired: isComb ? true : v.isRequired,
              options: v.options
                .filter((o) => o.name.trim().length > 0 || o.price > 0)
                .map((o) => {
                  const tracksOpt = Boolean(o.manageStock);
                  const optQty =
                    tracksOpt && o.stockQuantity !== undefined && o.stockQuantity !== null
                      ? Number(o.stockQuantity)
                      : undefined;
                  const cleanOptImgs = resolveVariantOptionImages(o);
                  return {
                    ...o,
                    name: o.name.trim(),
                    price: Number(o.price) || 0,
                    manageStock: tracksOpt,
                    stockQuantity: optQty,
                    hasStock: tracksOpt ? (optQty !== undefined ? optQty > 0 : true) : true,
                    images: cleanOptImgs,
                    imageUrl: cleanOptImgs[0] || undefined,
                  };
                }),
            };
          })
          .filter((v) => v.title.length > 0 || v.options.length > 0)
      : [];

    const rawFinalSkus: ProductSku[] =
      variantsEnabled && getCombinableVariants(cleanedVariants).length > 0
        ? generateHybridProductSkus(cleanedVariants, skus, {
            idPrefix: `sku-${now}-${rand}`,
          })
        : [];
    const usedSaveBarcodes = new Set<string>();
    for (const s of rawFinalSkus) {
      const existing = (s.barcode || '').trim();
      if (existing) usedSaveBarcodes.add(existing);
    }
    const finalSkus: ProductSku[] = rawFinalSkus.map((s) => {
      const existing = (s.barcode || '').trim();
      if (existing) return { ...s, barcode: existing };
      let auto = autoBarcodeByKeyRef.current.get(s.combinationKey);
      if (!auto || usedSaveBarcodes.has(auto)) {
        auto = generateAutoBarcode(usedSaveBarcodes);
        autoBarcodeByKeyRef.current.set(s.combinationKey, auto);
      } else {
        usedSaveBarcodes.add(auto);
      }
      return { ...s, barcode: auto };
    });

    const keptVariantOptionImgs = cleanedVariants.flatMap((v) =>
      v.options.flatMap((o) => resolveVariantOptionImages(o))
    );
    const keptSkuImgs = finalSkus.flatMap((s) => resolveSkuImages(s));

    const updatedProduct: Product = {
      ...product,
      variants: cleanedVariants,
      skus: finalSkus,
    };

    setIsSaving(true);
    try {
      const saveRes: any = await Promise.resolve(onSaveProduct(updatedProduct));
      if (saveRes && typeof saveRes === 'object' && 'success' in saveRes && saveRes.success === false) {
        throw new Error(saveRes.error || 'No se pudieron guardar las variantes.');
      }
      const keptSet = new Set([
        ...productGalleryImages,
        ...keptVariantOptionImgs,
        ...keptSkuImgs,
      ]);
      for (const pendingUrl of pendingUploadedImagesRef.current) {
        if (!keptSet.has(pendingUrl)) {
          deleteImageFromR2(pendingUrl);
        }
      }
      pendingUploadedImagesRef.current.clear();
      setVariants(cleanedVariants);
      setSkus(finalSkus);
      setVariantsEnabled(cleanedVariants.length > 0);
      setIsDirty(false);
      notifyAction('¡Variantes guardadas!', 'success');
      return true;
    } catch (err: any) {
      const msg =
        err?.message ||
        'No se pudieron guardar las variantes. Verifica tu conexión e intenta nuevamente.';
      setSaveError(msg);
      notifyAction(msg, 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  useUnsavedGuard({
    isDirty: !readOnly && isDirty,
    save: async () => performSave(),
    discard: () => {
      cleanupPendingUnsavedImages();
      setIsDirty(false);
    },
  });

  const groupSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const groupIds = useMemo(() => variants.map((v) => v.id), [variants]);

  const handleGroupDragEnd = (event: DragEndEvent) => {
    if (readOnly) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setVariants((prev) => {
      const oldIndex = prev.findIndex((v) => v.id === active.id);
      const newIndex = prev.findIndex((v) => v.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    setIsDirty(true);
  };

  const handleMoveGroup = (vIdx: number, delta: -1 | 1) => {
    if (readOnly) return;
    const target = vIdx + delta;
    if (target < 0 || target >= variants.length) return;
    setVariants((prev) => arrayMove(prev, vIdx, target));
    setIsDirty(true);
  };

  const handleUpdateGroup = (vIdx: number, updater: (v: ProductVariant) => ProductVariant) => {
    if (readOnly) return;
    setVariants((prev) => prev.map((v, idx) => (idx === vIdx ? updater(v) : v)));
    setIsDirty(true);
  };

  const handleRemoveGroup = (vIdx: number) => {
    if (readOnly) return;
    const removedId = variants[vIdx]?.id;
    setVariants((prev) => {
      const next = prev.filter((_, idx) => idx !== vIdx);
      if (next.length === 0) setVariantsEnabled(false);
      return next;
    });
    if (removedId) {
      setExpandedSectionWithRoute((prev) => (prev === removedId ? null : prev));
    }
    setIsDirty(true);
  };

  const handleAddGroup = (preset?: { title: string; options: string[] }) => {
    if (readOnly) return;
    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 5);
    const newVariantId = `v-${now}-${rand}`;
    const presetOptions = (preset?.options || ['']).map((optName, idx) => ({
      id: `opt-${now}-${rand}-${idx}`,
      name: optName,
      price: 0,
      hasStock: true,
      manageStock: false,
      stockQuantity: undefined,
      visible: true,
    }));
    setVariantsEnabled(true);
    setVariants((prev) => [
      ...prev,
      {
        id: newVariantId,
        title: preset?.title || '',
        isRequired: true,
        selectionType: 'una',
        options: presetOptions,
      },
    ]);
    setExpandedSectionWithRoute(newVariantId);
    setIsDirty(true);
  };

  const handleAddOption = (vIdx: number) => {
    if (readOnly) return;
    const newOpt: ProductVariantOption = {
      id: `opt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      price: 0,
      hasStock: true,
      manageStock: false,
      stockQuantity: undefined,
      visible: true,
    };
    setVariants((prev) =>
      prev.map((v, idx) => (idx === vIdx ? { ...v, options: [...v.options, newOpt] } : v))
    );
    setIsDirty(true);
  };

  const handleMoveOption = (vIdx: number, oIdx: number, delta: -1 | 1) => {
    if (readOnly) return;
    setVariants((prev) =>
      prev.map((v, idx) => {
        if (idx !== vIdx) return v;
        const target = oIdx + delta;
        if (target < 0 || target >= v.options.length) return v;
        return { ...v, options: arrayMove(v.options, oIdx, target) };
      })
    );
    setIsDirty(true);
  };

  const handleReorderOptions = (vIdx: number, oldIndex: number, newIndex: number) => {
    if (readOnly) return;
    setVariants((prev) =>
      prev.map((v, idx) =>
        idx === vIdx ? { ...v, options: arrayMove(v.options, oldIndex, newIndex) } : v
      )
    );
    setIsDirty(true);
  };

  const handleUpdateOption = (
    vIdx: number,
    oIdx: number,
    updater: (opt: ProductVariantOption) => ProductVariantOption
  ) => {
    if (readOnly) return;
    setVariants((prev) =>
      prev.map((v, idx) =>
        idx === vIdx
          ? { ...v, options: v.options.map((o, j) => (j === oIdx ? updater(o) : o)) }
          : v
      )
    );
    setIsDirty(true);
  };

  const handleRemoveOption = (vIdx: number, oIdx: number) => {
    if (readOnly) return;
    setVariants((prev) =>
      prev.map((v, idx) =>
        idx === vIdx ? { ...v, options: v.options.filter((_, j) => j !== oIdx) } : v
      )
    );
    setIsDirty(true);
  };

  // Option photo handlers
  const handleTriggerOptionPhotoUpload = (vIdx: number, oIdx: number) => {
    if (readOnly) return;
    setActiveVariantPhotoTarget({ vIdx, oIdx });
    variantPhotoInputRef.current?.click();
  };

  const handleVariantPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (readOnly) {
      input.value = '';
      return;
    }
    const files = Array.from(input.files || []);
    const target = activeVariantPhotoTarget;
    input.value = '';
    if (files.length === 0 || !target) return;

    const currentOpt = variants[target.vIdx]?.options[target.oIdx];
    const existingCount = resolveVariantOptionImages(currentOpt).length;
    const remainingSlots = Math.max(0, MAX_VARIANT_OPTION_IMAGES - existingCount);
    if (remainingSlots <= 0) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por opción.`, 'error');
      setActiveVariantPhotoTarget(null);
      return;
    }

    const opKey = `${target.vIdx}-${target.oIdx}`;
    setUploadingOptionKey(opKey);
    const uploadedUrls: string[] = [];
    try {
      for (const file of files.slice(0, remainingSlots)) {
        if (file.size > 25 * 1024 * 1024) {
          notifyAction(`"${file.name}" supera los 25MB permitidos.`, 'error');
          continue;
        }
        const res = await uploadImageToR2(file, 'products');
        if (
          res &&
          res.success &&
          res.url &&
          !res.url.startsWith('blob:') &&
          !res.url.startsWith('data:')
        ) {
          pendingUploadedImagesRef.current.add(res.url);
          uploadedUrls.push(res.url);
        } else {
          notifyAction(res?.error || `No se pudo subir "${file.name}".`, 'error');
        }
      }
      if (uploadedUrls.length > 0) {
        setVariants((prev) => {
          const next = [...prev];
          const group = next[target.vIdx];
          const opt = group?.options[target.oIdx];
          if (!group || !opt) return prev;
          const prevImgs = resolveVariantOptionImages(opt);
          const nextImgs = resolveVariantOptionImages({
            images: [...prevImgs, ...uploadedUrls],
          });
          const nextOptions = [...group.options];
          nextOptions[target.oIdx] = {
            ...opt,
            images: nextImgs,
            imageUrl: nextImgs[0] || undefined,
          };
          next[target.vIdx] = { ...group, options: nextOptions };
          return next;
        });
        setIsDirty(true);
      }
    } catch (err: any) {
      notifyAction(err?.message || 'Error al subir la foto.', 'error');
    } finally {
      setUploadingOptionKey(null);
      setActiveVariantPhotoTarget(null);
    }
  };

  const handleAssignExistingProductImageToOption = (
    vIdx: number,
    oIdx: number,
    imgUrl: string
  ) => {
    if (readOnly) return;
    let reachedLimit = false;
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      const exists = currentImgs.includes(imgUrl);
      if (!exists && currentImgs.length >= MAX_VARIANT_OPTION_IMAGES) {
        reachedLimit = true;
        return prev;
      }
      const nextImgs = exists
        ? currentImgs.filter((u) => u !== imgUrl)
        : resolveVariantOptionImages({ images: [...currentImgs, imgUrl] });
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      return next;
    });
    if (reachedLimit) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por opción.`, 'error');
      return;
    }
    setIsDirty(true);
  };

  const handleSetOptionCoverPhoto = (vIdx: number, oIdx: number, imgIdx: number) => {
    if (readOnly || imgIdx <= 0) return;
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      const selected = currentImgs[imgIdx];
      if (!selected) return prev;
      const nextImgs = [selected, ...currentImgs.filter((_, idx) => idx !== imgIdx)];
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      return next;
    });
    setIsDirty(true);
    notifyAction('Foto principal de la opción actualizada', 'success');
  };

  const handleRemoveOptionPhoto = (vIdx: number, oIdx: number, imgIdx: number) => {
    if (readOnly) return;
    let removedUrl: string | undefined;
    let nextSnapshot: ProductVariant[] = [];
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      const currentImgs = resolveVariantOptionImages(opt);
      removedUrl = currentImgs[imgIdx];
      const nextImgs = currentImgs.filter((_, idx) => idx !== imgIdx);
      const nextOptions = [...group.options];
      nextOptions[oIdx] = {
        ...opt,
        images: nextImgs,
        imageUrl: nextImgs[0] || undefined,
      };
      next[vIdx] = { ...group, options: nextOptions };
      nextSnapshot = next;
      return next;
    });
    if (removedUrl) {
      cleanupPendingImageIfUnused(removedUrl, nextSnapshot);
    }
    setIsDirty(true);
  };

  const handleClearOptionPhotos = (vIdx: number, oIdx: number) => {
    if (readOnly) return;
    let removedUrls: string[] = [];
    let nextSnapshot: ProductVariant[] = [];
    setVariants((prev) => {
      const next = [...prev];
      const group = next[vIdx];
      const opt = group?.options[oIdx];
      if (!group || !opt) return prev;
      removedUrls = resolveVariantOptionImages(opt);
      const nextOptions = [...group.options];
      nextOptions[oIdx] = { ...opt, images: [], imageUrl: undefined };
      next[vIdx] = { ...group, options: nextOptions };
      nextSnapshot = next;
      return next;
    });
    for (const oldUrl of removedUrls) {
      cleanupPendingImageIfUnused(oldUrl, nextSnapshot);
    }
    setIsDirty(true);
    setVariantPhotoPopoverKey(null);
  };

  // SKU handlers
  const updateSkuByCombinationKey = (
    combinationKey: string,
    updater: (skuItem: ProductSku) => ProductSku
  ) => {
    if (readOnly) return;
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      return synced.map((s) => (s.combinationKey === combinationKey ? updater(s) : s));
    });
    setIsDirty(true);
  };

  const handleApplyBulkSkuValues = () => {
    if (readOnly) return;
    const applyPrice = bulkPriceInput.trim() !== '';
    const applyStock = bulkStockInput.trim() !== '';
    if (!applyPrice && !applyStock) {
      setBulkPopoverOpen(false);
      return;
    }
    const parsedPrice = applyPrice ? Math.max(0, parseFloat(bulkPriceInput) || 0) : 0;
    const parsedStock = applyStock ? Math.max(0, parseInt(bulkStockInput, 10) || 0) : 0;
    const targetKeys = new Set(
      filteredSkus.filter((s) => s.visible !== false).map((s) => s.combinationKey)
    );
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      return synced.map((s) => {
        if (!targetKeys.has(s.combinationKey)) return s;
        return {
          ...s,
          ...(applyPrice ? { price: parsedPrice } : {}),
          ...(applyStock
            ? { manageStock: true, stockQuantity: parsedStock, hasStock: parsedStock > 0 }
            : {}),
        };
      });
    });
    setBulkPriceInput('');
    setBulkStockInput('');
    setBulkPopoverOpen(false);
    setIsDirty(true);
    notifyAction(`Aplicado a ${targetKeys.size} combinaciones`, 'success');
  };

  const activeCodeModalSku = activeCodeModalKey
    ? effectiveSkus.find((s) => s.combinationKey === activeCodeModalKey) || null
    : null;

  const openCodeModal = (skuItem: ProductSku) => {
    setModalBarcodeDraft(skuItem.barcode || '');
    setModalSkuDraft(skuItem.sku || '');
    setActiveCodeModalKey(skuItem.combinationKey);
  };

  const handleCloseCodeModal = () => {
    if (activeCodeModalSku && !readOnly) {
      const trimmedSku = modalSkuDraft.trim();
      const prevSku = (activeCodeModalSku.sku || '').trim();
      const trimmedBarcode = modalBarcodeDraft.trim();
      const prevBarcode = (activeCodeModalSku.barcode || '').trim();

      let nextBarcode = trimmedBarcode;
      if (!nextBarcode) {
        const used = new Set(
          effectiveSkus
            .filter((s) => s.combinationKey !== activeCodeModalSku.combinationKey)
            .map((s) => (s.barcode || '').trim())
            .filter(Boolean)
        );
        nextBarcode = generateAutoBarcode(used);
        autoBarcodeByKeyRef.current.set(activeCodeModalSku.combinationKey, nextBarcode);
      }

      if (trimmedSku !== prevSku || nextBarcode !== prevBarcode) {
        updateSkuByCombinationKey(activeCodeModalSku.combinationKey, (s) => ({
          ...s,
          sku: trimmedSku || undefined,
          barcode: nextBarcode,
        }));
      }
    }
    setActiveCodeModalKey(null);
  };

  const handleRegenerateModalBarcode = () => {
    if (!activeCodeModalSku || readOnly) return;
    const used = new Set(
      effectiveSkus
        .filter((s) => s.combinationKey !== activeCodeModalSku.combinationKey)
        .map((s) => (s.barcode || '').trim())
        .filter(Boolean)
    );
    const nextBarcode = generateAutoBarcode(used);
    autoBarcodeByKeyRef.current.set(activeCodeModalSku.combinationKey, nextBarcode);
    setModalBarcodeDraft(nextBarcode);
    updateSkuByCombinationKey(activeCodeModalSku.combinationKey, (s) => ({
      ...s,
      barcode: nextBarcode,
    }));
  };

  // Loading Skeleton State
  if (!product && !catalogReady) {
    return (
      <div className="w-full flex-1 min-h-0 flex flex-col bg-white rounded-2xl border border-slate-200/80 overflow-hidden animate-fade-in">
        <div className="h-14 px-5 border-b border-slate-200/80 flex items-center justify-between">
          <div className="h-5 w-64 rounded-md bg-slate-200/70 animate-pulse" />
          <div className="h-9 w-36 rounded-lg bg-slate-200/70 animate-pulse" />
        </div>
        <div className="p-5 max-w-5xl w-full mx-auto space-y-4">
          <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  // Not Found State
  if (!product) {
    return (
      <div className="w-full flex-1 min-h-0 flex items-center justify-center bg-white rounded-2xl border border-slate-200/80 p-6">
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-base font-bold text-slate-900">Producto no encontrado</p>
          <Button type="button" onClick={onBackToProducts} className="rounded-xl">
            Volver a productos
          </Button>
        </div>
      </div>
    );
  }

  const basePriceStr = product.price !== undefined ? String(product.price) : '0';
  const totalOptionsCount = variants.reduce((acc, v) => acc + v.options.length, 0);
  const activeSkusCount = effectiveSkus.filter((s) => s.visible !== false).length;

  return (
    <div className="fixed inset-0 z-[105] bg-slate-50/70 flex flex-col overflow-hidden md:static md:inset-auto md:z-auto md:flex-1 md:min-h-0 md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:overflow-hidden animate-fade-in">
      <input
        type="file"
        ref={variantPhotoInputRef}
        accept="image/*,.avif"
        multiple
        onChange={handleVariantPhotoFileChange}
        className="hidden"
      />

      {/* Top Breadcrumb & Action Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200/80 shrink-0 px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => requestLeave(onBackToProduct)}
            aria-label="Volver al producto"
            className="-ml-1 text-slate-700 shrink-0"
          >
            <IoArrowBackOutline className="w-5 h-5" />
          </Button>

          {productCover ? (
            <img
              src={productCover}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 hidden sm:block"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 items-center justify-center shrink-0 hidden sm:flex">
              <IoCubeOutline className="w-4 h-4 text-slate-400" />
            </div>
          )}

          <div className="min-w-0">
            <nav
              aria-label="Ruta del producto"
              className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0"
            >
              <button
                type="button"
                onClick={() => requestLeave(onBackToProducts)}
                className="hover:text-slate-900 transition-colors cursor-pointer hidden sm:inline shrink-0"
              >
                Productos
              </button>
              <span className="hidden sm:inline text-slate-300">/</span>
              <button
                type="button"
                onClick={() => requestLeave(onBackToProduct)}
                className="hover:text-slate-900 transition-colors truncate max-w-[140px] sm:max-w-[240px] cursor-pointer font-medium text-slate-700"
              >
                {product.name}
              </button>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 shrink-0">Variantes</span>
            </nav>
            <div className="text-[11px] text-slate-500 tabular-nums truncate">
              Precio base:{' '}
              <span className="font-semibold text-slate-700">
                {currencySymbol} {formatPriceNumber(product.price)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => requestLeave(onBackToProduct)}
            className="rounded-lg whitespace-nowrap shrink-0 hidden sm:inline-flex"
          >
            Editar producto
          </Button>

          {!readOnly && (
            <Button
              type="button"
              size="sm"
              disabled={!isDirty || isSaving}
              onClick={performSave}
              className="rounded-lg px-4 whitespace-nowrap shrink-0"
            >
              {isSaving ? (
                <>
                  <Spinner />
                  <span>Guardando...</span>
                </>
              ) : isDirty ? (
                'Guardar cambios'
              ) : (
                'Guardado'
              )}
            </Button>
          )}
        </div>
      </header>

      {/* Scrollable Workspace Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4 pb-12">
        <div className="max-w-5xl mx-auto space-y-3 sm:space-y-4">
          {saveError && (
            <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
              <IoAlertCircleOutline className="w-5 h-5 text-rose-600" />
              <AlertDescription className="text-xs sm:text-sm text-rose-800">
                {saveError}
              </AlertDescription>
            </Alert>
          )}

          {/* Top Configuration Strip */}
          <div className="rounded-xl border border-slate-200/90 bg-white px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <Switch
                  checked={variantsEnabled}
                  disabled={readOnly}
                  aria-label="Variantes activas"
                  onCheckedChange={(checked) => {
                    if (readOnly) return;
                    setVariantsEnabled(checked);
                    setIsDirty(true);
                    if (checked && variants.length === 0) {
                      handleAddGroup();
                    }
                  }}
                />
                <span className="text-sm font-semibold text-slate-900">Variantes activas</span>
              </label>

              {variantsEnabled && (
                <div className="text-xs text-slate-500 tabular-nums flex items-center gap-2">
                  <span>
                    {variants.length} {variants.length === 1 ? 'grupo' : 'grupos'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {totalOptionsCount} {totalOptionsCount === 1 ? 'opción' : 'opciones'}
                  </span>
                  {effectiveSkus.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#1b4d3e]">
                        {activeSkusCount}/{effectiveSkus.length} SKUs
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {variantsEnabled && variants.length > 0 && !readOnly && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleAddGroup()}
                className="h-8 rounded-lg border-[#1b4d3e]/40 text-[#1b4d3e] hover:bg-[#ecfdf5] whitespace-nowrap shrink-0 ml-auto"
              >
                <IoAddOutline className="w-4 h-4" />
                <span>Agregar grupo</span>
              </Button>
            )}
          </div>

          {/* Variants Disabled / Empty State */}
          {(!variantsEnabled || variants.length === 0) && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-3">
              <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center mx-auto">
                <IoLayersOutline className="w-4 h-4" />
              </div>
              <p className="text-sm font-semibold text-slate-800">Sin grupos</p>
              {!readOnly && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {VARIANT_PRESETS.map((preset) => (
                    <Button
                      key={preset.title}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleAddGroup(preset)}
                      className="rounded-lg text-xs"
                    >
                      <IoAddOutline className="w-3.5 h-3.5" />
                      <span>{preset.title}</span>
                    </Button>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddGroup()}
                    className="rounded-lg text-xs"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Grupo nuevo</span>
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Ordered Variant Groups */}
          {variantsEnabled && variants.length > 0 && (
            <DndContext
              sensors={groupSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleGroupDragEnd}
            >
              <SortableContext items={groupIds} strategy={verticalListSortingStrategy}>
                <div className="space-y-2.5">
                  {variants.map((v, vIdx) => (
                    <SortableVariantGroup
                      key={v.id}
                      variant={v}
                      vIdx={vIdx}
                      totalGroups={variants.length}
                      isCollapsed={expandedSectionId !== v.id}
                      readOnly={readOnly}
                      currencySymbol={currencySymbol}
                      basePricePlaceholder={basePriceStr}
                      productGalleryImages={productGalleryImages}
                      uploadingOptionKey={uploadingOptionKey}
                      variantPhotoPopoverKey={variantPhotoPopoverKey}
                      setVariantPhotoPopoverKey={setVariantPhotoPopoverKey}
                      onToggleCollapse={(id) =>
                        setExpandedSectionWithRoute((prev) => (prev === id ? null : id))
                      }
                      onCollapseGroup={(id) =>
                        setExpandedSectionWithRoute((prev) => (prev === id ? null : prev))
                      }
                      onMoveGroup={handleMoveGroup}
                      onUpdateGroup={handleUpdateGroup}
                      onRemoveGroup={handleRemoveGroup}
                      onAddOption={handleAddOption}
                      onMoveOption={handleMoveOption}
                      onReorderOptions={handleReorderOptions}
                      onUpdateOption={handleUpdateOption}
                      onRemoveOption={handleRemoveOption}
                      onTriggerOptionPhotoUpload={handleTriggerOptionPhotoUpload}
                      onAssignExistingProductImageToOption={
                        handleAssignExistingProductImageToOption
                      }
                      onSetOptionCoverPhoto={handleSetOptionCoverPhoto}
                      onRemoveOptionPhoto={handleRemoveOptionPhoto}
                      onClearOptionPhotos={handleClearOptionPhotos}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {/* Combinaciones / SKUs Data Table (collapsible by default) */}
          {variantsEnabled && effectiveSkus.length > 0 && (
            <section className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
              <div
                className={`px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${
                  isCombinationsCollapsed ? 'hover:bg-slate-50/70 transition-colors' : 'border-b border-slate-200/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSectionWithRoute((prev) =>
                      prev === COMBINATIONS_SECTION_ID ? null : COMBINATIONS_SECTION_ID
                    )
                  }
                  className="flex items-center gap-2 text-left cursor-pointer min-w-0 flex-1"
                >
                  <span className="text-sm font-bold text-slate-900">Combinaciones</span>
                  <span className="text-xs font-medium text-[#1b4d3e] tabular-nums">
                    {activeSkusCount}/{effectiveSkus.length}
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  {!isCombinationsCollapsed && (
                    <>
                      {effectiveSkus.length > 5 && (
                        <div className="relative w-40 sm:w-48">
                          <IoSearchOutline className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <Input
                            type="text"
                            value={skuSearch}
                            onChange={(e) => setSkuSearch(e.target.value)}
                            placeholder="Filtrar..."
                            className="h-8 pl-8 text-xs bg-slate-50"
                          />
                        </div>
                      )}

                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                        {(
                          [
                            { id: 'all', label: 'Todas' },
                            { id: 'active', label: 'Activas' },
                            { id: 'hidden', label: 'Ocultas' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setSkuFilter(f.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                              skuFilter === f.id
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {!readOnly && (
                        <Popover open={bulkPopoverOpen} onOpenChange={setBulkPopoverOpen}>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              className="h-8 rounded-lg text-xs whitespace-nowrap shrink-0"
                            >
                              Aplicar en lote
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="w-64 p-3 rounded-xl space-y-3 z-[160]">
                        <div className="text-xs font-semibold text-slate-900">
                          Aplicar a combinaciones activas
                        </div>
                        <div className="space-y-2">
                          <div>
                            <Label className="text-xs text-slate-600 mb-1 block">
                              Precio ({currencySymbol})
                            </Label>
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              value={bulkPriceInput}
                              onChange={(e) => setBulkPriceInput(e.target.value)}
                              placeholder="Sin cambio"
                              className="h-8 text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-slate-600 mb-1 block">Stock</Label>
                            <Input
                              type="number"
                              min="0"
                              value={bulkStockInput}
                              onChange={(e) => setBulkStockInput(e.target.value)}
                              placeholder="Sin cambio"
                              className="h-8 text-xs tabular-nums"
                            />
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleApplyBulkSkuValues}
                          className="w-full h-8 rounded-lg text-xs"
                        >
                          Aplicar
                        </Button>
                      </PopoverContent>
                    </Popover>
                      )}
                    </>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      setExpandedSectionWithRoute((prev) =>
                        prev === COMBINATIONS_SECTION_ID ? null : COMBINATIONS_SECTION_ID
                      )
                    }
                    aria-label={
                      isCombinationsCollapsed ? 'Expandir combinaciones' : 'Contraer combinaciones'
                    }
                    className="size-8 text-slate-500 hover:text-slate-800"
                  >
                    {isCombinationsCollapsed ? (
                      <IoChevronDownOutline className="w-4 h-4" />
                    ) : (
                      <IoChevronUpOutline className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>

              {!isCombinationsCollapsed && estimatedSkuComboCount > MAX_HYBRID_SKU_COMBINATIONS && (
                <div className="p-3 border-b border-amber-200 bg-amber-50">
                  <Alert className="border-0 bg-transparent p-0 text-amber-900">
                    <IoAlertCircleOutline className="w-4 h-4 text-amber-600" />
                    <AlertTitle className="text-xs font-semibold">
                      Máximo {MAX_HYBRID_SKU_COMBINATIONS} combinaciones
                    </AlertTitle>
                    <AlertDescription className="text-[11px] text-amber-800">
                      Hay {estimatedSkuComboCount} posibles; se muestran las primeras{' '}
                      {MAX_HYBRID_SKU_COMBINATIONS}.
                    </AlertDescription>
                  </Alert>
                </div>
              )}

              {/* Desktop Data Grid & Mobile List */}
              {!isCombinationsCollapsed && (
                <>
                  {/* Desktop Data Grid */}
                  <div className="hidden md:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50/50 hover:bg-slate-50/50">
                          <TableHead>Combinación</TableHead>
                          <TableHead className="w-32">Precio</TableHead>
                          <TableHead className="w-40">Stock</TableHead>
                          {moduleMayoristas && (
                            <TableHead className="w-44">Mayorista</TableHead>
                          )}
                          <TableHead className="w-44">SKU y código</TableHead>
                          <TableHead className="w-20 text-right">Activa</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSkus.map((skuItem) => {
                          const isActive = skuItem.visible !== false;

                          return (
                            <TableRow
                              key={skuItem.combinationKey}
                              className={!isActive ? 'bg-slate-50/60 opacity-65' : undefined}
                            >
                              <TableCell className="py-2 font-medium text-xs text-slate-900">
                                  <span className={!isActive ? 'line-through text-slate-400' : undefined}>
                                    {skuItem.label}
                                  </span>
                                </TableCell>

                                <TableCell className="py-2">
                                  <InputGroup className="w-28 h-8 rounded-lg border-slate-200 bg-white shadow-none">
                                    <InputGroupAddon align="inline-start" className="pl-2">
                                      <InputGroupText className="text-xs text-slate-400">
                                        {currencySymbol}
                                      </InputGroupText>
                                    </InputGroupAddon>
                                    <InputGroupInput
                                      type="number"
                                      step="any"
                                      min="0"
                                      disabled={readOnly || !isActive}
                                      value={skuItem.price === 0 ? '' : skuItem.price}
                                      placeholder={basePriceStr}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const parsed =
                                          val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
                                        updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                          ...s,
                                          price: parsed,
                                        }));
                                      }}
                                      className="h-full px-1.5 text-xs text-slate-900 tabular-nums"
                                    />
                                  </InputGroup>
                                </TableCell>

                                <TableCell className="py-2">
                                  <div className="flex items-center gap-2">
                                    <Switch
                                      checked={Boolean(skuItem.manageStock)}
                                      disabled={readOnly || !isActive}
                                      aria-label={`Stock de ${skuItem.label}`}
                                      onCheckedChange={(checked) =>
                                        updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                          ...s,
                                          manageStock: checked,
                                          hasStock: checked
                                            ? typeof s.stockQuantity === 'number'
                                              ? s.stockQuantity > 0
                                              : true
                                            : true,
                                        }))
                                      }
                                    />
                                    {Boolean(skuItem.manageStock) ? (
                                      <Input
                                        type="number"
                                        min="0"
                                        disabled={readOnly || !isActive}
                                        value={skuItem.stockQuantity ?? ''}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const raw = e.target.value.trim();
                                          const parsed =
                                            raw === ''
                                              ? undefined
                                              : Math.max(0, parseInt(raw, 10) || 0);
                                          updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                            ...s,
                                            stockQuantity: parsed,
                                            hasStock: parsed !== undefined ? parsed > 0 : true,
                                          }));
                                        }}
                                        className="w-20 h-8 px-2 bg-white text-xs font-semibold tabular-nums"
                                      />
                                    ) : (
                                      <span className="text-xs text-slate-400">Ilimitado</span>
                                    )}
                                  </div>
                                </TableCell>

                                {moduleMayoristas && (() => {
                                  const ownTiersCount = Array.isArray(skuItem.wholesaleTiers)
                                    ? skuItem.wholesaleTiers.length
                                    : 0;
                                  return (
                                    <TableCell className="py-2">
                                      <button
                                        type="button"
                                        disabled={!isActive}
                                        onClick={() => {
                                          setActiveWholesaleSkuKey(skuItem.combinationKey);
                                          setSkuTierDraftQty('');
                                          setSkuTierDraftMode('fixed');
                                          setSkuTierDraftValue('');
                                          setSkuTierError(null);
                                        }}
                                        className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                          ownTiersCount > 0
                                            ? 'border-[#1b4d3e]/40 bg-[#ecfdf5] text-[#1b4d3e] font-semibold'
                                            : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800'
                                        }`}
                                      >
                                        <span className="truncate tabular-nums">
                                          {ownTiersCount > 0
                                            ? `${ownTiersCount} ${ownTiersCount === 1 ? 'tramo propio' : 'tramos propios'}`
                                            : 'Hereda general'}
                                        </span>
                                      </button>
                                    </TableCell>
                                  );
                                })()}

                                <TableCell className="py-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => openCodeModal(skuItem)}
                                    title={`Código: ${skuItem.barcode || '—'}${skuItem.sku ? ` · SKU: ${skuItem.sku}` : ''}`}
                                    className="h-8 max-w-[170px] px-2.5 rounded-lg border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-[#1b4d3e]/50 hover:text-[#1b4d3e] justify-start gap-1.5"
                                  >
                                    <Barcode className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    <span className="truncate tabular-nums">
                                      {skuItem.sku?.trim() || skuItem.barcode || 'Ver códigos'}
                                    </span>
                                  </Button>
                                </TableCell>

                                <TableCell className="py-2 text-right">
                                  <Switch
                                    checked={isActive}
                                    disabled={readOnly}
                                    aria-label={`Activar ${skuItem.label}`}
                                    onCheckedChange={(checked) =>
                                      updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                        ...s,
                                        visible: checked,
                                      }))
                                    }
                                  />
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    {/* Mobile Compact List */}
                    <div className="md:hidden divide-y divide-slate-100">
                      {filteredSkus.map((skuItem) => {
                        const isActive = skuItem.visible !== false;

                        return (
                          <div
                            key={skuItem.combinationKey}
                            className={`p-2.5 space-y-2 ${!isActive ? 'bg-slate-50/60 opacity-65' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2.5">
                              <span
                                className={`text-sm font-semibold truncate ${
                                  !isActive ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {skuItem.label}
                              </span>
                              <Switch
                                checked={isActive}
                                disabled={readOnly}
                                aria-label={`Activar ${skuItem.label}`}
                                onCheckedChange={(checked) =>
                                  updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                    ...s,
                                    visible: checked,
                                  }))
                                }
                              />
                            </div>

                            {isActive && (
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <InputGroup className="h-9 rounded-lg border-slate-200 bg-white shadow-none">
                                    <InputGroupAddon align="inline-start" className="pl-2">
                                      <InputGroupText className="text-xs text-slate-400">
                                        {currencySymbol}
                                      </InputGroupText>
                                    </InputGroupAddon>
                                    <InputGroupInput
                                      type="number"
                                      step="any"
                                      min="0"
                                      disabled={readOnly}
                                      value={skuItem.price === 0 ? '' : skuItem.price}
                                      placeholder={basePriceStr}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const parsed =
                                          val === '' ? 0 : Math.max(0, parseFloat(val) || 0);
                                        updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                          ...s,
                                          price: parsed,
                                        }));
                                      }}
                                      className="h-full px-1.5 text-sm tabular-nums"
                                    />
                                  </InputGroup>

                                  <div className="flex items-center gap-2 justify-end">
                                    <Switch
                                      checked={Boolean(skuItem.manageStock)}
                                      disabled={readOnly}
                                      onCheckedChange={(checked) =>
                                        updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                          ...s,
                                          manageStock: checked,
                                          hasStock: checked
                                            ? typeof s.stockQuantity === 'number'
                                              ? s.stockQuantity > 0
                                              : true
                                            : true,
                                        }))
                                      }
                                    />
                                    {Boolean(skuItem.manageStock) ? (
                                      <Input
                                        type="number"
                                        min="0"
                                        disabled={readOnly}
                                        value={skuItem.stockQuantity ?? ''}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const raw = e.target.value.trim();
                                          const parsed =
                                            raw === ''
                                              ? undefined
                                              : Math.max(0, parseInt(raw, 10) || 0);
                                          updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                            ...s,
                                            stockQuantity: parsed,
                                            hasStock: parsed !== undefined ? parsed > 0 : true,
                                          }));
                                        }}
                                        className="w-20 h-9 px-2 bg-white text-sm font-semibold tabular-nums"
                                      />
                                    ) : (
                                      <span className="text-xs text-slate-500">Ilimitado</span>
                                    )}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => openCodeModal(skuItem)}
                                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white hover:border-[#1b4d3e]/50 flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5 min-w-0">
                                    <Barcode className="w-4 h-4 text-slate-400 shrink-0" />
                                    <span className="font-medium truncate">
                                      {skuItem.sku?.trim() ? `SKU: ${skuItem.sku}` : 'SKU y código'}
                                    </span>
                                  </span>
                                  <span className="text-slate-400 tabular-nums shrink-0">
                                    {skuItem.barcode}
                                  </span>
                                </button>

                                {moduleMayoristas && (() => {
                                  const ownTiersCount = Array.isArray(skuItem.wholesaleTiers)
                                    ? skuItem.wholesaleTiers.length
                                    : 0;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveWholesaleSkuKey(skuItem.combinationKey);
                                        setSkuTierDraftQty('');
                                        setSkuTierDraftMode('fixed');
                                        setSkuTierDraftValue('');
                                        setSkuTierError(null);
                                      }}
                                      className={`w-full h-9 px-3 rounded-lg border flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                        ownTiersCount > 0
                                          ? 'border-[#1b4d3e]/40 bg-[#ecfdf5] text-[#1b4d3e] font-semibold'
                                          : 'border-slate-200 bg-white text-slate-600'
                                      }`}
                                    >
                                      <span>Mayorista</span>
                                      <span className="tabular-nums">
                                        {ownTiersCount > 0
                                          ? `${ownTiersCount} ${ownTiersCount === 1 ? 'tramo propio' : 'tramos propios'}`
                                          : 'Hereda regla general'}
                                      </span>
                                    </button>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Modal: Código de barras y SKU por combinación */}
      <Dialog
        open={Boolean(activeCodeModalSku)}
        onOpenChange={(open) => {
          if (!open) handleCloseCodeModal();
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-4">
          <DialogHeader className="text-left pr-6">
            <DialogTitle className="text-base md:text-lg font-bold text-slate-900">
              Código de barras y SKU
            </DialogTitle>
            {activeCodeModalSku && (
              <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
                {activeCodeModalSku.label}
              </p>
            )}
          </DialogHeader>

          {activeCodeModalSku && (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                El código de barras se genera automáticamente para que puedas escanear o buscar esta combinación rápido en Caja POS.
              </p>

              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="block text-xs font-semibold text-slate-700">
                      Código de barras
                    </Label>
                    {!readOnly && (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={handleRegenerateModalBarcode}
                        className="h-auto p-0 text-xs"
                      >
                        <IoRefreshOutline className="w-3.5 h-3.5" />
                        <span>Regenerar</span>
                      </Button>
                    )}
                  </div>
                  <Input
                    type="text"
                    disabled={readOnly}
                    value={modalBarcodeDraft}
                    onChange={(e) => {
                      if (readOnly) return;
                      const val = e.target.value;
                      setModalBarcodeDraft(val);
                      if (val.trim()) {
                        updateSkuByCombinationKey(activeCodeModalSku.combinationKey, (s) => ({
                          ...s,
                          barcode: val.trim(),
                        }));
                      }
                    }}
                    placeholder="Generado automáticamente"
                    className="h-10 rounded-xl border-slate-300 tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="block text-xs font-semibold text-slate-700">
                    SKU <span className="font-normal text-slate-400">(opcional)</span>
                  </Label>
                  <Input
                    type="text"
                    disabled={readOnly}
                    value={modalSkuDraft}
                    onChange={(e) => {
                      if (readOnly) return;
                      const val = e.target.value;
                      setModalSkuDraft(val);
                      updateSkuByCombinationKey(activeCodeModalSku.combinationKey, (s) => ({
                        ...s,
                        sku: val || undefined,
                      }));
                    }}
                    placeholder="Ej: POLO-NEG-M"
                    className="h-10 rounded-xl border-slate-300"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 border-t border-slate-100">
            <Button
              type="button"
              onClick={handleCloseCodeModal}
              className="w-full sm:w-auto h-10 sm:h-9 px-5 rounded-xl"
            >
              Listo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Precios mayoristas específicos por SKU */}
      {(() => {
        const activeWholesaleSku = activeWholesaleSkuKey
          ? effectiveSkus.find((s) => s.combinationKey === activeWholesaleSkuKey) || null
          : null;
        const skuTiers: ProductWholesaleTier[] = Array.isArray(activeWholesaleSku?.wholesaleTiers)
          ? [...(activeWholesaleSku?.wholesaleTiers || [])].sort(
              (a, b) => a.minQuantity - b.minQuantity
            )
          : [];
        const retailBase =
          activeWholesaleSku && Number(activeWholesaleSku.price) > 0
            ? Number(activeWholesaleSku.price)
            : Number(product?.price || 0);

        const parsedQty = Math.trunc(Number(skuTierDraftQty));
        const parsedVal = Number(skuTierDraftValue.replace(/,/g, '.'));
        const isDraftValid =
          skuTierDraftQty.trim() !== '' &&
          skuTierDraftValue.trim() !== '' &&
          Number.isFinite(parsedQty) &&
          parsedQty >= 2 &&
          Number.isFinite(parsedVal) &&
          (skuTierDraftMode === 'percent' ? parsedVal > 0 && parsedVal <= 99.99 : parsedVal >= 0);

        const handleAddSkuTier = () => {
          if (!activeWholesaleSku || readOnly) return;
          if (!isDraftValid) {
            setSkuTierError(
              skuTierDraftMode === 'percent'
                ? 'Ingresa cantidad mínima (>= 2) y porcentaje entre 0.01 y 99.99%.'
                : 'Ingresa cantidad mínima (>= 2) y un precio fijo válido.'
            );
            return;
          }
          setSkuTierError(null);
          const nextTier: ProductWholesaleTier = {
            id: `swt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            minQuantity: parsedQty,
            discountType: skuTierDraftMode,
            unitPrice: skuTierDraftMode === 'percent' ? 0 : Number(parsedVal.toFixed(2)),
            discountPercent: skuTierDraftMode === 'percent' ? Number(parsedVal.toFixed(2)) : null,
          };
          updateSkuByCombinationKey(activeWholesaleSku.combinationKey, (s) => {
            const existing = Array.isArray(s.wholesaleTiers) ? s.wholesaleTiers : [];
            const nextList = [...existing.filter((t) => t.minQuantity !== nextTier.minQuantity), nextTier]
              .sort((a, b) => a.minQuantity - b.minQuantity)
              .map((t, idx) => ({ ...t, sortOrder: idx }));
            return { ...s, wholesaleTiers: nextList };
          });
          setSkuTierDraftQty('');
          setSkuTierDraftValue('');
        };

        return (
          <Dialog
            open={Boolean(activeWholesaleSku)}
            onOpenChange={(open) => {
              if (!open) setActiveWholesaleSkuKey(null);
            }}
          >
            <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-5 gap-4">
              <DialogHeader className="text-left pr-6">
                <DialogTitle className="text-base md:text-lg font-bold text-slate-900">
                  Mayorista por combinación
                </DialogTitle>
                {activeWholesaleSku && (
                  <p className="text-xs font-medium text-slate-500 mt-0.5 truncate tabular-nums">
                    {activeWholesaleSku.label} · Base {currencySymbol} {formatPriceNumber(retailBase)}
                  </p>
                )}
              </DialogHeader>

              {activeWholesaleSku && (
                <div className="space-y-3.5">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Si agregas tramos aquí, reemplazarán la regla general del producto para esta combinación. Si lo dejas vacío, heredará la regla general.
                  </p>

                  {skuTiers.length > 0 ? (
                    <div className="space-y-2">
                      {skuTiers.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-semibold text-slate-900 tabular-nums">
                            Desde {t.minQuantity} uds
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#1b4d3e] tabular-nums">
                              {t.discountType === 'percent'
                                ? `-${Number(t.discountPercent ?? 0)}%`
                                : `${currencySymbol} ${formatPriceNumber(t.unitPrice)}`}
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSkuByCombinationKey(activeWholesaleSku.combinationKey, (s) => ({
                                    ...s,
                                    wholesaleTiers: (s.wholesaleTiers || [])
                                      .filter((item) => item.id !== t.id)
                                      .map((item, idx) => ({ ...item, sortOrder: idx })),
                                  }))
                                }
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                                aria-label="Eliminar tramo"
                              >
                                <IoTrashOutline className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-3.5 py-3 text-xs text-slate-500 text-center">
                      Sin tramos propios: hereda la regla general del producto.
                    </div>
                  )}

                  {!readOnly && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 space-y-2">
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 w-full">
                        {(
                          [
                            { id: 'fixed', label: 'Precio fijo' },
                            { id: 'percent', label: '% Descuento' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSkuTierDraftMode(m.id);
                              setSkuTierError(null);
                            }}
                            className={`flex-1 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                              skuTierDraftMode === m.id
                                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min={2}
                          value={skuTierDraftQty}
                          onChange={(e) => setSkuTierDraftQty(e.target.value)}
                          placeholder="Cant."
                          aria-label="Cantidad mínima"
                          className="w-20 h-9 rounded-xl text-center text-xs font-semibold tabular-nums"
                        />
                        <InputGroup className="flex-1 h-9 rounded-xl border-slate-200 bg-white shadow-none">
                          <InputGroupAddon align="inline-start" className="pl-2.5">
                            <InputGroupText className="text-xs font-semibold text-slate-400">
                              {skuTierDraftMode === 'percent' ? '%' : currencySymbol}
                            </InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            type="number"
                            step="any"
                            min={skuTierDraftMode === 'percent' ? '0.01' : '0'}
                            max={skuTierDraftMode === 'percent' ? '99.99' : undefined}
                            value={skuTierDraftValue}
                            onChange={(e) => setSkuTierDraftValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddSkuTier();
                              }
                            }}
                            placeholder={skuTierDraftMode === 'percent' ? '15' : '0,00'}
                            className="h-full px-2 text-xs font-semibold tabular-nums"
                          />
                        </InputGroup>
                        <Button
                          type="button"
                          size="icon-sm"
                          onClick={handleAddSkuTier}
                          disabled={!isDraftValid}
                          aria-label="Agregar tramo"
                          className="rounded-xl shrink-0"
                        >
                          <IoCheckmarkOutline className="w-4 h-4" />
                        </Button>
                      </div>
                      {skuTierError && (
                        <p className="text-xs text-rose-600 font-medium">{skuTierError}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <DialogFooter className="pt-2 border-t border-slate-100 flex-row flex-wrap justify-between gap-2">
                {!readOnly && activeWholesaleSku && skuTiers.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      updateSkuByCombinationKey(activeWholesaleSku.combinationKey, (s) => ({
                        ...s,
                        wholesaleTiers: [],
                      }));
                    }}
                    className="h-9 rounded-xl text-xs text-slate-700"
                  >
                    Restablecer a regla general
                  </Button>
                ) : (
                  <div />
                )}
                <Button
                  type="button"
                  onClick={() => setActiveWholesaleSkuKey(null)}
                  className="h-9 px-5 rounded-xl text-xs"
                >
                  Listo
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}
    </div>
  );
};
