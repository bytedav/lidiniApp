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
import { GripVertical } from 'lucide-react';
import { Product, ProductSku, ProductVariant, ProductVariantOption } from '../types';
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
  IoSearchOutline,
  IoTrashOutline,
} from '../components/Icons';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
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
  readOnly?: boolean;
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
  isCombinableGroup: boolean;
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
  isCombinableGroup,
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

        {!showStockColumn && isCombinableGroup && (
          <div className="hidden lg:flex items-center justify-end w-28 shrink-0">
            <span className="text-[11px] text-slate-400">Stock en SKU</span>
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
  priceByVariant: boolean;
  currencySymbol: string;
  basePricePlaceholder: string;
  productGalleryImages: string[];
  uploadingOptionKey: string | null;
  variantPhotoPopoverKey: string | null;
  setVariantPhotoPopoverKey: (key: string | null) => void;
  onToggleCollapse: (variantId: string) => void;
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
  priceByVariant,
  currencySymbol,
  basePricePlaceholder,
  productGalleryImages,
  uploadingOptionKey,
  variantPhotoPopoverKey,
  setVariantPhotoPopoverKey,
  onToggleCollapse,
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
    (!isComb && priceByVariant) || variant.options.some((o) => Number(o.price || 0) > 0);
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

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border bg-white overflow-hidden transition-shadow ${
        isDragging ? 'border-[#1b4d3e] shadow-md opacity-90 z-20 relative' : 'border-slate-200/90'
      }`}
    >
      {/* Group Header Bar */}
      <div className="bg-slate-50/80 border-b border-slate-200/80 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Drag Handle + Order + Group Name */}
        <div className="flex items-center gap-2 flex-1 min-w-[210px]">
          {!readOnly && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                ref={setActivatorNodeRef}
                type="button"
                {...attributes}
                {...listeners}
                aria-label={`Arrastrar grupo ${variant.title || vIdx + 1}`}
                title="Arrastrar grupo para reordenar"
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
                  title="Subir orden"
                  className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                >
                  <IoChevronUpOutline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={vIdx === totalGroups - 1}
                  onClick={() => onMoveGroup(vIdx, 1)}
                  aria-label="Mover grupo abajo"
                  title="Bajar orden"
                  className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 disabled:opacity-25 disabled:cursor-default cursor-pointer"
                >
                  <IoChevronDownOutline className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <span className="text-xs font-bold text-slate-400 tabular-nums shrink-0">
            #{vIdx + 1}
          </span>

          <Input
            type="text"
            disabled={readOnly}
            value={variant.title}
            placeholder="Nombre del grupo (ej.: Talla, Color)"
            onChange={(e) =>
              onUpdateGroup(vIdx, (curr) => ({ ...curr, title: e.target.value }))
            }
            className="h-9 bg-white font-semibold text-sm flex-1 min-w-[140px] max-w-xs"
          />
        </div>

        {/* Right: Concise Inline Group Settings & Actions */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {/* Selection Mode */}
          <div className="flex items-center gap-2">
            <span className="text-slate-500 font-medium hidden sm:inline">Elección</span>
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
                onCheckedChange={(checked) =>
                  onUpdateGroup(vIdx, (curr) => ({
                    ...curr,
                    isCombinable: checked,
                    isRequired: checked ? true : curr.isRequired,
                  }))
                }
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
          <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onToggleCollapse(variant.id)}
              aria-label={isCollapsed ? 'Expandir grupo' : 'Contraer grupo'}
              className="size-8 text-slate-500 hover:text-slate-800"
            >
              {isCollapsed ? (
                <IoChevronDownOutline className="w-4 h-4" />
              ) : (
                <IoChevronUpOutline className="w-4 h-4" />
              )}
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

      {/* Body: Collapsed single-line summary OR Tabular Options List */}
      {isCollapsed ? (
        <button
          type="button"
          onClick={() => onToggleCollapse(variant.id)}
          className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <span className="text-xs text-slate-600 truncate">
            {variant.options.length > 0
              ? variant.options
                  .map((o) => o.name.trim() || 'Sin nombre')
                  .join(' · ')
              : 'Sin opciones'}
          </span>
          <span className="text-xs font-semibold text-[#1b4d3e] shrink-0 tabular-nums">
            {variant.options.length} {variant.options.length === 1 ? 'opción' : 'opciones'}
          </span>
        </button>
      ) : (
        <div>
          {/* Desktop Column Labels */}
          {variant.options.length > 0 && (
            <div className="hidden md:flex items-center gap-2.5 px-4 py-1.5 bg-slate-50/40 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {!readOnly && <div className="w-[62px] shrink-0">Orden</div>}
              <div className="w-9 shrink-0">Foto</div>
              <div className="flex-1 min-w-[140px]">Opción</div>
              {showPriceColumn && <div className="w-28 shrink-0">Precio</div>}
              {showStockColumn && (
                <div className="w-40 shrink-0 text-right pr-2">Stock</div>
              )}
              {!showStockColumn && isComb && (
                <div className="hidden lg:block w-28 shrink-0 text-right">Stock</div>
              )}
              <div className="w-[68px] shrink-0 text-right">Acciones</div>
            </div>
          )}

          {/* Sortable Options */}
          {variant.options.length === 0 ? (
            <div className="px-4 py-4 text-xs text-slate-400">
              No hay opciones en este grupo.
            </div>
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
                      isCombinableGroup={isComb}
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

          {/* Group Footer */}
          <div className="px-4 py-2 bg-slate-50/40 border-t border-slate-100 flex items-center justify-between gap-3">
            {!readOnly ? (
              <button
                type="button"
                onClick={() => onAddOption(vIdx)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1b4d3e] hover:text-[#143a2f] py-1 cursor-pointer"
              >
                <IoAddOutline className="w-4 h-4" />
                <span>Agregar opción</span>
              </button>
            ) : (
              <span />
            )}
            <span className="text-xs text-slate-400 tabular-nums">
              {variant.options.length} {variant.options.length === 1 ? 'opción' : 'opciones'}
            </span>
          </div>
        </div>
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
  readOnly = false,
  onSaveProduct,
  onBackToProduct,
  onBackToProducts,
}) => {
  const currencyCode = (currency || 'PEN').toUpperCase();
  const currencySymbol =
    currencyCode === 'USD' ? '$' : currencyCode === 'EUR' ? '€' : 'S/';

  const variantPhotoInputRef = useRef<HTMLInputElement>(null);
  const skuPhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadedImagesRef = useRef<Set<string>>(new Set());

  const [variants, setVariants] = useState<ProductVariant[]>(() =>
    normalizeProductVariants(product)
  );
  const [skus, setSkus] = useState<ProductSku[]>(() => normalizeProductSkus(product));
  const [variantsEnabled, setVariantsEnabled] = useState<boolean>(() =>
    Boolean(product?.variants && product.variants.length > 0)
  );
  const [priceByVariant, setPriceByVariant] = useState<boolean>(() =>
    normalizeProductVariants(product).some((v) =>
      (v.options || []).some((o) => Number(o.price || 0) > 0)
    )
  );
  const [collapsedVariants, setCollapsedVariants] = useState<Record<string, boolean>>({});
  const [activeVariantPhotoTarget, setActiveVariantPhotoTarget] = useState<{
    vIdx: number;
    oIdx: number;
  } | null>(null);
  const [uploadingOptionKey, setUploadingOptionKey] = useState<string | null>(null);
  const [variantPhotoPopoverKey, setVariantPhotoPopoverKey] = useState<string | null>(null);
  const [activeSkuPhotoTargetKey, setActiveSkuPhotoTargetKey] = useState<string | null>(null);
  const [uploadingSkuKey, setUploadingSkuKey] = useState<string | null>(null);
  const [skuPhotoPopoverKey, setSkuPhotoPopoverKey] = useState<string | null>(null);

  const [skuFilter, setSkuFilter] = useState<'all' | 'active' | 'hidden'>('all');
  const [skuSearch, setSkuSearch] = useState('');
  const [bulkPopoverOpen, setBulkPopoverOpen] = useState(false);
  const [bulkPriceInput, setBulkPriceInput] = useState('');
  const [bulkStockInput, setBulkStockInput] = useState('');

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { requestLeave } = useUnsavedChanges();

  // Sync state when switching product ID or once catalog finishes initial hydration
  const loadedProductKeyRef = useRef<string | null>(product?.id ?? null);
  useEffect(() => {
    if (!product) return;
    if (loadedProductKeyRef.current === product.id && isDirty) return;
    loadedProductKeyRef.current = product.id;
    const normVars = normalizeProductVariants(product);
    const normSkus = normalizeProductSkus(product);
    setVariants(normVars);
    setSkus(normSkus);
    setVariantsEnabled(normVars.length > 0);
    setPriceByVariant(
      normVars.some((v) => (v.options || []).some((o) => Number(o.price || 0) > 0))
    );
    setCollapsedVariants({});
    setVariantPhotoPopoverKey(null);
    setSkuPhotoPopoverKey(null);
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
    return generateHybridProductSkus(variants, skus);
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
                    price: priceByVariant ? Number(o.price) || 0 : 0,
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

    const finalSkus: ProductSku[] =
      variantsEnabled && getCombinableVariants(cleanedVariants).length > 0
        ? generateHybridProductSkus(cleanedVariants, skus, {
            idPrefix: `sku-${now}-${rand}`,
          })
        : [];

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
      await Promise.resolve(onSaveProduct(updatedProduct));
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
    setVariants((prev) => {
      const next = prev.filter((_, idx) => idx !== vIdx);
      if (next.length === 0) setVariantsEnabled(false);
      return next;
    });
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
    setCollapsedVariants((prev) => ({ ...prev, [newVariantId]: false }));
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

  const handleTriggerSkuPhotoUpload = (combinationKey: string) => {
    if (readOnly) return;
    setActiveSkuPhotoTargetKey(combinationKey);
    skuPhotoInputRef.current?.click();
  };

  const handleSkuPhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    if (readOnly) {
      input.value = '';
      return;
    }
    const files = Array.from(input.files || []);
    const targetKey = activeSkuPhotoTargetKey;
    input.value = '';
    if (files.length === 0 || !targetKey) return;

    const currentSku = effectiveSkus.find((s) => s.combinationKey === targetKey);
    const existingCount = resolveSkuImages(currentSku).length;
    const remainingSlots = Math.max(0, MAX_VARIANT_OPTION_IMAGES - existingCount);
    if (remainingSlots <= 0) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por combinación.`, 'error');
      setActiveSkuPhotoTargetKey(null);
      return;
    }

    setUploadingSkuKey(targetKey);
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
        updateSkuByCombinationKey(targetKey, (s) => {
          const prevImgs = resolveSkuImages(s);
          const nextImgs = resolveVariantOptionImages({
            images: [...prevImgs, ...uploadedUrls],
          });
          return {
            ...s,
            images: nextImgs,
            imageUrl: nextImgs[0] || undefined,
          };
        });
      }
    } catch (err: any) {
      notifyAction(err?.message || 'Error al subir la foto.', 'error');
    } finally {
      setUploadingSkuKey(null);
      setActiveSkuPhotoTargetKey(null);
    }
  };

  const handleAssignExistingProductImageToSku = (combinationKey: string, imgUrl: string) => {
    if (readOnly) return;
    let reachedLimit = false;
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      return synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        const currentImgs = resolveSkuImages(s);
        const exists = currentImgs.includes(imgUrl);
        if (!exists && currentImgs.length >= MAX_VARIANT_OPTION_IMAGES) {
          reachedLimit = true;
          return s;
        }
        const nextImgs = exists
          ? currentImgs.filter((u) => u !== imgUrl)
          : resolveVariantOptionImages({ images: [...currentImgs, imgUrl] });
        return {
          ...s,
          images: nextImgs,
          imageUrl: nextImgs[0] || undefined,
        };
      });
    });
    if (reachedLimit) {
      notifyAction(`Máximo ${MAX_VARIANT_OPTION_IMAGES} fotos por combinación.`, 'error');
      return;
    }
    setIsDirty(true);
  };

  const handleRemoveSkuPhoto = (combinationKey: string, imgIdx: number) => {
    if (readOnly) return;
    let removedUrl: string | undefined;
    let nextSkusSnapshot: ProductSku[] = [];
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      const mapped = synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        const currentImgs = resolveSkuImages(s);
        removedUrl = currentImgs[imgIdx];
        const nextImgs = currentImgs.filter((_, idx) => idx !== imgIdx);
        return {
          ...s,
          images: nextImgs,
          imageUrl: nextImgs[0] || undefined,
        };
      });
      nextSkusSnapshot = mapped;
      return mapped;
    });
    if (removedUrl) {
      cleanupPendingImageIfUnused(removedUrl, variants, nextSkusSnapshot);
    }
    setIsDirty(true);
  };

  const handleClearSkuPhotos = (combinationKey: string) => {
    if (readOnly) return;
    let removedUrls: string[] = [];
    let nextSkusSnapshot: ProductSku[] = [];
    setSkus((prev) => {
      const synced = generateHybridProductSkus(variants, prev);
      const mapped = synced.map((s) => {
        if (s.combinationKey !== combinationKey) return s;
        removedUrls = resolveSkuImages(s);
        return { ...s, images: [], imageUrl: undefined };
      });
      nextSkusSnapshot = mapped;
      return mapped;
    });
    for (const oldUrl of removedUrls) {
      cleanupPendingImageIfUnused(oldUrl, variants, nextSkusSnapshot);
    }
    setIsDirty(true);
    setSkuPhotoPopoverKey(null);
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
      <input
        type="file"
        ref={skuPhotoInputRef}
        accept="image/*,.avif"
        multiple
        onChange={handleSkuPhotoFileChange}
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
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5 pb-14">
        <div className="max-w-5xl mx-auto space-y-5">
          {saveError && (
            <Alert variant="destructive" className="p-3 bg-rose-50 border-rose-200 rounded-xl text-rose-800">
              <IoAlertCircleOutline className="w-5 h-5 text-rose-600" />
              <AlertDescription className="text-xs sm:text-sm text-rose-800">
                {saveError}
              </AlertDescription>
            </Alert>
          )}

          {/* Top Configuration Strip */}
          <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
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
                <label className="flex items-center gap-2.5 cursor-pointer select-none sm:pl-6 sm:border-l sm:border-slate-200">
                  <Switch
                    checked={priceByVariant}
                    disabled={readOnly}
                    aria-label="Precio propio por opción"
                    onCheckedChange={(checked) => {
                      if (readOnly) return;
                      setPriceByVariant(checked);
                      setIsDirty(true);
                    }}
                  />
                  <span className="text-sm font-medium text-slate-800">
                    Precio propio por opción
                  </span>
                </label>
              )}
            </div>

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

          {/* Variants Disabled / Empty State */}
          {(!variantsEnabled || variants.length === 0) && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] text-[#1b4d3e] flex items-center justify-center mx-auto">
                <IoLayersOutline className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  Sin grupos de variantes
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Crea un grupo para tallas, colores, versiones o combinaciones de SKU.
                </p>
              </div>
              {!readOnly && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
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
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-slate-900">Grupos de variantes</h2>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddGroup()}
                    className="rounded-lg border-[#1b4d3e]/40 text-[#1b4d3e] hover:bg-[#ecfdf5] whitespace-nowrap shrink-0"
                  >
                    <IoAddOutline className="w-4 h-4" />
                    <span>Agregar grupo</span>
                  </Button>
                )}
              </div>

              <DndContext
                sensors={groupSensors}
                collisionDetection={closestCenter}
                onDragEnd={handleGroupDragEnd}
              >
                <SortableContext items={groupIds} strategy={verticalListSortingStrategy}>
                  <div className="space-y-3">
                    {variants.map((v, vIdx) => (
                      <SortableVariantGroup
                        key={v.id}
                        variant={v}
                        vIdx={vIdx}
                        totalGroups={variants.length}
                        isCollapsed={Boolean(collapsedVariants[v.id])}
                        readOnly={readOnly}
                        priceByVariant={priceByVariant}
                        currencySymbol={currencySymbol}
                        basePricePlaceholder={basePriceStr}
                        productGalleryImages={productGalleryImages}
                        uploadingOptionKey={uploadingOptionKey}
                        variantPhotoPopoverKey={variantPhotoPopoverKey}
                        setVariantPhotoPopoverKey={setVariantPhotoPopoverKey}
                        onToggleCollapse={(id) =>
                          setCollapsedVariants((prev) => ({ ...prev, [id]: !prev[id] }))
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
            </div>
          )}

          {/* Combinaciones / SKUs Data Table */}
          {variantsEnabled && effectiveSkus.length > 0 && (
            <section className="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-bold text-slate-900">Combinaciones</h2>
                  <span className="text-xs font-medium text-slate-500 tabular-nums">
                    {activeSkusCount} de {effectiveSkus.length} activas
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {effectiveSkus.length > 5 && (
                    <div className="relative w-44 sm:w-52">
                      <IoSearchOutline className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        type="text"
                        value={skuSearch}
                        onChange={(e) => setSkuSearch(e.target.value)}
                        placeholder="Filtrar combinación..."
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
                </div>
              </div>

              {estimatedSkuComboCount > MAX_HYBRID_SKU_COMBINATIONS && (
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

              {/* Mobile & Desktop Shared SKU Photo Picker Helper + Desktop Data Grid */}
              {(() => {
                const renderSkuPhotoPicker = (skuItem: ProductSku) => {
                  const skuPopKey = `sku-${skuItem.combinationKey}`;
                  const isUploadingSku = uploadingSkuKey === skuItem.combinationKey;
                  const skuImgs = resolveSkuImages(skuItem);
                  const coverSkuImg = skuImgs[0];

                  if (readOnly) {
                    return coverSkuImg ? (
                      <img
                        src={coverSkuImg}
                        alt={skuItem.label}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg border border-slate-200 object-cover shrink-0"
                      />
                    ) : null;
                  }

                  return (
                    <Popover
                      open={skuPhotoPopoverKey === skuPopKey}
                      onOpenChange={(open) => setSkuPhotoPopoverKey(open ? skuPopKey : null)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          title={skuImgs.length > 0 ? `Fotos (${skuImgs.length})` : 'Agregar foto'}
                          className="relative w-9 h-9 rounded-lg border border-dashed border-slate-300 hover:border-[#1b4d3e] bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          {isUploadingSku ? (
                            <Spinner className="size-3.5 text-[#1b4d3e]" />
                          ) : coverSkuImg ? (
                            <>
                              <img
                                src={coverSkuImg}
                                alt={skuItem.label}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              {skuImgs.length > 1 && (
                                <span className="absolute bottom-0.5 right-0.5 px-1 min-w-[15px] h-3.5 rounded bg-slate-900/80 text-white text-[9px] font-semibold flex items-center justify-center leading-none tabular-nums">
                                  {skuImgs.length}
                                </span>
                              )}
                            </>
                          ) : (
                            <CameraPlusIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-64 p-3 rounded-xl space-y-2.5 z-[160]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            Fotos · {skuItem.label}
                          </span>
                          {skuImgs.length > 0 && (
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums shrink-0">
                              {skuImgs.length}/{MAX_VARIANT_OPTION_IMAGES}
                            </span>
                          )}
                        </div>
                        {skuImgs.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {skuImgs.map((sImg, sImgIdx) => (
                              <div
                                key={`${sImg}-${sImgIdx}`}
                                className="relative w-11 h-11 rounded-lg overflow-hidden border border-slate-200 shrink-0"
                              >
                                <img
                                  src={sImg}
                                  alt={`${skuItem.label} ${sImgIdx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveSkuPhoto(skuItem.combinationKey, sImgIdx)
                                  }
                                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/75 text-white flex items-center justify-center cursor-pointer"
                                  aria-label="Quitar foto"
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
                          disabled={
                            isUploadingSku || skuImgs.length >= MAX_VARIANT_OPTION_IMAGES
                          }
                          onClick={() => handleTriggerSkuPhotoUpload(skuItem.combinationKey)}
                          className="w-full justify-start rounded-lg h-8 text-xs"
                        >
                          <CameraPlusIcon className="w-4 h-4 text-[#1b4d3e]" />
                          <span>{skuImgs.length > 0 ? 'Agregar fotos' : 'Subir foto'}</span>
                        </Button>
                        {productGalleryImages.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-slate-100">
                            <span className="text-[11px] text-slate-500 block">
                              Fotos del producto:
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {productGalleryImages.map((gImg, gIdx) => {
                                const isSelected = skuImgs.includes(gImg);
                                return (
                                  <button
                                    key={`${gImg}-${gIdx}`}
                                    type="button"
                                    onClick={() =>
                                      handleAssignExistingProductImageToSku(
                                        skuItem.combinationKey,
                                        gImg
                                      )
                                    }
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
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {skuImgs.length > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => handleClearSkuPhotos(skuItem.combinationKey)}
                            className="w-full justify-start rounded-lg h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <IoTrashOutline className="w-3.5 h-3.5" />
                            <span>Quitar fotos</span>
                          </Button>
                        )}
                      </PopoverContent>
                    </Popover>
                  );
                };

                return (
                  <>
                    {/* Desktop Data Grid */}
                    <div className="hidden md:block overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-slate-50/50 hover:bg-slate-50/50">
                            <TableHead className="w-14">Foto</TableHead>
                            <TableHead>Combinación</TableHead>
                            <TableHead className="w-36">Precio</TableHead>
                            <TableHead className="w-40">Stock</TableHead>
                            <TableHead className="w-36">SKU</TableHead>
                            <TableHead className="w-40">Cód. barras</TableHead>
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
                                <TableCell className="py-2">{renderSkuPhotoPicker(skuItem)}</TableCell>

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

                                <TableCell className="py-2">
                                  <Input
                                    type="text"
                                    disabled={readOnly || !isActive}
                                    value={skuItem.sku || ''}
                                    placeholder="Opcional"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                        ...s,
                                        sku: val || undefined,
                                      }));
                                    }}
                                    className="h-8 bg-white text-xs"
                                  />
                                </TableCell>

                                <TableCell className="py-2">
                                  <Input
                                    type="text"
                                    disabled={readOnly || !isActive}
                                    value={skuItem.barcode || ''}
                                    placeholder="Opcional"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                        ...s,
                                        barcode: val || undefined,
                                      }));
                                    }}
                                    className="h-8 bg-white text-xs tabular-nums"
                                  />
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
                            className={`p-3 space-y-2.5 ${!isActive ? 'bg-slate-50/60 opacity-65' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {renderSkuPhotoPicker(skuItem)}
                                <span
                                  className={`text-sm font-semibold truncate ${
                                    !isActive ? 'line-through text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {skuItem.label}
                                </span>
                              </div>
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

                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    type="text"
                                    disabled={readOnly}
                                    value={skuItem.sku || ''}
                                    placeholder="SKU (opcional)"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                        ...s,
                                        sku: val || undefined,
                                      }));
                                    }}
                                    className="h-9 bg-white text-xs"
                                  />
                                  <Input
                                    type="text"
                                    disabled={readOnly}
                                    value={skuItem.barcode || ''}
                                    placeholder="Cód. barras"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateSkuByCombinationKey(skuItem.combinationKey, (s) => ({
                                        ...s,
                                        barcode: val || undefined,
                                      }));
                                    }}
                                    className="h-9 bg-white text-xs tabular-nums"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
