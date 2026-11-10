import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { Order, StoreSettings } from '../types';

/**
 * Formatea la fecha y hora exactamente como en el comprobante:
 * Ejemplo: "06 Nov - 08:21hs"
 */
export function formatOrderDate(dateInput: string | Date | undefined): string {
  if (!dateInput) {
    return formatNativeDate(new Date());
  }

  // Si ya tiene el formato esperado "DD Mes - HH:mmhs", conservarlo
  const str = String(dateInput).trim();
  if (/^\d{2}\s+[A-Za-z]{3}\s+-\s+\d{2}:\d{2}hs$/i.test(str)) {
    return str;
  }

  const d = new Date(dateInput);
  if (!isNaN(d.getTime())) {
    return formatNativeDate(d);
  }

  return str;
}

function formatNativeDate(d: Date): string {
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const day = String(d.getDate()).padStart(2, '0');
  const month = months[d.getMonth()] || 'Nov';
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} - ${hours}:${minutes}hs`;
}

/**
 * Obtiene la lista de campos adicionales y datos del cliente para el comprobante
 */
export function getOrderDetailsList(
  order: Order,
  settings?: StoreSettings
): { label: string; value: string }[] {
  const list: { label: string; value: string }[] = [];
  const addedLabels = new Set<string>();

  // 1. Nombre completo
  const customerName =
    order.customerName ||
    order.additionalFieldValues?.['Nombre completo'] ||
    order.additionalFieldValues?.['nombre'] ||
    order.additionalFieldValues?.['Nombre'];
  if (customerName) {
    list.push({ label: 'NOMBRE COMPLETO', value: String(customerName) });
    addedLabels.add('nombre completo');
  }

  // 2. Forma de pago
  const paymentMethod =
    order.paymentMethod ||
    order.additionalFieldValues?.['Forma de pago'] ||
    order.additionalFieldValues?.['Metodo de pago'] ||
    order.additionalFieldValues?.['Método de pago'];
  if (paymentMethod) {
    list.push({ label: 'FORMA DE PAGO', value: String(paymentMethod) });
    addedLabels.add('forma de pago');
    addedLabels.add('método de pago');
    addedLabels.add('metodo de pago');
  }

  // 3. Método de entrega
  const deliveryMethod =
    order.deliveryMethod ||
    order.additionalFieldValues?.['Método de entrega'] ||
    order.additionalFieldValues?.['Metodo de entrega'] ||
    order.additionalFieldValues?.['Forma de entrega'] ||
    order.additionalFieldValues?.['Horario de entrega'];
  if (deliveryMethod) {
    list.push({ label: 'MÉTODO DE ENTREGA', value: String(deliveryMethod) });
    addedLabels.add('método de entrega');
    addedLabels.add('metodo de entrega');
  }

  // 4. Dirección / Referencia si existen
  if (order.shippingAddress) {
    list.push({ label: 'DIRECCIÓN DE ENTREGA', value: String(order.shippingAddress) });
    addedLabels.add('dirección de entrega');
    addedLabels.add('direccion de entrega');
  }

  // 5. Teléfono
  if (order.customerPhone) {
    list.push({ label: 'TELÉFONO / WHATSAPP', value: String(order.customerPhone) });
    addedLabels.add('teléfono');
    addedLabels.add('telefono');
  }

  // 6. Campos configurados en settings.orderFields o en additionalFieldValues
  if (settings?.orderFields && Array.isArray(settings.orderFields)) {
    for (const field of settings.orderFields) {
      if (!field.isActive) continue;
      const keyNorm = (field.name || '').toLowerCase().trim();
      if (addedLabels.has(keyNorm)) continue;

      let val: any = null;
      if (order.additionalFieldValues) {
        val = order.additionalFieldValues[field.name] || order.additionalFieldValues[field.id];
      }

      if (val && String(val).trim()) {
        list.push({
          label: field.name.toUpperCase(),
          value: String(val).trim(),
        });
        addedLabels.add(keyNorm);
      }
    }
  }

  // 7. Cualquier otro valor en additionalFieldValues que no se haya incluido
  if (order.additionalFieldValues) {
    for (const [k, v] of Object.entries(order.additionalFieldValues)) {
      const keyNorm = k.toLowerCase().trim();
      if (!addedLabels.has(keyNorm) && v && String(v).trim()) {
        list.push({
          label: k.toUpperCase(),
          value: String(v).trim(),
        });
        addedLabels.add(keyNorm);
      }
    }
  }

  // 8. Notas / Aclaraciones
  if (order.notes && !addedLabels.has('aclaraciones del pedido')) {
    list.push({ label: 'ACLARACIONES DEL PEDIDO', value: String(order.notes) });
  }

  // Fallbacks si la lista está vacía
  if (list.length === 0) {
    list.push({ label: 'NOMBRE COMPLETO', value: order.customerName || 'Cliente' });
    list.push({ label: 'FORMA DE PAGO', value: order.paymentMethod || 'Efectivo' });
    list.push({ label: 'MÉTODO DE ENTREGA', value: order.deliveryMethod || 'Retiro en el comercio' });
  }

  return list;
}

/**
 * Genera el HTML exacto del comprobante con el diseño de la imagen subida
 */
export function generateOrderReceiptHtml(order: Order, settings?: StoreSettings): string {
  const storeName = (settings?.businessName || settings?.username || 'MI TIENDA').toUpperCase();
  const orderId = order.id.toUpperCase();
  const dateFormatted = formatOrderDate(order.dateStr || order.createdAt);
  const status = order.status || 'Confirmado';
  const currency = order.currency || 'PEN';
  const currencySymbol = currency === 'PEN' ? 'S/' : currency === 'USD' ? '$' : 'S/';
  const detailsList = getOrderDetailsList(order, settings);

  const itemsHtml = order.items && order.items.length > 0
    ? order.items.map((item) => {
        const qty = item.quantity || 1;
        const pUnit = Number(item.price) || 0;
        const totalItem = pUnit * qty;
        return `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 12px 10px; font-size: 13.5px; color: #111827; text-align: left; vertical-align: middle;">
              ${qty}
            </td>
            <td style="padding: 12px 10px; font-size: 13.5px; color: #111827; text-align: left; vertical-align: middle; font-weight: 500;">
              ${item.name}
            </td>
            <td style="padding: 12px 10px; font-size: 13.5px; color: #111827; text-align: right; vertical-align: middle; white-space: nowrap;">
              ${currencySymbol} ${pUnit.toFixed(2)}
            </td>
            <td style="padding: 12px 10px; font-size: 13.5px; color: #111827; text-align: right; vertical-align: middle; white-space: nowrap;">
              ${currencySymbol} ${totalItem.toFixed(2)}
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr>
        <td style="padding: 12px 10px; font-size: 13px; color: #111827;">1</td>
        <td style="padding: 12px 10px; font-size: 13px; color: #111827;">Pedido ${order.id}</td>
        <td style="padding: 12px 10px; font-size: 13px; color: #111827; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
        <td style="padding: 12px 10px; font-size: 13px; color: #111827; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
      </tr>
    `;

  const detailsHtml = detailsList.map((item) => `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 11px 0; border-bottom: 1px solid #e5e7eb;">
      <span style="font-size: 12px; font-weight: 700; color: #374151; letter-spacing: 0.01em;">
        ${item.label}
      </span>
      <span style="font-size: 13.5px; color: #111827; text-align: right; font-weight: 400; max-width: 65%;">
        ${item.value}
      </span>
    </div>
  `).join('');

  return `
    <div id="receipt-container" style="
      width: 750px;
      margin: 0 auto;
      padding: 36px 40px;
      background: #ffffff;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
      -webkit-font-smoothing: antialiased;
    ">
      <!-- HEADER: STORE NAME & PEDIDO -->
      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 12px;">
        <h1 style="margin: 0; font-size: 28px; font-weight: 800; color: #000000; letter-spacing: -0.02em; line-height: 1.1;">
          ${storeName}
        </h1>
        <div style="font-size: 13px; font-weight: 600; color: #6b7280; letter-spacing: 0.03em; text-transform: uppercase;">
          PEDIDO: ${orderId}
        </div>
      </div>

      <!-- SOLID BLACK DIVIDER -->
      <div style="height: 2px; background-color: #000000; width: 100%; margin-bottom: 24px;"></div>

      <!-- FECHA Y HORA & ESTADO -->
      <div style="display: flex; justify-content: space-between; margin-bottom: 28px;">
        <div>
          <div style="font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px;">
            FECHA Y HORA
          </div>
          <div style="font-size: 15px; font-weight: 800; color: #000000;">
            ${dateFormatted}
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 4px;">
            ESTADO
          </div>
          <div style="font-size: 15px; font-weight: 800; color: #000000;">
            ${status}
          </div>
        </div>
      </div>

      <!-- SECCION PRODUCTOS -->
      <div style="margin-bottom: 20px;">
        <div style="font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px;">
          PRODUCTOS
        </div>

        <!-- TABLE WITH GRAY HEADER STRIP -->
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 4px;">
          <thead>
            <tr style="background-color: #f3f4f6;">
              <th style="padding: 8px 10px; font-size: 11.5px; font-weight: 700; color: #4b5563; text-align: left; border-top-left-radius: 4px; border-bottom-left-radius: 4px; width: 10%;">
                CANT.
              </th>
              <th style="padding: 8px 10px; font-size: 11.5px; font-weight: 700; color: #4b5563; text-align: left; width: 54%;">
                DESCRIPCIÓN
              </th>
              <th style="padding: 8px 10px; font-size: 11.5px; font-weight: 700; color: #4b5563; text-align: right; width: 18%;">
                P. UNIT.
              </th>
              <th style="padding: 8px 10px; font-size: 11.5px; font-weight: 700; color: #4b5563; text-align: right; border-top-right-radius: 4px; border-bottom-right-radius: 4px; width: 18%;">
                IMPORTE
              </th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
        <!-- BOTTOM BORDER UNDER PRODUCTS TABLE -->
        <div style="height: 1px; background-color: #e5e7eb; width: 100%; margin-top: 6px; margin-bottom: 12px;"></div>
      </div>

      <!-- CUSTOMER / ORDER DETAILS LIST -->
      <div style="margin-bottom: 32px;">
        ${detailsHtml}
      </div>

      <!-- TOTAL SECTION (ALIGN RIGHT WITH BLACK LINE ON TOP) -->
      <div style="display: flex; justify-content: flex-end; margin-top: 16px;">
        <div style="width: 250px;">
          <!-- Thick black bar above total -->
          <div style="height: 2.5px; background-color: #000000; width: 100%; margin-bottom: 10px;"></div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 16px; font-weight: 800; color: #000000; letter-spacing: 0.02em;">
              TOTAL
            </span>
            <span style="font-size: 16px; font-weight: 800; color: #000000;">
              ${currencySymbol} ${Number(order.amount).toFixed(2)} ${currency}
            </span>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * Descarga directamente el PDF del comprobante con el diseño exacto
 */
