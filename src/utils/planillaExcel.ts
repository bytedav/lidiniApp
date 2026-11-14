import type { CellValue } from 'exceljs';
import { Product } from '../types';

const TABLE_HEADERS = [
  'ID',
  'Nombre',
  'Categoría',
  'Precio',
  'Precio anterior',
  'Stock',
  'Gestionar stock',
  'Disponibilidad',
];

function extractExcelCellText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (value instanceof Date) return value.toISOString();

  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('').trim();
    }
    if ('result' in value) {
      return extractExcelCellText(value.result as CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.hyperlink.trim();
    }
  }

  return String(value).trim();
}

export async function generateProductsPlanillaXlsx(
  products: Product[],
  storeSlug?: string
): Promise<Blob> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LIDINI';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('Productos', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Fila 1: Banner principal de marca
  sheet.mergeCells('A1:H1');
  const titleCell = sheet.getCell('A1');
  const slugLabel = storeSlug?.trim() ? `  •  @${storeSlug.trim()}` : '';
  titleCell.value = `PLANILLA DE ACTUALIZACIÓN MASIVA DE PRODUCTOS${slugLabel}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B4D3E' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  titleCell.border = {
    top: { style: 'medium', color: { argb: 'FF0F3328' } },
    left: { style: 'medium', color: { argb: 'FF0F3328' } },
    right: { style: 'medium', color: { argb: 'FF0F3328' } },
    bottom: { style: 'thin', color: { argb: 'FF0F3328' } },
  };
  sheet.getRow(1).height = 30;

  // Fila 2: Franja de instrucciones rápidas para el cliente
  sheet.mergeCells('A2:H2');
  const infoCell = sheet.getCell('A2');
  infoCell.value =
    'Instrucciones: Edite Nombre, Categoría, Precio, Precio anterior, Stock, Gestionar stock (Sí/No) y Disponibilidad (Disponible/No disponible). No modifique la columna ID. Deje Precio anterior vacío para quitar oferta.';
  infoCell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E4638' } };
  infoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F3EE' } };
  infoCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  infoCell.border = {
    top: { style: 'thin', color: { argb: 'FFB8D5C8' } },
    left: { style: 'medium', color: { argb: 'FF0F3328' } },
    right: { style: 'medium', color: { argb: 'FF0F3328' } },
    bottom: { style: 'medium', color: { argb: 'FF1B4D3E' } },
  };
  sheet.getRow(2).height = 30;

  // Fila 3: Separador visual limpio
  sheet.getRow(3).height = 8;

  // Fila 4: Encabezados de tabla
  const headerRow = sheet.getRow(4);
  headerRow.height = 28;
  TABLE_HEADERS.forEach((label, idx) => {
    const colNum = idx + 1;
    const cell = headerRow.getCell(colNum);
    cell.value = label;
    const isIdCol = colNum === 1;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isIdCol ? 'FF334155' : 'FF1B4D3E' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNum === 2 || colNum === 3 ? 'left' : 'center',
      indent: colNum === 2 || colNum === 3 ? 1 : 0,
      wrapText: true,
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F3328' } },
      bottom: { style: 'medium', color: { argb: 'FF0F3328' } },
      left: { style: colNum === 1 ? 'medium' : 'thin', color: { argb: colNum === 1 ? 'FF0F3328' : 'FF2D6A57' } },
      right: { style: colNum === TABLE_HEADERS.length ? 'medium' : 'thin', color: { argb: colNum === TABLE_HEADERS.length ? 'FF0F3328' : 'FF2D6A57' } },
    };
    if (isIdCol) {
      cell.note = 'Identificador interno del producto. No modificar esta columna.';
    }
  });

  // Cálculo de anchos óptimos de columna según contenido
  const colLengths = TABLE_HEADERS.map((h) => h.length + 4);

  const startDataRow = 5;
  products.forEach((p, rowIdx) => {
    const excelRowNum = startDataRow + rowIdx;
    const row = sheet.getRow(excelRowNum);
    row.height = 24;

    const isEven = rowIdx % 2 === 1;
    const isLastRow = rowIdx === products.length - 1;
    const isPromo = p.productType === 'Promocional:' && p.previousPrice != null && p.previousPrice > 0;
    const manageStockLabel = p.manageStock ? 'Sí' : 'No';
    const availabilityLabel = p.isAvailable !== false ? 'Disponible' : 'No disponible';

    const values: (string | number | null)[] = [
      p.id,
      p.name || '',
      p.category || 'General',
      Number.isFinite(Number(p.price)) ? Number(p.price) : 0,
      isPromo ? Number(p.previousPrice) : null,
      p.manageStock ? (p.stockQuantity ?? 0) : null,
      manageStockLabel,
      availabilityLabel,
    ];

    values.forEach((val, colIdx) => {
      const colNum = colIdx + 1;
      const cell = row.getCell(colNum);
      cell.value = val;

      const textLen = val !== null && val !== undefined ? String(val).length : 0;
      if (textLen + 4 > colLengths[colIdx]) {
        colLengths[colIdx] = textLen + 4;
      }

      // Colores y tipografía por tipo de columna
      let fgColor = isEven ? 'FFF6FAF8' : 'FFFFFFFF';
      let fontColor = 'FF0F172A';
      let bold = false;
      let italic = false;

      if (colNum === 1) {
        // ID (solo lectura visual)
        fgColor = isEven ? 'FFE2E8F0' : 'FFF1F5F9';
        fontColor = 'FF64748B';
      } else if (colNum === 2) {
        bold = true;
      } else if (colNum === 4) {
        bold = true;
      } else if (colNum === 5) {
        fontColor = 'FF475569';
      } else if (colNum === 7) {
        // Gestionar stock
        if (manageStockLabel === 'Sí') {
          fgColor = 'FFE0F2FE';
          fontColor = 'FF075985';
          bold = true;
        } else {
          fgColor = isEven ? 'FFF1F5F9' : 'FFF8FAFC';
          fontColor = 'FF64748B';
        }
      } else if (colNum === 8) {
        // Disponibilidad
        if (availabilityLabel === 'Disponible') {
          fgColor = 'FFDCFCE7';
          fontColor = 'FF166534';
          bold = true;
        } else {
          fgColor = 'FFFFE4E6';
          fontColor = 'FF9F1239';
          bold = true;
        }
      }

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: fgColor },
      };
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold,
        italic,
        color: { argb: fontColor },
      };

      // Alineación y formato numérico
      if (colNum === 4 || colNum === 5) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNum === 6) {
        cell.numFmt = '0';
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNum === 7 || colNum === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      }

      // Cuadrícula y bordes definidos en todas las celdas
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: isLastRow ? 'medium' : 'thin', color: { argb: isLastRow ? 'FF1B4D3E' : 'FFCBD5E1' } },
        left: { style: colNum === 1 ? 'medium' : 'thin', color: { argb: colNum === 1 ? 'FF1B4D3E' : 'FFCBD5E1' } },
        right: { style: colNum === TABLE_HEADERS.length ? 'medium' : 'thin', color: { argb: colNum === TABLE_HEADERS.length ? 'FF1B4D3E' : 'FFCBD5E1' } },
      };

      // Listas desplegables en Excel para evitar errores de tipeo
      if (colNum === 7) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: false,
          formulae: ['"Sí,No"'],
          showErrorMessage: true,
          errorTitle: 'Valor inválido',
          error: 'Selecciona "Sí" o "No" de la lista.',
        };
      } else if (colNum === 8) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: false,
          formulae: ['"Disponible,No disponible"'],
          showErrorMessage: true,
          errorTitle: 'Valor inválido',
          error: 'Selecciona "Disponible" o "No disponible" de la lista.',
        };
      }
    });
  });

  // Aplicar anchos finales balanceados
  const minWidths = [22, 28, 18, 14, 16, 12, 18, 20];
  const maxWidths = [36, 48, 30, 18, 20, 15, 20, 22];
  TABLE_HEADERS.forEach((_, idx) => {
    const computed = Math.min(maxWidths[idx], Math.max(minWidths[idx], colLengths[idx]));
    sheet.getColumn(idx + 1).width = computed;
  });

  // Filtros en encabezados y formato condicional dinámico al editar en Excel
  if (products.length > 0) {
    const lastRow = startDataRow + products.length - 1;
    sheet.autoFilter = {
      from: 'A4',
      to: `H${lastRow}`,
    };

    sheet.addConditionalFormatting({
      ref: `H${startDataRow}:H${lastRow}`,
      rules: [
        {
          type: 'cellIs',
          operator: 'equal',
          formulae: ['"Disponible"'],
          priority: 1,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
            font: { bold: true, color: { argb: 'FF166534' } },
          },
        },
        {
          type: 'cellIs',
          operator: 'equal',
          formulae: ['"No disponible"'],
          priority: 2,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFE4E6' } },
            font: { bold: true, color: { argb: 'FF9F1239' } },
          },
        },
      ],
    });

    sheet.addConditionalFormatting({
      ref: `G${startDataRow}:G${lastRow}`,
      rules: [
        {
          type: 'cellIs',
          operator: 'equal',
          formulae: ['"Sí"'],
          priority: 3,
          style: {
            fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFE0F2FE' } },
            font: { bold: true, color: { argb: 'FF075985' } },
          },
        },
      ],
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function parseProductsPlanillaXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const maxRow = sheet.rowCount || 0;
  const maxCol = Math.max(sheet.columnCount || 0, TABLE_HEADERS.length);
  const rawRows: string[][] = [];

  for (let r = 1; r <= maxRow; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    let hasValue = false;
    for (let c = 1; c <= maxCol; c++) {
      const text = extractExcelCellText(row.getCell(c).value);
      if (text) hasValue = true;
      cells.push(text);
    }
    if (hasValue) {
      rawRows.push(cells);
    }
  }

  if (rawRows.length === 0) return [];

  // Localizar automáticamente la fila de encabezados (saltando banner e instrucciones superiores)
  const normalizeHeader = (s: string) =>
    s.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const headerRowIdx = rawRows.findIndex((row) => {
    const norm = row.map(normalizeHeader);
    const hasId = norm.includes('id');
    const hasName = norm.some((h) => h === 'nombre' || h === 'name' || h === 'titulo');
    const hasPrice = norm.some((h) => h === 'precio' || h === 'price');
    return (hasId && (hasName || hasPrice)) || (hasName && hasPrice);
  });

  if (headerRowIdx === -1) {
    return rawRows;
  }

  return rawRows.slice(headerRowIdx);
}
