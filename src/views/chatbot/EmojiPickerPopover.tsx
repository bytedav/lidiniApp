import React, { useMemo, useState } from 'react';
import { IoSearchOutline } from '../../components/Icons';
import { Input } from '@/src/components/ui/input';
import { Button } from '@/src/components/ui/button';

interface EmojiPickerPopoverProps {
  onSelectEmoji: (emoji: string) => void;
  onClose?: () => void;
  align?: 'left' | 'right';
}

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  items: Array<{ char: string; keywords: string }>;
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'recents',
    label: 'Frecuentes',
    icon: '🕒',
    items: [
      { char: '👍', keywords: 'ok bien gracias like pulgar' },
      { char: '😀', keywords: 'feliz sonrisa alegre' },
      { char: '😊', keywords: 'sonrisa amable gracias' },
      { char: '😍', keywords: 'enamorado genial encanta' },
      { char: '🙏', keywords: 'gracias por favor' },
      { char: '🔥', keywords: 'genial oferta fuego' },
      { char: '✅', keywords: 'listo confirmado check' },
      { char: '🎉', keywords: 'celebracion fiesta pedido' },
      { char: '📦', keywords: 'envio paquete entrega' },
    ],
  },
  {
    id: 'smileys',
    label: 'Caritas y gestos',
    icon: '😀',
    items: [
      { char: '😀', keywords: 'sonrisa feliz' },
      { char: '😃', keywords: 'alegre feliz' },
      { char: '😄', keywords: 'risa feliz' },
      { char: '😁', keywords: 'dientes risa' },
      { char: '😆', keywords: 'jajaja risa' },
      { char: '😅', keywords: 'alivio sonrisa' },
      { char: '🤣', keywords: 'risa carcajada' },
      { char: '😂', keywords: 'lagrimas risa' },
      { char: '🙂', keywords: 'amable' },
      { char: '😉', keywords: 'guino' },
      { char: '😊', keywords: 'sonrisa amable' },
      { char: '😇', keywords: 'angel' },
      { char: '🥰', keywords: 'carino amor' },
      { char: '😍', keywords: 'ojos corazon' },
      { char: '🤩', keywords: 'estrella genial' },
      { char: '😘', keywords: 'beso' },
      { char: '😋', keywords: 'rico comida' },
      { char: '😎', keywords: 'lentes cool' },
      { char: '🤗', keywords: 'abrazo' },
      { char: '🤔', keywords: 'pensando duda' },
      { char: '😌', keywords: 'tranquilo' },
      { char: '🙌', keywords: 'manos arriba genial' },
      { char: '👏', keywords: 'aplauso' },
      { char: '🤝', keywords: 'trato acuerdo' },
      { char: '👌', keywords: 'perfecto ok' },
      { char: '✌️', keywords: 'paz' },
      { char: '👋', keywords: 'hola saludo' },
    ],
  },
  {
    id: 'commerce',
    label: 'Tienda y envíos',
    icon: '🛍️',
    items: [
      { char: '🛍️', keywords: 'compra bolsa tienda' },
      { char: '🛒', keywords: 'carrito pedido' },
      { char: '📦', keywords: 'paquete envio' },
      { char: '🚚', keywords: 'delivery camion envio' },
      { char: '🛵', keywords: 'moto repartidor motorizado' },
      { char: '💳', keywords: 'tarjeta pago' },
      { char: '💵', keywords: 'efectivo dinero pago' },
      { char: '🧾', keywords: 'boleta factura recibo' },
      { char: '🏷️', keywords: 'precio oferta descuento' },
      { char: '🎁', keywords: 'regalo promo' },
      { char: '📱', keywords: 'celular whatsapp' },
      { char: '💬', keywords: 'chat mensaje' },
      { char: '📍', keywords: 'ubicacion direccion mapa' },
      { char: '🏪', keywords: 'tienda local' },
      { char: '🕒', keywords: 'horario tiempo' },
      { char: '📆', keywords: 'fecha calendario' },
      { char: '✨', keywords: 'nuevo destacado' },
      { char: '💯', keywords: 'cien excelente' },
    ],
  },
  {
    id: 'food',
    label: 'Comida y bebida',
    icon: '🍔',
    items: [
      { char: '🍔', keywords: 'hamburguesa comida' },
      { char: '🍕', keywords: 'pizza comida' },
      { char: '🌮', keywords: 'taco comida' },
      { char: '🍟', keywords: 'papas fritas' },
      { char: '🍗', keywords: 'pollo' },
      { char: '🥗', keywords: 'ensalada' },
      { char: '🍰', keywords: 'torta pastel postre' },
      { char: '☕', keywords: 'cafe bebida' },
      { char: '🥤', keywords: 'refresco bebida' },
    ],
  },
  {
    id: 'symbols',
    label: 'Símbolos',
    icon: '✅',
    items: [
      { char: '✅', keywords: 'check confirmado si' },
      { char: '✔️', keywords: 'check listo' },
      { char: '❌', keywords: 'no cancelado' },
      { char: '⭐', keywords: 'estrella favorito' },
      { char: '💚', keywords: 'corazon verde' },
      { char: '❤️', keywords: 'corazon rojo' },
      { char: '🔥', keywords: 'oferta caliente' },
      { char: '⚡', keywords: 'rapido flash' },
      { char: '🔔', keywords: 'aviso campana' },
      { char: '📌', keywords: 'nota fijado' },
      { char: '➡️', keywords: 'siguiente flecha' },
      { char: 'ℹ️', keywords: 'informacion' },
    ],
  },
];

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  onSelectEmoji,
  align = 'left',
}) => {
  const [activeCatId, setActiveCatId] = useState<string>('recents');
  const [search, setSearch] = useState('');

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return EMOJI_CATEGORIES.filter((c) => c.id === activeCatId);
    }
    const allMatched = EMOJI_CATEGORIES.flatMap((c) => c.items).filter(
      (item, index, arr) =>
        item.keywords.includes(q) &&
        arr.findIndex((x) => x.char === item.char) === index
    );
    return [
      {
        id: 'search',
        label: 'Resultados',
        icon: '🔍',
        items: allMatched,
      },
    ];
  }, [activeCatId, search]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`w-[18.4375rem] sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#18191c] text-white border border-slate-700/80 shadow-2xl overflow-hidden ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
    >
      {/* Category tabs */}
      <div className="flex items-center justify-between px-2 pt-2 border-b border-white/10">
        {EMOJI_CATEGORIES.map((cat) => {
          const isActive = !search && activeCatId === cat.id;
          return (
            <Button
              key={cat.id}
              type="button"
              variant="ghost"
              size="sm"
              title={cat.label}
              onClick={() => {
                setSearch('');
                setActiveCatId(cat.id);
              }}
              className={`flex-1 h-11 md:h-8 rounded-none pb-2 text-base border-b-2 hover:bg-transparent ${
                isActive
                  ? 'border-[#10b981] text-white hover:text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <span>{cat.icon}</span>
            </Button>
          );
        })}
      </div>

      {/* Search */}
      <div className="p-2.5 pb-1.5">
        <div className="relative flex items-center">
          <IoSearchOutline className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none z-10" />
          <Input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar emoji..."
            className="w-full h-11 md:h-9 pl-9 pr-3 rounded-lg bg-white text-slate-900 text-base md:text-xs placeholder-slate-400 border-transparent focus-visible:border-[#10b981]"
          />
        </div>
      </div>

      {/* Grid */}
      <div className="px-3 py-2 max-h-[14.0625rem] overflow-y-auto space-y-2.5">
        {filteredCategories.map((cat) => (
          <div key={cat.id}>
            <p className="text-xs font-semibold text-slate-300 mb-1.5">{cat.label}</p>
            {cat.items.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Sin emojis coincidentes</p>
            ) : (
              <div className="grid grid-cols-7 gap-1">
                {cat.items.map((item, idx) => (
                  <Button
                    key={`${cat.id}-${item.char}-${idx}`}
                    type="button"
                    variant="ghost"
                    onClick={() => onSelectEmoji(item.char)}
                    className="h-11 md:h-9 p-0 rounded-lg hover:bg-white/10 text-xl"
                  >
                    {item.char}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-white/10 flex items-center gap-2 text-xs text-slate-400">
        <span>☝️</span>
        <span>Elige un emoji...</span>
      </div>
    </div>
  );
};
