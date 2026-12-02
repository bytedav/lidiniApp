import React from 'react';
import { X } from 'lucide-react';
import type { PublicStoreOverview } from '../../services/storefrontCustomerService';

interface StorefrontTermsModalProps {
  open: boolean;
  onClose: () => void;
  store: PublicStoreOverview;
}

export const StorefrontTermsModal: React.FC<StorefrontTermsModalProps> = ({
  open,
  onClose,
  store,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sf-terms-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <h2 id="sf-terms-title" className="text-lg font-bold text-slate-900">
            Términos y políticas · {store.businessName}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm text-slate-600 leading-relaxed">
          <section>
            <h3 className="font-semibold text-slate-900 mb-1">1. Pedidos y disponibilidad</h3>
            <p>
              Todos los precios mostrados en {store.businessName} están expresados en{' '}
              {store.currency || 'PEN'}. Los pedidos quedan sujetos a validación de stock y confirmación del método de pago seleccionado.
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 mb-1">2. Envíos y retiro en tienda</h3>
            <p>
              Las tarifas y tiempos de entrega dependen de la zona de destino o sucursal seleccionada al finalizar la compra.
              {store.address ? ` Dirección principal del comercio: ${store.address}.` : ''}
            </p>
          </section>

          <section>
            <h3 className="font-semibold text-slate-900 mb-1">3. Privacidad y datos personales</h3>
            <p>
              Tus datos de contacto y direcciones se utilizan exclusivamente para procesar tus pedidos, coordinar la entrega y mostrarte tu historial en esta cuenta.
            </p>
          </section>

          {store.whatsappNumber && (
            <section>
              <h3 className="font-semibold text-slate-900 mb-1">4. Atención al cliente</h3>
              <p>
                Para consultas sobre cambios, garantías o seguimiento, escríbenos por WhatsApp al{' '}
                <a
                  href={`https://wa.me/${store.whatsappNumber.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#005bd3] font-medium underline"
                >
                  {store.whatsappNumber}
                </a>
                .
              </p>
            </section>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#005bd3] hover:bg-[#004ab0] text-white text-sm font-semibold transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