export async function downloadOrderPdf(order: Order, settings?: StoreSettings): Promise<void> {
  const htmlContent = generateOrderReceiptHtml(order, settings);

  // Crear contenedor temporal fuera de pantalla
  const tempDiv = document.createElement('div');
  tempDiv.style.position = 'fixed';
  tempDiv.style.left = '-9999px';
  tempDiv.style.top = '0';
  tempDiv.style.width = '750px';
  tempDiv.style.background = '#ffffff';
  tempDiv.innerHTML = htmlContent;
  document.body.appendChild(tempDiv);

  try {
    const targetElement = tempDiv.firstElementChild as HTMLElement;

    // Renderizar con html2canvas en alta definición (escala 2x para nitidez impecable)
    const canvas = await html2canvas(targetElement || tempDiv, {
      scale: 2.5,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    });

    const imgData = canvas.toDataURL('image/png');

    // Crear PDF en formato A4
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    pdf.addImage(imgData, 'PNG', 0, 5, pdfWidth, pdfHeight);
    pdf.save(`Pedido_${order.id}.pdf`);
  } catch (err) {
    console.error('Error generando PDF con html2canvas, usando método de impresión nativo:', err);
    printOrderPdf(order, settings);
  } finally {
    if (document.body.contains(tempDiv)) {
      document.body.removeChild(tempDiv);
    }
  }
}

