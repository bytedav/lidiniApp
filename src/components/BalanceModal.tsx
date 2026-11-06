import React, { useState } from 'react';
import { 
  IoWalletOutline, 
  IoCloseOutline, 
  IoQrCodeOutline, 
  IoArrowUpCircleOutline, 
  IoArrowDownCircleOutline, 
  IoCloudUploadOutline, 
  IoCheckmarkCircle, 
  IoTimeOutline, 
  IoCopyOutline, 
  IoCheckmarkOutline,
  IoImageOutline,
  IoTrashOutline
} from 'react-icons/io5';
import { BalanceTransaction } from '../types';

interface BalanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  balance: number;
  transactions: BalanceTransaction[];
  onAddTransaction: (tx: BalanceTransaction) => void;
  onAddBalance: (amount: number) => void;
}

export const BalanceModal: React.FC<BalanceModalProps> = ({
  isOpen,
  onClose,
  balance,
  transactions,
  onAddTransaction,
  onAddBalance,
}) => {
  const [activeTab, setActiveTab] = useState<'resumen' | 'recargar'>('resumen');
  const [rechargeMethod, setRechargeMethod] = useState<'yape' | 'transferencia'>('yape');
  const [rechargeAmount, setRechargeAmount] = useState<number>(50);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [operationCode, setOperationCode] = useState<string>('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [selectedReceiptPreview, setSelectedReceiptPreview] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setReceiptFile(file);
      const url = URL.createObjectURL(file);
      setReceiptPreview(url);
    }
  };

  const handleRemoveFile = () => {
    setReceiptFile(null);
    if (receiptPreview) {
      URL.revokeObjectURL(receiptPreview);
      setReceiptPreview(null);
    }
  };

  const currentRechargeTotal = customAmount ? parseFloat(customAmount) || 0 : rechargeAmount;

  const handleSubmitRecharge = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentRechargeTotal <= 0) return;

    setIsSubmitting(true);
    setTimeout(() => {
      const now = new Date();
      const dateFormatted = now.toLocaleDateString('es-PE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }) + `, ${now.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;

      const newTx: BalanceTransaction = {
        id: `tx-${Date.now()}`,
        type: rechargeMethod === 'yape' ? 'recarga_yape' : 'recarga_transferencia',
        title: rechargeMethod === 'yape' ? 'Recarga por Yape / Plin' : 'Recarga por Transferencia Bancaria',
        amount: currentRechargeTotal,
        date: dateFormatted,
        status: 'completado',
        operationCode: operationCode.trim() || undefined,
        receiptName: receiptFile ? receiptFile.name : 'comprobante_adjunto.png',
        receiptUrl: receiptPreview || undefined,
      };

      onAddTransaction(newTx);
      onAddBalance(currentRechargeTotal);

      setIsSubmitting(false);
      setSuccessMessage(`¡Recarga de S/ ${currentRechargeTotal.toFixed(2)} registrada con éxito! Tu saldo ha sido actualizado.`);
      setOperationCode('');
      setReceiptFile(null);
      setReceiptPreview(null);
      setTimeout(() => {
        setSuccessMessage(null);
        setActiveTab('resumen');
      }, 2200);
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-100 relative space-y-5 my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100">
              <IoWalletOutline className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 leading-tight">
                Control de Saldo y Recargas
              </h3>
              <p className="text-xs text-slate-500">
                Administra tus pagos y recargas sin comisiones
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 cursor-pointer p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <IoCloseOutline className="w-5 h-5" />
          </button>
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in shrink-0">
            <IoCheckmarkCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Tab switch */}
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('resumen')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
              activeTab === 'resumen'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mi Saldo y Movimientos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recargar')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'recargar'
                ? 'bg-[#1b4d3e] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>+ Recargar Saldo</span>
          </button>
        </div>

        {/* Body content scrollable */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {activeTab === 'resumen' ? (
            <>
              {/* Balance Card */}
              <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-br from-[#1b4d3e] to-[#0f2e25] text-white space-y-3 shadow-md">
                <div className="flex items-center justify-between text-emerald-200 text-xs font-semibold">
                  <span>SALDO DISPONIBLE</span>
                  <span className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded text-[11px] text-white">
                    <IoCheckmarkCircle className="w-3.5 h-3.5 text-emerald-300" />
                    Sin comisiones
                  </span>
                </div>
                <div className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                  S/ {balance.toFixed(2)}
                </div>
                <div className="flex items-center justify-between pt-1 text-xs">
                  <p className="text-white/80 text-[11px] leading-relaxed max-w-[280px]">
                    Usa este saldo para activar o renovar cualquiera de tus planes directamente.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('recargar')}
                    className="px-3.5 py-1.5 bg-white text-[#1b4d3e] hover:bg-emerald-50 rounded-lg font-bold text-xs shadow-xs transition-colors cursor-pointer shrink-0"
                  >
                    + Recargar
                  </button>
                </div>
              </div>

              {/* Transactions History */}
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Historial de Pagos y Recargas
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    {transactions.length} movimientos
                  </span>
                </div>

                {transactions.length === 0 ? (
                  <div className="text-center py-8 border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs">
                    No tienes movimientos registrados todavía.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {transactions.map((tx) => {
                      const isPositive = tx.amount > 0;
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between p-3 bg-white border border-slate-200/90 rounded-xl hover:border-slate-300 transition-colors text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isPositive
                                  ? 'bg-emerald-50 text-emerald-600'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {isPositive ? (
                                <IoArrowUpCircleOutline className="w-4 h-4" />
                              ) : (
                                <IoArrowDownCircleOutline className="w-4 h-4" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-slate-800">
                                {tx.title}
                              </div>
                              <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                                <span>{tx.date}</span>
                                {tx.operationCode && (
                                  <>
                                    <span>•</span>
                                    <span>Op: {tx.operationCode}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right space-y-1">
                            <div
                              className={`font-black text-sm ${
                                isPositive ? 'text-emerald-700' : 'text-slate-800'
                              }`}
                            >
                              {isPositive ? `+ S/ ${tx.amount.toFixed(2)}` : `- S/ ${Math.abs(tx.amount).toFixed(2)}`}
                            </div>
                            <div className="flex items-center justify-end gap-1.5">
                              <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Verificado
                              </span>
                              {tx.receiptName && (
                                <span 
                                  title={tx.receiptName} 
                                  className="text-[10px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                                  onClick={() => setSelectedReceiptPreview(tx.receiptUrl || 'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80')}
                                >
                                  Voucher
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* RECHARGE FORM */
            <form onSubmit={handleSubmitRecharge} className="space-y-4">
              {/* Method selector */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  1. Elige medio de recarga
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRechargeMethod('yape')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex items-center gap-2.5 ${
                      rechargeMethod === 'yape'
                        ? 'border-[#1b4d3e] bg-emerald-50/60 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    <IoQrCodeOutline className="w-5 h-5 text-purple-700 shrink-0" />
                    <div>
                      <div className="text-xs font-bold">Yape / Plin</div>
                      <div className="text-[10px] text-slate-500">QR o N° celular</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRechargeMethod('transferencia')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex items-center gap-2.5 ${
                      rechargeMethod === 'transferencia'
                        ? 'border-[#1b4d3e] bg-emerald-50/60 text-[#1b4d3e] ring-1 ring-[#1b4d3e]'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                    }`}
                  >
                    <IoWalletOutline className="w-5 h-5 text-blue-700 shrink-0" />
                    <div>
                      <div className="text-xs font-bold">Transferencia</div>
                      <div className="text-[10px] text-slate-500">BCP / Interbank</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Amount selector */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  2. Monto a recargar en Soles (PEN)
                </label>
                <div className="grid grid-cols-4 gap-2 mb-2">
                  {[20, 50, 100, 200].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setRechargeAmount(amt);
                        setCustomAmount('');
                      }}
                      className={`py-2 px-1 text-center rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        !customAmount && rechargeAmount === amt
                          ? 'border-[#1b4d3e] bg-[#1b4d3e] text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      S/ {amt}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-500">S/</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    placeholder="Otro monto personalizado..."
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white rounded-lg border border-slate-200 focus:border-[#1b4d3e] outline-none font-semibold text-slate-900"
                  />
                </div>
              </div>

              {/* Account details box */}
              {rechargeMethod === 'yape' ? (
                <div className="p-3.5 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2.5">
                  <div className="flex items-center gap-3">
                    {/* QR Mock */}
                    <div className="w-16 h-16 bg-white border border-purple-200 rounded-lg p-1 flex flex-col items-center justify-center shrink-0 shadow-2xs">
                      <IoQrCodeOutline className="w-10 h-10 text-purple-800" />
                      <span className="text-[8px] font-black text-purple-900 tracking-tighter uppercase">
                        QR OFICIAL
                      </span>
                    </div>

                    <div className="space-y-1 flex-1">
                      <div className="text-[11px] font-bold text-purple-900">
                        Yape / Plin al número:
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm sm:text-base text-purple-950 font-mono">
                          +51 987 654 321
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy('+51987654321', 'tel')}
                          className="p-1 hover:bg-purple-100 rounded text-purple-800 transition-colors cursor-pointer"
                          title="Copiar número"
                        >
                          {copiedText === 'tel' ? (
                            <IoCheckmarkOutline className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <IoCopyOutline className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="text-[11px] text-purple-800">
                        Titular: <strong className="text-purple-950">Lidini Pagos S.A.C.</strong>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2 text-xs text-blue-950">
                  <div className="font-bold text-blue-900 flex items-center justify-between">
                    <span>Banco de Crédito del Perú (BCP)</span>
                    <span className="text-[10px] text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded font-semibold">
                      Soles
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-blue-800">Cta Cte Soles:</span>
                      <div className="flex items-center gap-1 font-mono font-bold">
                        <span>193-94827102-0-44</span>
                        <button
                          type="button"
                          onClick={() => handleCopy('19394827102044', 'cta')}
                          className="hover:text-blue-700 p-0.5 cursor-pointer"
                        >
                          {copiedText === 'cta' ? (
                            <IoCheckmarkOutline className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <IoCopyOutline className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-blue-800">CCI Interbancario:</span>
                      <div className="flex items-center gap-1 font-mono font-bold">
                        <span>0021930094827102044</span>
                        <button
                          type="button"
                          onClick={() => handleCopy('0021930094827102044', 'cci')}
                          className="hover:text-blue-700 p-0.5 cursor-pointer"
                        >
                          {copiedText === 'cci' ? (
                            <IoCheckmarkOutline className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <IoCopyOutline className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="text-[10px] text-blue-800 pt-0.5">
                      Titular: <strong>LIDINI PAGOS S.A.C.</strong> • RUC: 20608945123
                    </div>
                  </div>
                </div>
              )}

              {/* Operation code */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  3. Código o N° de Operación del comprobante
                </label>
                <input
                  type="text"
                  placeholder="Ej: 849201"
                  value={operationCode}
                  onChange={(e) => setOperationCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white rounded-lg border border-slate-200 focus:border-[#1b4d3e] outline-none font-mono text-slate-900"
                />
              </div>

              {/* File upload section for receipt (voucher) */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  4. Subir comprobante de pago (Voucher o captura)
                </label>

                {!receiptPreview ? (
                  <label className="border-2 border-dashed border-slate-200 hover:border-emerald-500 bg-slate-50/60 hover:bg-emerald-50/20 rounded-xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-colors group">
                    <IoCloudUploadOutline className="w-8 h-8 text-slate-400 group-hover:text-emerald-700 transition-colors mb-1" />
                    <span className="text-xs font-bold text-slate-700 group-hover:text-emerald-900">
                      Haz clic para seleccionar o arrastra tu comprobante
                    </span>
                    <span className="text-[10px] text-slate-400 mt-0.5">
                      JPG, PNG o PDF (hasta 10MB)
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl">
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <img
                        src={receiptPreview}
                        alt="Comprobante preview"
                        className="w-10 h-10 object-cover rounded-lg border border-emerald-200 shrink-0"
                      />
                      <div className="overflow-hidden">
                        <div className="text-xs font-bold text-slate-800 truncate">
                          {receiptFile?.name || 'comprobante.png'}
                        </div>
                        <div className="text-[10px] text-emerald-700 font-medium">
                          Comprobante adjuntado correctamente
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                      title="Quitar archivo"
                    >
                      <IoTrashOutline className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Submit button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || currentRechargeTotal <= 0}
                  className="w-full py-3 bg-[#1b4d3e] hover:bg-[#153e32] disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-all cursor-pointer shadow-md flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <span>Procesando recarga...</span>
                  ) : (
                    <span>Registrar Recarga de S/ {currentRechargeTotal.toFixed(2)}</span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Receipt detail lightbox modal */}
        {selectedReceiptPreview && (
          <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-4 relative space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Vista del Comprobante</span>
                <button
                  type="button"
                  onClick={() => setSelectedReceiptPreview(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  <IoCloseOutline className="w-5 h-5" />
                </button>
              </div>
              <div className="max-h-[60vh] overflow-hidden rounded-lg bg-slate-100 flex items-center justify-center">
                <img
                  src={selectedReceiptPreview}
                  alt="Voucher"
                  className="w-full h-auto object-contain rounded"
                />
              </div>
              <p className="text-[11px] text-slate-500 text-center">
                Comprobante verificado por el administrador.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
