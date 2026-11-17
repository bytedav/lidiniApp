import React, { useEffect, useState } from 'react';
import { StoreShippingIntegration } from '../../types';
import {
  disconnectShalomIntegration,
  saveShalomIntegration,
} from '../../services/storeService';
import { SHALOM_AGENCIES } from './orderHelpers';
import {
  IoCheckmarkCircle,
  IoCloseOutline,
  IoCubeOutline,
  IoTrashOutline,
} from '../../components/Icons';
import { notifyAction } from '../../components/ActionToast';

interface ShalomConnectModalProps {
  open: boolean;
  storeSlug: string;
  integration: StoreShippingIntegration | null;
  onClose: () => void;
  onUpdated: (integration: StoreShippingIntegration | null) => void;
}

export const ShalomConnectModal: React.FC<ShalomConnectModalProps> = ({
  open,
  storeSlug,
  integration,
  onClose,
  onUpdated,
}) => {
  const [documentNumber, setDocumentNumber] = useState('');
  const [accountUser, setAccountUser] = useState('');
  const [accountCode, setAccountCode] = useState('');
  const [originAgency, setOriginAgency] = useState<string>(SHALOM_AGENCIES[0]);
  const [isSaving, setIsSaving] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDocumentNumber(integration?.documentNumber || '');
      setAccountUser(integration?.accountUser || '');
      setAccountCode(integration?.accountCode || '');
      setOriginAgency(integration?.originAgency || SHALOM_AGENCIES[0]);
      setError(null);
    }
  }, [open, integration]);

  if (!open) return null;

  const isConnected = Boolean(integration?.isConnected);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentNumber.trim() && !accountUser.trim()) {
      setError('Ingresa tu número de documento (DNI/RUC) o usuario de Shalom Pro.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const res = await saveShalomIntegration({
        storeSlug,
        documentNumber: documentNumber.trim() || undefined,
        accountUser: accountUser.trim() || undefined,
        accountCode: accountCode.trim() || undefined,
        originAgency: originAgency.trim() || SHALOM_AGENCIES[0],
      });
      if (!res.success || !res.integration) {
        setError(res.error || 'No se pudo conectar Shalom Pro');
        return;
      }
      onUpdated(res.integration);
      notifyAction(isConnected ? 'Configuración de Shalom Pro actualizada' : 'Shalom Pro conectado');
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    setError(null);
    try {
      const res = await disconnectShalomIntegration(storeSlug);
      if (!res.success) {
        setError(res.error || 'No se pudo desconectar Shalom Pro');
        return;
      }
      onUpdated(null);
      notifyAction('Shalom Pro desconectado');
      onClose();
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/45 backdrop-blur-[1px] flex items-end md:items-center justify-center p-0 md:p-4 animate-fade-in">
      <div
        className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden w-10 h-1 rounded-full bg-slate-200 mx-auto mt-2.5 shrink-0" />

        <div className="px-5 pt-4 pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#18181b] text-white flex items-center justify-center shrink-0">
              <IoCubeOutline className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-slate-900 leading-tight">
                Conectar Shalom Pro
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Genera guías y códigos de rastreo directamente en tus pedidos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1">
          <div className="p-5 space-y-4">
            {isConnected && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#ecfdf5] border border-emerald-200 text-xs text-[#164e43]">
                <div className="flex items-center gap-2 font-semibold">
                  <IoCheckmarkCircle className="w-4 h-4 text-[#10b981] shrink-0" />
                  <span>Cuenta conectada ({integration?.accountUser || integration?.documentNumber})</span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Número de documento (RUC o DNI)
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Ej: 20601234567 o 72345678"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Usuario / Correo de Shalom Pro
              </label>
              <input
                type="text"
                value={accountUser}
                onChange={(e) => setAccountUser(e.target.value)}
                placeholder="tu-usuario@empresa.com"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Código de cliente Shalom <span className="text-slate-400 font-normal">(opcional)</span>
              </label>
              <input
                type="text"
                value={accountCode}
                onChange={(e) => setAccountCode(e.target.value)}
                placeholder="Ej: SH-4821"
                className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#164e43]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Agencia de origen predeterminada
              </label>
              <select
                value={originAgency}
                onChange={(e) => setOriginAgency(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#164e43] cursor-pointer"
              >
                {SHALOM_AGENCIES.map((ag) => (
                  <option key={ag} value={ag}>
                    {ag}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2.5">
            {isConnected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isDisconnecting || isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-600 transition-colors cursor-pointer"
              >
                <IoTrashOutline className="w-4 h-4" />
                <span>{isDisconnecting ? 'Desconectando...' : 'Desconectar'}</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-[#164e43] hover:bg-[#123e35] disabled:opacity-60 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                {isSaving
                  ? 'Guardando...'
                  : isConnected
                    ? 'Guardar cambios'
                    : 'Conectar Shalom Pro'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
