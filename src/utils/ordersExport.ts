import { Order, StoreSettings } from '../types';
import {
  formatOrderDateShort,
  getEffectiveCarrier,
  getEffectiveChannel,
  getEffectiveOrigin,
  getEffectivePaymentCondition,
  getEffectiveWorkflowStage,
  getOrderDisplayNumber,
  PAYMENT_CONDITION_META,
  STAGE_META,
} from '../views/orders/orderHelpers';

function buildExportRows(orders: Order[]) {
  return orders.map((order) => {
    const stageMeta = STAGE_META[getEffectiveWorkflowStage(order)];
    const payMeta = PAYMENT_CONDITION_META[getEffectivePaymentCondition(order)];
    const itemsSummary = (order.items || [])
      .map((it) => `${it.quantity || 1}x ${it.name}`)
      .join(' | ');
    const doc = order.customerDocNumber
      ? `${order.customerDocType || 'DOC'} ${order.customerDocNumber}`
      : '';
    const billing = order.billingType
      ? `${order.billingType}${order.billingName ? `: ${order.billingName}` : ''}${order.billingDocNumber ? ` (${order.billingDocType || 'RUC'} ${order.billingDocNumber})` : ''}`
      : '';

    return {
      orderNumber: `#${getOrderDisplayNumber(order)}`,
      date: formatOrderDateShort(order),
      channel: getEffectiveChannel(order),
      origin: getEffectiveOrigin(order),
      stage: stageMeta.label,
      paymentStatus: payMeta.label,
      paymentMethod: order.paymentMethod || '-',
      pendingAmount: Number(order.pendingPaymentAmount ?? 0),
      customer: order.customerName || 'Sin nombre',
      phone: order.customerPhone || '-',
      document: doc || '-',
      carrier: getEffectiveCarrier(order) || 'Sin envío',
      tracking: order.trackingCode || '-',
      address: [order.shippingAddress, order.shippingDistrict, order.shippingCity]
        .filter(Boolean)
        .join(', ') || '-',
      items: itemsSummary || '-',
      promotion: order.promotionName || '-',
      discount: Number(order.discountAmount ?? 0),
      shippingCost: Number(order.shippingCost ?? 0),
      total: Number(order.amount || 0),
      currency: order.currency || 'PEN',
      billing: billing || '-',
      isTest: order.isTestOrder ? 'Sí' : 'No',
    };
  });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportOrdersToExcel(
  orders: Order[],
  settings?: StoreSettings
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = settings?.businessName || 'Lidini';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Pedidos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'N° Pedido', key: 'orderNumber', width: 14 },
    { header: 'Fecha', key: 'date', width: 13 },
    { header: 'Canal', key: 'channel', width: 15 },
    { header: 'Origen', key: 'origin', width: 15 },
    { header: 'Estado', key: 'stage', width: 17 },
    { header: 'Condición Pago', key: 'paymentStatus', width: 17 },
    { header: 'Método Pago', key: 'paymentMethod', width: 18 },
    { header: 'Saldo Pendiente', key: 'pendingAmount', width: 16 },
    { header: 'Cliente', key: 'customer', width: 22 },
    { header: 'Teléfono', key: 'phone', width: 16 },
    { header: 'Documento', key: 'document', width: 18 },
    { header: 'Envío / Courier', key: 'carrier', width: 18 },
    { header: 'Tracking', key: 'tracking', width: 18 },
    { header: 'Dirección', key: 'address', width: 32 },
    { header: 'Productos', key: 'items', width: 38 },
    { header: 'Promoción', key: 'promotion', width: 20 },
    { header: 'Descuento', key: 'discount', width: 13 },
    { header: 'Costo Envío', key: 'shippingCost', width: 13 },
    { header: 'Total', key: 'total', width: 13 },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Comprobante', key: 'billing', width: 26 },
    { header: 'Prueba', key: 'isTest', width: 9 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell: any) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF164E43' },
    };
    cell.font = {
      bold: true,
      color: { argb: 'FFFFFFFF' },
      size: 10,
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const rows = buildExportRows(orders);
  for (const row of rows) {
    const added = sheet.addRow(row);
    added.alignment = { vertical: 'middle', wrapText: false };
    ['pendingAmount', 'discount', 'shippingCost', 'total'].forEach((k) => {
      const cell = added.getCell(k);
      cell.numFmt = '#,##0.00';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const slug = (settings?.username || 'tienda').replace(/[^a-z0-9_-]/gi, '');
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `pedidos_${slug}_${stamp}.xlsx`);
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportOrdersToCsv(orders: Order[], settings?: StoreSettings): void {
  const headers = [
    'N° Pedido',
    'Fecha',
    'Canal',
    'Origen',
    'Estado',
    'Condición Pago',
    'Método Pago',
    'Saldo Pendiente',
    'Cliente',
    'Teléfono',
    'Documento',
    'Envío / Courier',
    'Tracking',
    'Dirección',
    'Productos',
    'Promoción',
    'Descuento',
    'Costo Envío',
    'Total',
    'Moneda',
    'Comprobante',
    'Prueba',
  ];

  const rows = buildExportRows(orders);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.orderNumber,
        r.date,
        r.channel,
        r.origin,
        r.stage,
        r.paymentStatus,
        r.paymentMethod,
        r.pendingAmount.toFixed(2),
        r.customer,
        r.phone,
        r.document,
        r.carrier,
        r.tracking,
        r.address,
        r.items,
        r.promotion,
        r.discount.toFixed(2),
        r.shippingCost.toFixed(2),
        r.total.toFixed(2),
        r.currency,
        r.billing,
        r.isTest,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const csvBlob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const slug = (settings?.username || 'tienda').replace(/[^a-z0-9_-]/gi, '');
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(csvBlob, `pedidos_${slug}_${stamp}.csv`);
}