/**
 * Abre el diálogo de impresión nativo del navegador para el comprobante
 */
export function printOrderPdf(order: Order, settings?: StoreSettings): void {
  const htmlContent = generateOrderReceiptHtml(order, settings);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>Pedido ${order.id}</title>
        <style>
          @page { size: auto; margin: 10mm; }
          body { margin: 0; padding: 0; background: #fff; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.focus();
              window.print();
            }, 300);
          };
        </script>
      </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
  }, 60000);
}

/**
 * Genera el ticket de comanda para impresora térmica de 80mm
 * con el formato y diseño idéntico a la imagen de referencia:
 * - DEMON1 (centrado, negrita)
 * - PEDIDO #DEM-3Z8ZF (centrado)
 * - 06 Nov - 08:21hs — Confirmado (centrado)
 * - Línea punteada
 * - PRODUCTOS
 * - CANT.  DESCRIPCIÓN  P. UNIT.  IMPORTE
 * - Línea continua delgada
 * - Filas de productos
 * - Línea punteada
 * - NOMBRE COMPLETO               hols
 * - FORMA DE PAGO                 Efectivo
 * - MÉTODO DE ENTREGA             Retiro en el comercio
 * - Línea punteada
 * - Línea negra continua gruesa
 * - TOTAL                         S/ 444.00 PEN
 */
