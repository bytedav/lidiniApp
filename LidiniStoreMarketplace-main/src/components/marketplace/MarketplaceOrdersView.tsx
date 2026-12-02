import React, { useMemo, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  MoreHorizontal,
  Package,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { formatMarketplaceMoney } from '../../services/marketplaceData';
import type { MarketplaceOrder } from '../../types/marketplace';
import { MarketplaceImage, MarketplaceProductCard } from './MarketplaceCards';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const CARRIER_OPTIONS = [
  'Olva Courier',
  'Shalom',
  'Urbano Express',
  'DHL Express',
  'FedEx',
  'Lidini Express',
];

const EmptyParcelIllustration: React.FC = () => (
  <svg
    viewBox="0 0 220 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-52 h-28 mx-auto"
    aria-hidden="true"
  >
    {/* Left floating box */}
    <rect x="18" y="48" width="54" height="46" rx="10" fill="#F3F4F6" stroke="#E5E7EB" strokeWidth="1.5" />
    <path d="M18 60H72" stroke="#E5E7EB" strokeWidth="1.5" />
    <rect x="37" y="48" width="16" height="12" rx="2" fill="#D1FAE5" />
    {/* Center primary box */}
    <rect x="70" y="24" width="80" height="72" rx="14" fill="#ECFDF5" stroke="#A7F3D0" strokeWidth="2" />
    <path d="M70 42H150" stroke="#A7F3D0" strokeWidth="2" />
    <rect x="98" y="24" width="24" height="18" rx="3" fill="#1e5144" fillOpacity="0.18" />
    <rect x="82" y="64" width="26" height="10" rx="3" fill="#FFFFFF" />
    {/* Right floating box */}
    <rect x="150" y="54" width="50" height="40" rx="10" fill="#F3F4F6" stroke="#E5E7EB" strokeWidth="1.5" />
    <path d="M150 64H200" stroke="#E5E7EB" strokeWidth="1.5" />
    {/* Green check badge */}
    <circle cx="146" cy="26" r="14" fill="#1e5144" />
    <path
      d="M141 26L144.5 29.5L152 22"
      stroke="white"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const TrackingRouteMapPanel: React.FC<{
  order?: MarketplaceOrder | null;
  className?: string;
}> = ({ order, className = '' }) => (
  <div
    className={`relative h-full min-h-[420px] rounded-[28px] overflow-hidden bg-[#9BD7F7] border border-black/5 p-6 flex flex-col justify-between ${className}`}
  >
    <svg
      viewBox="0 0 600 420"
      className="absolute inset-0 w-full h-full object-cover"
      aria-hidden="true"
    >
      <rect width="600" height="420" fill="#9FD8F7" />
      <path
        d="M210 0C225 45 255 60 285 90C340 140 430 155 495 190C545 220 570 280 560 360C550 400 520 420 490 420H290C275 370 250 325 245 270C240 215 205 180 185 135C168 95 170 40 190 0H210Z"
        fill="#F6F5F1"
      />
      <path
        d="M140 280C220 230 320 210 430 135"
        stroke="#1e5144"
        strokeWidth="4"
        strokeDasharray="8 6"
        fill="none"
      />
      <circle cx="245" cy="240" r="9" fill="#171717" />
      <circle cx="430" cy="135" r="14" fill="#1e5144" fillOpacity="0.22" />
      <circle cx="430" cy="135" r="7" fill="#1e5144" />
    </svg>

    <div className="relative z-10 flex items-center justify-between gap-2">
      <span className="px-3.5 py-1.5 rounded-full bg-white/95 backdrop-blur text-[12px] font-bold text-neutral-950 shadow-xs inline-flex items-center gap-1.5">
        <MapPin className="w-3.5 h-3.5 text-[#1e5144]" />
        <span>{order?.destinationLabel || 'Lima, Perú'}</span>
      </span>
      {order && (
        <span className="px-3.5 py-1.5 rounded-full bg-neutral-950 text-white text-[11px] font-bold shadow-xs">
          {order.status}
        </span>
      )}
    </div>

    {order ? (
      <div className="relative z-10 rounded-2xl bg-white/95 backdrop-blur-md p-4 shadow-lg border border-black/5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-extrabold text-neutral-950">
            {order.packageName}
          </p>
          <span className="text-[12px] font-bold text-[#1e5144] tabular-nums">
            #{order.trackingNumber}
          </span>
        </div>
        <p className="text-[12px] text-neutral-600">{order.statusDetail}</p>
        <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1 border-t border-neutral-100">
          <span>Empresa: {order.carrier}</span>
          <span>{order.estimatedDelivery || 'En seguimiento'}</span>
        </div>
      </div>
    ) : null}
  </div>
);

export const MarketplaceOrdersView: React.FC = () => {
  const {
    route,
    navigate,
    catalog,
    orders,
    addManualOrder,
    toggleArchiveOrder,
  } = useMarketplace();

  const isArchivedView = route.section === 'orders_archived';
  const [menuOpen, setMenuOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [packageName, setPackageName] = useState('');
  const [carrier, setCarrier] = useState(CARRIER_OPTIONS[0]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const visibleOrders = useMemo(
    () => orders.filter((o) => Boolean(o.archived) === isArchivedView),
    [orders, isArchivedView]
  );

  const selectedOrder = useMemo(
    () =>
      visibleOrders.find((o) => o.id === selectedOrderId) || visibleOrders[0] || null,
    [visibleOrders, selectedOrderId]
  );

  const continueShoppingProducts = useMemo(
    () => catalog.products.filter((p) => p.inStock).slice(0, 6),
    [catalog.products]
  );

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingNumber.trim()) return;
    addManualOrder({
      trackingNumber,
      packageName: packageName || 'Mi paquete',
      carrier,
    });
    setTrackingNumber('');
    setPackageName('');
    setManualModalOpen(false);
  };

  if (isArchivedView) {
    return (
      <div className="max-w-[1260px] mx-auto px-4 sm:px-6 lg:pt-6 space-y-6">
        {/* Mobile Full-Bleed Map + White Bottom Sheet */}
        <div className="lg:hidden">
          <div className="relative -mx-4">
            <TrackingRouteMapPanel
              order={selectedOrder}
              className="min-h-[250px] rounded-none border-0 pt-5 pb-10"
            />
            <button
              type="button"
              aria-label="Volver a pedidos"
              onClick={() => navigate('/orders')}
              className="absolute top-4 left-4 z-20 w-10 h-10 rounded-full bg-white/95 shadow-md flex items-center justify-center text-neutral-900"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </div>

          <div className="-mt-6 -mx-4 relative z-10 rounded-t-[28px] bg-white px-5 pt-6 pb-8 space-y-6 shadow-[0_-8px_30px_rgba(0,0,0,0.06)]">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-[20px] font-extrabold text-neutral-950">
                Archivo de pedidos
              </h1>
              <button
                type="button"
                onClick={() => setManualModalOpen(true)}
                className="px-3.5 py-2 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[12.5px] font-bold text-neutral-900 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar pedido</span>
              </button>
            </div>

            {visibleOrders.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-[14px] font-bold text-neutral-950">
                  No hay pedidos archivados.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleOrders.map((ord) => (
                  <div
                    key={ord.id}
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`rounded-3xl border p-4 cursor-pointer transition-all space-y-2 ${
                      selectedOrder?.id === ord.id
                        ? 'border-[#1e5144] bg-emerald-50/40'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-neutral-950">
                        {ord.packageName}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-[11px] font-bold">
                        {ord.status}
                      </span>
                    </div>
                    <p className="text-[12px] text-neutral-500">
                      {ord.storeName} · #{ord.trackingNumber}
                    </p>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleArchiveOrder(ord.id, false);
                        }}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1e5144] hover:underline"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {continueShoppingProducts.length > 0 && (
              <section className="space-y-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/marketplace')}
                  className="inline-flex items-center gap-1 text-[17px] font-bold text-neutral-950"
                >
                  <span>Sigue comprando</span>
                  <ChevronRight className="w-4 h-4 text-neutral-500" />
                </button>
                <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1">
                  {continueShoppingProducts.map((prod) => (
                    <div key={prod.id} className="w-[155px] shrink-0">
                      <MarketplaceProductCard product={prod} compact />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Desktop 2-Column Split */}
        <div className="hidden lg:block space-y-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="inline-flex items-center gap-2 text-[18px] font-extrabold text-neutral-950 hover:opacity-75"
            >
              <ChevronLeft className="w-5 h-5" />
              <span>Archivo de pedidos</span>
            </button>

            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="px-4 py-2 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[13px] font-bold text-neutral-900 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar pedido</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 space-y-3">
              {visibleOrders.length === 0 ? (
                <div className="py-24 text-center">
                  <p className="text-[14px] font-bold text-neutral-950">
                    No hay pedidos archivados.
                  </p>
                </div>
              ) : (
                visibleOrders.map((ord) => (
                  <div
                    key={ord.id}
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`rounded-3xl border p-4 cursor-pointer transition-all space-y-2 ${
                      selectedOrder?.id === ord.id
                        ? 'border-[#1e5144] bg-emerald-50/40'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-neutral-950">
                        {ord.packageName}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-[11px] font-bold">
                        {ord.status}
                      </span>
                    </div>
                    <p className="text-[12px] text-neutral-500">
                      {ord.storeName} · #{ord.trackingNumber}
                    </p>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleArchiveOrder(ord.id, false);
                        }}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1e5144] hover:underline"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restaurar</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="lg:col-span-7">
              <TrackingRouteMapPanel order={selectedOrder} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-6 space-y-8">
      {/* Header + More Menu */}
      <div className="relative flex items-center justify-between min-h-[44px]">
        <div className="w-9" />
        <h1 className="text-[20px] font-extrabold text-neutral-950">Pedidos</h1>
        <div className="relative">
          <button
            type="button"
            aria-label="Opciones de pedidos"
            onClick={() => setMenuOpen((v) => !v)}
            className="w-9 h-9 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-neutral-800"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 z-30 w-60 rounded-2xl bg-white shadow-[0_14px_40px_rgba(0,0,0,0.16)] border border-black/5 p-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigate('/orders/archived');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100"
              >
                <Archive className="w-4 h-4 text-neutral-600" />
                <span>Ver archivo de pedidos</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setManualModalOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-neutral-900 hover:bg-neutral-100"
              >
                <Plus className="w-4 h-4 text-neutral-600" />
                <span>Agregar pedido manualmente</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="space-y-10">
          <div className="rounded-[32px] bg-white py-10 sm:py-14 px-4 sm:px-6 text-center max-w-[480px] mx-auto space-y-6">
            <EmptyParcelIllustration />
            <div className="space-y-2">
              <h2 className="text-[24px] font-extrabold text-neutral-950 leading-tight">
                No hay pedidos
                <br />
                disponibles
              </h2>
              <p className="text-[14px] text-neutral-500 leading-relaxed">
                Paga con Lidini Pay, conecta tu correo electrónico o agrega manualmente un número de seguimiento.
              </p>
            </div>

            <div className="space-y-2.5 max-w-[360px] mx-auto">
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="w-full py-3.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold shadow-[0_10px_28px_rgba(30,81,68,0.32)] transition-all"
              >
                Empezar a comprar
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('/account/connections')}
                  className="w-full py-3 px-3 sm:px-4 rounded-full bg-neutral-100 hover:bg-neutral-200 text-neutral-950 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Conectar correo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManualModalOpen(true)}
                  className="w-full py-3 px-3 sm:px-4 rounded-full bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-950 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Package className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Agregar pedido</span>
                </button>
              </div>
            </div>
          </div>

          {continueShoppingProducts.length > 0 && (
            <section className="space-y-3.5">
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="inline-flex items-center gap-1 text-[18px] font-bold text-neutral-950 hover:opacity-80"
              >
                <span>Sigue comprando</span>
                <ChevronRight className="w-4 h-4 text-neutral-500" />
              </button>
              <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 sm:grid sm:grid-cols-3 lg:grid-cols-4 sm:overflow-visible">
                {continueShoppingProducts.map((prod) => (
                  <div key={prod.id} className="w-[160px] shrink-0 sm:w-auto">
                    <MarketplaceProductCard product={prod} compact />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            {visibleOrders.map((ord) => (
              <div
                key={ord.id}
                onClick={() => setSelectedOrderId(ord.id)}
                className={`rounded-[26px] border p-5 cursor-pointer transition-all space-y-3.5 ${
                  selectedOrder?.id === ord.id
                    ? 'border-[#1e5144] bg-emerald-50/35 shadow-sm'
                    : 'border-neutral-200/80 bg-white hover:border-neutral-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#F4F4F6] overflow-hidden flex items-center justify-center shrink-0">
                      {ord.items?.[0]?.imageUrl ? (
                        <MarketplaceImage
                          src={ord.items[0].imageUrl}
                          alt={ord.packageName}
                        />
                      ) : (
                        <Truck className="w-5 h-5 text-[#1e5144]" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-[15px] font-bold text-neutral-950">
                        {ord.packageName}
                      </h3>
                      <p className="text-[12px] text-neutral-500">
                        {ord.storeName} · #{ord.trackingNumber}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#1e5144]/10 text-[#1e5144] text-[11px] font-bold shrink-0">
                    {ord.status}
                  </span>
                </div>

                <p className="text-[13px] text-neutral-700">{ord.statusDetail}</p>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                  <span className="text-[12px] font-semibold text-neutral-500 tabular-nums">
                    {ord.totalAmount
                      ? formatMarketplaceMoney(
                          ord.totalAmount,
                          'PEN',
                          ord.currencySymbol || 'PEN'
                        )
                      : ord.carrier}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleArchiveOrder(ord.id, true);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-neutral-100 hover:bg-neutral-200 text-[12px] font-bold text-neutral-800"
                    >
                      Archivar
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedOrderId(ord.id);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-neutral-950 text-white text-[12px] font-bold"
                    >
                      Rastrear
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-6 lg:sticky lg:top-8">
            <TrackingRouteMapPanel order={selectedOrder} />
          </div>
        </div>
      )}

      {/* Agregar pedido manualmente Modal */}
      <Dialog open={manualModalOpen} onOpenChange={setManualModalOpen}>
        <DialogContent className="w-full max-w-[calc(100%-1rem)] sm:max-w-[420px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[28px] p-6 border-0 bg-white text-neutral-950 [&>button]:hidden shadow-[0_24px_60px_rgba(0,0,0,0.2)]">
          <div className="flex items-center justify-between mb-4">
            <DialogTitle className="text-[18px] font-bold">
              Agregar pedido manualmente
            </DialogTitle>
            <button
              type="button"
              onClick={() => setManualModalOpen(false)}
              className="w-8 h-8 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleAddManual} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[12px] font-bold text-neutral-600">
                Número de seguimiento
              </label>
              <input
                type="text"
                required
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Ej. PE-84920194"
                className="w-full px-4 py-3 rounded-full border border-neutral-200 text-[14px] outline-none focus:border-[#1e5144]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-bold text-neutral-600">
                Nombre del paquete
              </label>
              <input
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="Ej. Regalo aniversario"
                className="w-full px-4 py-3 rounded-full border border-neutral-200 text-[14px] outline-none focus:border-[#1e5144]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-bold text-neutral-600">
                Empresa de transporte
              </label>
              <select
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="w-full px-4 py-3 rounded-full border border-neutral-200 bg-white text-[14px] outline-none focus:border-[#1e5144]"
              >
                {CARRIER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-full bg-[#1e5144] hover:bg-[#163f35] text-white text-[14px] font-bold shadow-md"
            >
              Agregar pedido
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