export function generateComanda80mmHtml(order: Order, settings?: StoreSettings): string {
  const storeName = (settings?.businessName || settings?.username || 'MI TIENDA').toUpperCase();
  const dateFormatted = formatOrderDate(order.dateStr || order.createdAt);
  const status = order.status || 'Confirmado';
  const currency = order.currency || 'PEN';
  const currencySymbol = currency === 'PEN' ? 'S/' : currency === 'USD' ? '$' : 'S/';
  const details = getOrderDetailsList(order, settings);
  const orderIdClean = order.id.toUpperCase().replace(/^#/, '');

  const itemsHtml = (order.items && order.items.length > 0)
    ? order.items.map((item) => {
        const qty = item.quantity || 1;
        const pUnit = Number(item.price) || 0;
        const totalItem = pUnit * qty;
        return `
          <tr style="font-size: 13px; color: #111827; vertical-align: top;">
            <td style="padding: 4px 0; text-align: left; width: 10%;">
              ${qty}
            </td>
            <td style="padding: 4px 6px; text-align: left; font-weight: 500; word-break: break-word; width: 50%;">
              ${item.name}
            </td>
            <td style="padding: 4px 0; text-align: right; white-space: nowrap; width: 20%;">
              ${currencySymbol} ${pUnit.toFixed(2)}
            </td>
            <td style="padding: 4px 0; text-align: right; white-space: nowrap; width: 20%;">
              ${currencySymbol} ${totalItem.toFixed(2)}
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr style="font-size: 13px; color: #111827;">
        <td style="padding: 4px 0; text-align: left;">1</td>
        <td style="padding: 4px 6px; text-align: left;">Pedido ${orderIdClean}</td>
        <td style="padding: 4px 0; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
        <td style="padding: 4px 0; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
      </tr>
    `;

  const detailsHtml = details.map((item) => `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; padding: 4px 0;">
      <span style="font-size: 12px; font-weight: 700; color: #374151; letter-spacing: 0.01em;">
        ${item.label}
      </span>
      <span style="font-size: 13px; color: #111827; text-align: right; font-weight: 400; max-width: 62%;">
        ${item.value}
      </span>
    </div>
  `).join('');

  return `
    <div id="comanda-80mm" style="
      width: 320px;
      margin: 0 auto;
      padding: 24px 20px;
      background: #ffffff;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
      -webkit-font-smoothing: antialiased;
      line-height: 1.4;
    ">
      <!-- HEADER CENTRADO -->
      <div style="text-align: center; margin-bottom: 12px;">
        <h1 style="margin: 0 0 4px 0; font-size: 24px; font-weight: 800; color: #000000; letter-spacing: -0.01em;">
          ${storeName}
        </h1>
        <div style="font-size: 13.5px; font-weight: 600; color: #4b5563; text-transform: uppercase; margin-bottom: 3px; letter-spacing: 0.03em;">
          PEDIDO #${orderIdClean}
        </div>
        <div style="font-size: 12.5px; color: #4b5563; font-weight: 500;">
          ${dateFormatted} — ${status}
        </div>
      </div>

      <!-- LÍNEA PUNTEADA 1 -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 12px 0;"></div>

      <!-- SECCIÓN PRODUCTOS -->
      <div>
        <div style="font-size: 12px; font-weight: 700; color: #374151; text-transform: uppercase; letter-spacing: 0.02em; margin-bottom: 6px;">
          PRODUCTOS
        </div>

        <!-- ENCABEZADOS DE TABLA -->
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="font-size: 11px; font-weight: 700; color: #4b5563; text-transform: uppercase;">
              <th style="padding: 2px 0; text-align: left; width: 10%;">CANT.</th>
              <th style="padding: 2px 6px; text-align: left; width: 50%;">DESCRIPCIÓN</th>
              <th style="padding: 2px 0; text-align: right; width: 20%;">P. UNIT.</th>
              <th style="padding: 2px 0; text-align: right; width: 20%;">IMPORTE</th>
            </tr>
          </thead>
        </table>

        <!-- LÍNEA SÓLIDA BAJO ENCABEZADOS -->
        <div style="border-top: 1.5px solid #d1d5db; width: 100%; margin: 5px 0 6px 0;"></div>

        <!-- ITEMS -->
        <table style="width: 100%; border-collapse: collapse;">
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
      </div>

      <!-- LÍNEA PUNTEADA 2 -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 12px 0;"></div>

      <!-- DETALLES DEL CLIENTE Y PEDIDO -->
      <div>
        ${detailsHtml}
      </div>

      <!-- LÍNEA PUNTEADA 3 -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 12px 0;"></div>

      <!-- LÍNEA SÓLIDA NEGRA TOTAL -->
      <div style="height: 2.5px; background-color: #000000; width: 100%; margin-bottom: 8px;"></div>

      <!-- TOTAL -->
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 18px; font-weight: 800; color: #000000; letter-spacing: 0.02em;">
          TOTAL
        </span>
        <span style="font-size: 18px; font-weight: 800; color: #000000;">
          ${currencySymbol} ${Number(order.amount).toFixed(2)} ${currency}
        </span>
      </div>
    </div>
  `;
}

/**
 * Descarga o imprime comanda en formato 80mm
 */
export async function downloadComandaTicket(order: Order, settings?: StoreSettings): Promise<void> {
  const htmlContent = generateComanda80mmHtml(order, settings);

  const tempDiv = document.createElement('div');
  tempDiv.style.position = 'fixed';
  tempDiv.style.left = '-9999px';
  tempDiv.style.top = '0';
  tempDiv.style.width = '320px';
  tempDiv.style.background = '#ffffff';
  tempDiv.innerHTML = htmlContent;
  document.body.appendChild(tempDiv);

  try {
    const targetElement = tempDiv.firstElementChild as HTMLElement;
    const canvas = await html2canvas(targetElement || tempDiv, {
      scale: 3,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, Math.max(100, (canvas.height * 80) / canvas.width)],
    });

    const pdfWidth = 80;
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`Comanda_80mm_${order.id}.pdf`);
  } catch (err) {
    console.error('Error generando comanda 80mm:', err);
    printDirectHtml(htmlContent, `Comanda 80mm ${order.id}`);
  } finally {
    if (document.body.contains(tempDiv)) {
      document.body.removeChild(tempDiv);
    }
  }
}

/**
 * Genera el documento de Comanda en formato A4
 * con el diseño exacto de la imagen de referencia:
 * - DEMON1 (centrado, negrita)
 * - PEDIDO #DEM-3Z8ZF (centrado)
 * - 06 Nov - 08:21hs — Confirmado (centrado)
 * - Línea punteada a lo ancho
 * - PRODUCTOS
 * - CANT.  DESCRIPCIÓN  P. UNIT.  IMPORTE
 * - Línea continua delgada
 * - Filas de productos a ancho completo
 * - Línea punteada a lo ancho
 * - NOMBRE COMPLETO               hols
 * - FORMA DE PAGO                 Efectivo
 * - MÉTODO DE ENTREGA             Retiro en el comercio
 * - Línea punteada a lo ancho
 * - Línea negra sólida gruesa a lo ancho
 * - TOTAL                         S/ 444.00 PEN
 */
export function generateComandaA4Html(order: Order, settings?: StoreSettings): string {
  const storeName = (settings?.businessName || settings?.username || 'MI TIENDA').toUpperCase();
  const dateFormatted = formatOrderDate(order.dateStr || order.createdAt);
  const status = order.status || 'Confirmado';
  const currency = order.currency || 'PEN';
  const currencySymbol = currency === 'PEN' ? 'S/' : currency === 'USD' ? '$' : 'S/';
  const details = getOrderDetailsList(order, settings);
  const orderIdClean = order.id.toUpperCase().replace(/^#/, '');

  const itemsHtml = (order.items && order.items.length > 0)
    ? order.items.map((item) => {
        const qty = item.quantity || 1;
        const pUnit = Number(item.price) || 0;
        const totalItem = pUnit * qty;
        return `
          <tr style="font-size: 14px; color: #111827; vertical-align: top;">
            <td style="padding: 8px 0; text-align: left; width: 8%;">
              ${qty}
            </td>
            <td style="padding: 8px 12px; text-align: left; font-weight: 500; word-break: break-word; width: 62%;">
              ${item.name}
            </td>
            <td style="padding: 8px 0; text-align: right; white-space: nowrap; width: 15%;">
              ${currencySymbol} ${pUnit.toFixed(2)}
            </td>
            <td style="padding: 8px 0; text-align: right; white-space: nowrap; width: 15%;">
              ${currencySymbol} ${totalItem.toFixed(2)}
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr style="font-size: 14px; color: #111827;">
        <td style="padding: 8px 0; text-align: left;">1</td>
        <td style="padding: 8px 12px; text-align: left;">Pedido ${orderIdClean}</td>
        <td style="padding: 8px 0; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
        <td style="padding: 8px 0; text-align: right;">${currencySymbol} ${Number(order.amount).toFixed(2)}</td>
      </tr>
    `;

  const detailsHtml = details.map((item) => `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; padding: 7px 0;">
      <span style="font-size: 13px; font-weight: 700; color: #374151; letter-spacing: 0.01em;">
        ${item.label}
      </span>
      <span style="font-size: 14px; color: #111827; text-align: right; font-weight: 400; max-width: 65%;">
        ${item.value}
      </span>
    </div>
  `).join('');

  return `
    <div id="comanda-a4" style="
      width: 760px;
      margin: 0 auto;
      padding: 36px 40px;
      background: #ffffff;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      box-sizing: border-box;
      -webkit-font-smoothing: antialiased;
      line-height: 1.45;
    ">
      <!-- HEADER CENTRADO -->
      <div style="text-align: center; margin-bottom: 16px;">
        <h1 style="margin: 0 0 6px 0; font-size: 28px; font-weight: 800; color: #000000; letter-spacing: -0.01em;">
          ${storeName}
        </h1>
        <div style="font-size: 14px; font-weight: 600; color: #4b5563; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 0.03em;">
          PEDIDO #${orderIdClean}
        </div>
        <div style="font-size: 13px; color: #4b5563; font-weight: 500;">
          ${dateFormatted} — ${status}
        </div>
      </div>

      <!-- LÍNEA PUNTEADA 1 A ANCHO COMPLETO -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 16px 0;"></div>

      <!-- SECCIÓN PRODUCTOS -->
      <div>
        <div style="font-size: 12.5px; font-weight: 700; color: #374151; text-transform: uppercase; letter-spacing: 0.02em; margin-bottom: 8px;">
          PRODUCTOS
        </div>

        <!-- ENCABEZADOS DE TABLA -->
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="font-size: 11.5px; font-weight: 700; color: #4b5563; text-transform: uppercase;">
              <th style="padding: 2px 0; text-align: left; width: 8%;">CANT.</th>
              <th style="padding: 2px 12px; text-align: left; width: 62%;">DESCRIPCIÓN</th>
              <th style="padding: 2px 0; text-align: right; width: 15%;">P. UNIT.</th>
              <th style="padding: 2px 0; text-align: right; width: 15%;">IMPORTE</th>
            </tr>
          </thead>
        </table>

        <!-- LÍNEA SÓLIDA DELGADA BAJO ENCABEZADOS -->
        <div style="border-top: 1.5px solid #d1d5db; width: 100%; margin: 6px 0 8px 0;"></div>

        <!-- ITEMS -->
        <table style="width: 100%; border-collapse: collapse;">
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
      </div>

      <!-- LÍNEA PUNTEADA 2 A ANCHO COMPLETO -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 18px 0;"></div>

      <!-- DETALLES DEL CLIENTE Y PEDIDO -->
      <div>
        ${detailsHtml}
      </div>

      <!-- LÍNEA PUNTEADA 3 A ANCHO COMPLETO -->
      <div style="border-top: 1.5px dashed #9ca3af; width: 100%; margin: 18px 0;"></div>

      <!-- LÍNEA SÓLIDA NEGRA TOTAL A ANCHO COMPLETO -->
      <div style="height: 2.5px; background-color: #000000; width: 100%; margin-bottom: 12px;"></div>

      <!-- TOTAL -->
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 20px; font-weight: 800; color: #000000; letter-spacing: 0.02em;">
          TOTAL
        </span>
        <span style="font-size: 20px; font-weight: 800; color: #000000;">
          ${currencySymbol} ${Number(order.amount).toFixed(2)} ${currency}
        </span>
      </div>
    </div>
  `;
}

/**
 * Descarga comanda en formato A4
 */
export async function downloadComandaA4(order: Order, settings?: StoreSettings): Promise<void> {
  const htmlContent = generateComandaA4Html(order, settings);

  const tempDiv = document.createElement('div');
  tempDiv.style.position = 'fixed';
  tempDiv.style.left = '-9999px';
  tempDiv.style.top = '0';
  tempDiv.style.width = '760px';
  tempDiv.style.background = '#ffffff';
  tempDiv.innerHTML = htmlContent;
  document.body.appendChild(tempDiv);

  try {
    const targetElement = tempDiv.firstElementChild as HTMLElement;
    const canvas = await html2canvas(targetElement || tempDiv, {
      scale: 2.5,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

    pdf.addImage(imgData, 'PNG', 0, 8, pdfWidth, pdfHeight);
    pdf.save(`Comanda_A4_${order.id}.pdf`);
  } catch (err) {
    console.error('Error generando comanda A4:', err);
    printDirectHtml(htmlContent, `Comanda A4 ${order.id}`);
  } finally {
    if (document.body.contains(tempDiv)) {
      document.body.removeChild(tempDiv);
    }
  }
}

function printDirectHtml(htmlContent: string, title: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>
          @page { size: auto; margin: 4mm; }
          body { margin: 0; padding: 0; background: #fff; }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.focus();
              window.print();
            }, 300);
          };
        </script>
      </body>
    </html>
  `);
  doc.close();

  setTimeout(() => {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
  }, 60000);
}
