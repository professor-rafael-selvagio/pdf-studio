const MM_TO_PT = 72 / 25.4;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const LETTER_WIDTH = 612;
const LETTER_HEIGHT = 792;

const WINANSI_REPLACEMENTS = new Map([
  ['\u2022', '-'], // •
  ['\u25E6', '-'], // ◦
  ['\u25AA', '-'], // ▪
  ['\u2023', '-'], // ‣
  ['\u2192', '->'], // →
  ['\u2190', '<-'], // ←
  ['\u2194', '<->'], // ↔
  ['\u21D2', '=>'], // ⇒
  ['\u2018', "'"], // ‘
  ['\u2019', "'"], // ’
  ['\u201A', ','], // ‚
  ['\u201C', '"'], // “
  ['\u201D', '"'], // ”
  ['\u201E', '"'], // „
  ['\u2013', '-'], // –
  ['\u2014', '--'], // —
  ['\u2026', '...'], // …
  ['\u00A0', ' '], // NBSP
  ['\u20AC', 'EUR'], // €
  ['\u2122', '(TM)'], // ™
  ['\t', '  '],
]);

function assertPdfLib(PDFLib) {
  if (!PDFLib?.PDFDocument) {
    throw new Error('Biblioteca PDF não carregada.');
  }
}

function assertBytes(bytes, label = 'arquivo PDF') {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error(`O ${label} está vazio ou inválido.`);
  }
}

function parseHexColor(hex, PDFLib) {
  const clean = String(hex || '#888888').trim().replace(/^#/, '');
  let r = 0.53;
  let g = 0.53;
  let b = 0.53;

  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
  } else if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
  }

  return PDFLib.rgb(r, g, b);
}

/**
 * Sanitiza texto para o encoding WinAnsi, preservando acentos PT-BR
 * e substituindo ou removendo caracteres não suportados.
 * @param {string} text
 * @returns {string}
 */
export function sanitizeWinAnsi(text) {
  if (text === null || text === undefined) {
    return '';
  }

  const normalized = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let result = '';

  for (const ch of normalized) {
    if (WINANSI_REPLACEMENTS.has(ch)) {
      result += WINANSI_REPLACEMENTS.get(ch);
      continue;
    }

    const code = ch.codePointAt(0);
    if (code === 0x0a) {
      result += '\n';
    } else if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      result += ch;
    }
    // Caracteres fora do WinAnsi (emojis, símbolos > 0xFF, controles) são removidos.
  }

  return result;
}

/**
 * Converte uma string de intervalos de páginas (1-based) em índices 0-based ordenados.
 * Ex: "1-3, 5, 8-10" -> [0, 1, 2, 4, 7, 8, 9]
 * @param {string} rangeStr
 * @param {number} totalPages
 * @returns {number[]}
 */
export function parsePageRanges(rangeStr, totalPages) {
  if (!Number.isInteger(totalPages) || totalPages <= 0) {
    throw new Error('Total de páginas inválido.');
  }

  if (typeof rangeStr !== 'string' || !rangeStr.trim()) {
    throw new Error('Informe pelo menos uma página ou intervalo (ex: 1-3, 5).');
  }

  const parts = rangeStr.split(',');
  const indices = new Set();

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) {
      throw new Error('Intervalo inválido: há vírgulas sobrando ou trechos vazios.');
    }

    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);

      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        throw new Error(`Intervalo fora do limite (1 a ${totalPages}): "${part}".`);
      }
      if (start > end) {
        throw new Error(`Intervalo invertido: "${part}". O início deve ser menor ou igual ao fim.`);
      }

      for (let p = start; p <= end; p += 1) {
        indices.add(p - 1);
      }
      continue;
    }

    if (/^\d+$/.test(part)) {
      const pageNum = Number(part);
      if (pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Página fora do limite (1 a ${totalPages}): "${part}".`);
      }
      indices.add(pageNum - 1);
      continue;
    }

    throw new Error(`Intervalo inválido: "${part}". Use números ou intervalos como 1-3, 5.`);
  }

  return Array.from(indices).sort((a, b) => a - b);
}

/**
 * Divide um PDF por intervalos ou em páginas individuais.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ mode: 'ranges' | 'each', ranges?: string, outputName?: string }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<{ files: Array<{ name: string, bytes: Uint8Array }> }>}
 */
export async function splitPdf(bytes, options, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const mode = options?.mode;
  if (mode !== 'ranges' && mode !== 'each') {
    throw new Error('Modo de divisão inválido. Use "ranges" ou "each".');
  }

  const sourceDoc = await PDFLib.PDFDocument.load(bytes);
  const totalPages = sourceDoc.getPageCount();

  if (mode === 'ranges') {
    const indices = parsePageRanges(options?.ranges, totalPages);
    const outDoc = await PDFLib.PDFDocument.create();
    const copied = await outDoc.copyPages(sourceDoc, indices);
    for (const page of copied) {
      outDoc.addPage(page);
    }
    const outBytes = await outDoc.save();
    return {
      files: [
        {
          name: options?.outputName || 'paginas-selecionadas.pdf',
          bytes: outBytes,
        },
      ],
    };
  }

  const files = [];
  for (let i = 0; i < totalPages; i += 1) {
    const outDoc = await PDFLib.PDFDocument.create();
    const [copiedPage] = await outDoc.copyPages(sourceDoc, [i]);
    outDoc.addPage(copiedPage);
    const outBytes = await outDoc.save();
    const padded = String(i + 1).padStart(3, '0');
    files.push({
      name: `pagina-${padded}.pdf`,
      bytes: outBytes,
    });
  }

  return { files };
}

/**
 * Reorganiza, remove e rotaciona páginas de um PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {Array<{ sourceIndex: number, rotationDelta?: number }>} pageOps
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function organizePdf(bytes, pageOps, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  if (!Array.isArray(pageOps) || pageOps.length === 0) {
    throw new Error('Selecione pelo menos uma página para gerar o PDF.');
  }

  const sourceDoc = await PDFLib.PDFDocument.load(bytes);
  const totalPages = sourceDoc.getPageCount();

  for (const op of pageOps) {
    if (!Number.isInteger(op?.sourceIndex) || op.sourceIndex < 0 || op.sourceIndex >= totalPages) {
      throw new Error(`Índice de página inválido: ${op?.sourceIndex}.`);
    }
  }

  const outDoc = await PDFLib.PDFDocument.create();
  const indices = pageOps.map((op) => op.sourceIndex);
  const copiedPages = await outDoc.copyPages(sourceDoc, indices);

  for (let i = 0; i < copiedPages.length; i += 1) {
    const page = copiedPages[i];
    const delta = Number(pageOps[i].rotationDelta || 0);
    if (delta !== 0) {
      const origAngle = page.getRotation().angle || 0;
      const nextAngle = (((origAngle + delta) % 360) + 360) % 360;
      page.setRotation(PDFLib.degrees(nextAngle));
    }
    outDoc.addPage(page);
  }

  return outDoc.save();
}

/**
 * Converte uma lista de imagens PNG/JPEG em um único PDF.
 * @param {Array<{ bytes: Uint8Array, mimeType: 'image/png' | 'image/jpeg' }>} imageItems
 * @param {{ pageSize?: 'a4' | 'letter' | 'fit', orientation?: 'portrait' | 'landscape', marginMm?: number }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function imagesToPdf(imageItems, options, PDFLib) {
  assertPdfLib(PDFLib);

  if (!Array.isArray(imageItems) || imageItems.length === 0) {
    throw new Error('Adicione pelo menos uma imagem para converter.');
  }

  const {
    pageSize = 'a4',
    orientation = 'portrait',
    marginMm = 10,
  } = options || {};

  const marginPt = Math.max(0, Number(marginMm) || 0) * MM_TO_PT;
  const doc = await PDFLib.PDFDocument.create();

  for (const item of imageItems) {
    assertBytes(item?.bytes, 'arquivo de imagem');

    let embedded;
    if (item.mimeType === 'image/png') {
      embedded = await doc.embedPng(item.bytes);
    } else if (item.mimeType === 'image/jpeg' || item.mimeType === 'image/jpg') {
      embedded = await doc.embedJpg(item.bytes);
    } else {
      throw new Error(`Formato de imagem não suportado: "${item?.mimeType || 'desconhecido'}".`);
    }

    const imgW = embedded.width;
    const imgH = embedded.height;

    if (pageSize === 'fit') {
      const pageW = imgW + marginPt * 2;
      const pageH = imgH + marginPt * 2;
      const page = doc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: marginPt,
        y: marginPt,
        width: imgW,
        height: imgH,
      });
      continue;
    }

    const baseW = pageSize === 'letter' ? LETTER_WIDTH : A4_WIDTH;
    const baseH = pageSize === 'letter' ? LETTER_HEIGHT : A4_HEIGHT;
    const [pageW, pageH] = orientation === 'landscape' ? [baseH, baseW] : [baseW, baseH];

    const availW = Math.max(1, pageW - marginPt * 2);
    const availH = Math.max(1, pageH - marginPt * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    const page = doc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save();
}

function wrapTextToWidth(text, font, size, maxWidth) {
  if (!text) {
    return [''];
  }

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [''];
  }

  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      current = '';
    }

    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      continue;
    }

    // Quebra palavra muito longa por caractere
    let chunk = '';
    for (const ch of word) {
      const nextChunk = chunk + ch;
      if (font.widthOfTextAtSize(nextChunk, size) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = nextChunk;
      }
    }
    current = chunk;
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

/**
 * Converte texto simples ou Markdown básico (#, ##, -, *) em PDF A4 paginado.
 * @param {string} text
 * @param {{ title?: string, fontSize?: number }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function textMarkdownToPdf(text, options, PDFLib) {
  assertPdfLib(PDFLib);

  const { title = '', fontSize = 11 } = options || {};
  const baseSize = Math.max(8, Math.min(24, Number(fontSize) || 11));
  const margin = 50;
  const usableWidth = A4_WIDTH - margin * 2;

  const doc = await PDFLib.PDFDocument.create();
  const regularFont = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);

  const sanitizedTitle = sanitizeWinAnsi(title).trim();
  if (sanitizedTitle) {
    doc.setTitle(sanitizedTitle);
  }

  const rawText = sanitizeWinAnsi(text || '');
  const sourceLines = rawText.split('\n');

  /** @type {Array<{ text: string, font: any, size: number, indent: number, spaceBefore: number, spaceAfter: number }>} */
  const blocks = [];

  if (sanitizedTitle) {
    blocks.push({
      text: sanitizedTitle,
      font: boldFont,
      size: baseSize + 8,
      indent: 0,
      spaceBefore: 0,
      spaceAfter: 10,
    });
  }

  for (const line of sourceLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push({
        text: '',
        font: regularFont,
        size: baseSize,
        indent: 0,
        spaceBefore: 0,
        spaceAfter: baseSize * 0.6,
      });
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push({
        text: trimmed.slice(3).trim(),
        font: boldFont,
        size: baseSize + 3,
        indent: 0,
        spaceBefore: 6,
        spaceAfter: 4,
      });
    } else if (trimmed.startsWith('# ')) {
      blocks.push({
        text: trimmed.slice(2).trim(),
        font: boldFont,
        size: baseSize + 6,
        indent: 0,
        spaceBefore: 8,
        spaceAfter: 6,
      });
    } else if (/^[-*]\s+/.test(trimmed)) {
      blocks.push({
        text: `- ${trimmed.replace(/^[-*]\s+/, '')}`,
        font: regularFont,
        size: baseSize,
        indent: 14,
        spaceBefore: 0,
        spaceAfter: 3,
      });
    } else {
      blocks.push({
        text: trimmed,
        font: regularFont,
        size: baseSize,
        indent: 0,
        spaceBefore: 0,
        spaceAfter: 4,
      });
    }
  }

  let page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - margin;

  const ensureSpace = (neededHeight) => {
    if (y - neededHeight < margin) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - margin;
    }
  };

  for (const block of blocks) {
    if (!block.text) {
      y -= block.spaceAfter;
      continue;
    }

    y -= block.spaceBefore;
    const lineHeight = block.size * 1.4;
    const wrapped = wrapTextToWidth(
      block.text,
      block.font,
      block.size,
      usableWidth - block.indent
    );

    for (const lineText of wrapped) {
      ensureSpace(lineHeight);
      y -= lineHeight;
      page.drawText(lineText, {
        x: margin + block.indent,
        y,
        size: block.size,
        font: block.font,
        color: PDFLib.rgb(0.1, 0.1, 0.12),
      });
    }

    y -= block.spaceAfter;
  }

  return doc.save();
}

/**
 * Adiciona marca d'água centralizada em todas as páginas do PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ text: string, fontSize?: number, opacity?: number, angle?: number, colorHex?: string }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function addWatermark(bytes, options, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const sanitizedText = sanitizeWinAnsi(options?.text || '').trim();
  if (!sanitizedText) {
    throw new Error('Informe o texto da marca d\'água.');
  }

  const fontSize = Math.max(8, Number(options?.fontSize) || 48);
  const opacity = Math.min(1, Math.max(0.05, Number(options?.opacity ?? 0.25)));
  const angle = Number(options?.angle ?? 45);
  const color = parseHexColor(options?.colorHex, PDFLib);

  const doc = await PDFLib.PDFDocument.load(bytes);
  const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const rad = (angle * Math.PI) / 180;

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(sanitizedText, fontSize);
    const textHeight = font.heightAtSize(fontSize);

    const cx = width / 2;
    const cy = height / 2;
    const x = cx - (textWidth / 2) * Math.cos(rad) + (textHeight / 2) * Math.sin(rad);
    const y = cy - (textWidth / 2) * Math.sin(rad) - (textHeight / 2) * Math.cos(rad);

    page.drawText(sanitizedText, {
      x,
      y,
      size: fontSize,
      font,
      color,
      opacity,
      rotate: PDFLib.degrees(angle),
    });
  }

  return doc.save();
}

/**
 * Adiciona numeração de páginas, cabeçalho e rodapé ao PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ showPageNumbers?: boolean, format?: 'slash' | 'pt' | 'number', position?: 'bottom-center' | 'bottom-right' | 'top-right' | 'top-center', headerText?: string, footerText?: string }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function addPageNumbersAndHeaderFooter(bytes, options, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const {
    showPageNumbers = true,
    format = 'slash',
    position = 'bottom-center',
    headerText = '',
    footerText = '',
  } = options || {};

  const doc = await PDFLib.PDFDocument.load(bytes);
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const fontSize = 10;
  const margin = 24;
  const color = PDFLib.rgb(0.32, 0.34, 0.38);

  const cleanHeader = sanitizeWinAnsi(headerText).trim();
  const cleanFooter = sanitizeWinAnsi(footerText).trim();

  for (let i = 0; i < total; i += 1) {
    const page = pages[i];
    const pageNum = i + 1;
    const { width, height } = page.getSize();

    if (cleanHeader) {
      page.drawText(cleanHeader, {
        x: margin,
        y: height - margin,
        size: fontSize,
        font,
        color,
      });
    }

    if (cleanFooter) {
      page.drawText(cleanFooter, {
        x: margin,
        y: 18,
        size: fontSize,
        font,
        color,
      });
    }

    if (showPageNumbers) {
      let label;
      if (format === 'pt') {
        label = `Página ${pageNum} de ${total}`;
      } else if (format === 'number') {
        label = String(pageNum);
      } else {
        label = `${pageNum} / ${total}`;
      }

      const labelWidth = font.widthOfTextAtSize(label, fontSize);
      let x = (width - labelWidth) / 2;
      let y = 18;

      if (position === 'bottom-right') {
        x = Math.max(margin, width - margin - labelWidth);
        y = 18;
      } else if (position === 'top-right') {
        x = Math.max(margin, width - margin - labelWidth);
        y = height - margin;
      } else if (position === 'top-center') {
        x = (width - labelWidth) / 2;
        y = height - margin;
      }

      page.drawText(label, {
        x,
        y,
        size: fontSize,
        font,
        color,
      });
    }
  }

  return doc.save();
}

/**
 * Insere uma assinatura PNG em uma ou todas as páginas do PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ signaturePngBytes: Uint8Array, pageNumber: number | 'all', position: 'bottom-right' | 'bottom-left' | 'bottom-center' | 'center' | 'custom', xPercent?: number, yPercent?: number, widthPt?: number }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function signPdf(bytes, options, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);
  assertBytes(options?.signaturePngBytes, 'arquivo de assinatura PNG');

  const doc = await PDFLib.PDFDocument.load(bytes);
  const totalPages = doc.getPageCount();
  const pageNumber = options?.pageNumber ?? 1;

  let targetIndices;
  if (pageNumber === 'all') {
    targetIndices = doc.getPageIndices();
  } else if (Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= totalPages) {
    targetIndices = [pageNumber - 1];
  } else {
    throw new Error(`Página de destino inválida (1 a ${totalPages}).`);
  }

  const pngImage = await doc.embedPng(options.signaturePngBytes);
  const drawW = Math.max(10, Number(options?.widthPt) || 140);
  const drawH = drawW * (pngImage.height / pngImage.width);
  const margin = 32;
  const position = options?.position || 'bottom-right';
  const pages = doc.getPages();

  for (const idx of targetIndices) {
    const page = pages[idx];
    const { width, height } = page.getSize();

    let x = width - drawW - margin;
    let y = margin;

    if (position === 'bottom-left') {
      x = margin;
      y = margin;
    } else if (position === 'bottom-center') {
      x = (width - drawW) / 2;
      y = margin;
    } else if (position === 'center') {
      x = (width - drawW) / 2;
      y = (height - drawH) / 2;
    } else if (position === 'custom') {
      const xp = Math.min(100, Math.max(0, Number(options?.xPercent ?? 50))) / 100;
      const yp = Math.min(100, Math.max(0, Number(options?.yPercent ?? 50))) / 100;
      x = xp * Math.max(0, width - drawW);
      y = yp * Math.max(0, height - drawH);
    }

    page.drawImage(pngImage, {
      x,
      y,
      width: drawW,
      height: drawH,
    });
  }

  return doc.save();
}

/**
 * Lê os metadados principais de um documento PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<{ title: string, author: string, subject: string, keywords: string, creator: string, producer: string }>}
 */
export async function readMetadata(bytes, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  return {
    title: doc.getTitle() || '',
    author: doc.getAuthor() || '',
    subject: doc.getSubject() || '',
    keywords: doc.getKeywords() || '',
    creator: doc.getCreator() || '',
    producer: doc.getProducer() || '',
  };
}

/**
 * Atualiza os metadados de um documento PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ title?: string, author?: string, subject?: string, keywords?: string, creator?: string }} metadata
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function updateMetadata(bytes, metadata, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  const data = metadata || {};

  if ('title' in data) {
    doc.setTitle(sanitizeWinAnsi(data.title ?? ''));
  }
  if ('author' in data) {
    doc.setAuthor(sanitizeWinAnsi(data.author ?? ''));
  }
  if ('subject' in data) {
    doc.setSubject(sanitizeWinAnsi(data.subject ?? ''));
  }
  if ('creator' in data) {
    doc.setCreator(sanitizeWinAnsi(data.creator ?? ''));
  }
  if ('keywords' in data) {
    const rawKeywords = sanitizeWinAnsi(data.keywords ?? '').trim();
    const list = rawKeywords
      ? rawKeywords.split(',').map((k) => k.trim()).filter(Boolean)
      : [];
    doc.setKeywords(list);
  }

  return doc.save();
}

/**
 * Corta (ajusta CropBox e MediaBox) as páginas do PDF com margens em milímetros.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ topMm?: number, rightMm?: number, bottomMm?: number, leftMm?: number, ranges?: string }} options
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function cropPdf(bytes, options, PDFLib) {
  assertPdfLib(PDFLib);
  assertBytes(bytes);

  const topPt = Math.max(0, Number(options?.topMm || 0)) * MM_TO_PT;
  const rightPt = Math.max(0, Number(options?.rightMm || 0)) * MM_TO_PT;
  const bottomPt = Math.max(0, Number(options?.bottomMm || 0)) * MM_TO_PT;
  const leftPt = Math.max(0, Number(options?.leftMm || 0)) * MM_TO_PT;

  const doc = await PDFLib.PDFDocument.load(bytes);
  const pages = doc.getPages();
  const totalPages = pages.length;

  const targetIndices =
    options?.ranges && String(options.ranges).trim()
      ? parsePageRanges(options.ranges, totalPages)
      : doc.getPageIndices();

  for (const idx of targetIndices) {
    const page = pages[idx];
    const box = page.getCropBox() || page.getMediaBox();
    const newX = box.x + leftPt;
    const newY = box.y + bottomPt;
    const newW = box.width - leftPt - rightPt;
    const newH = box.height - topPt - bottomPt;

    if (newW <= 1 || newH <= 1) {
      throw new Error('As margens de corte são grandes demais para o tamanho da página.');
    }

    page.setCropBox(newX, newY, newW, newH);
    page.setMediaBox(newX, newY, newW, newH);
  }

  return doc.save();
}

/**
 * Reconstrói um PDF a partir de páginas rasterizadas em JPEG.
 * @param {Array<{ bytes: Uint8Array, widthPt: number, heightPt: number }>} jpegPages
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function rebuildPdfFromImages(jpegPages, PDFLib) {
  assertPdfLib(PDFLib);

  if (!Array.isArray(jpegPages) || jpegPages.length === 0) {
    throw new Error('Nenhuma página de imagem fornecida para reconstruir o PDF.');
  }

  const doc = await PDFLib.PDFDocument.create();

  for (const item of jpegPages) {
    assertBytes(item?.bytes, 'imagem JPEG');
    if (!Number.isFinite(item?.widthPt) || item.widthPt <= 0 || !Number.isFinite(item?.heightPt) || item.heightPt <= 0) {
      throw new Error('Dimensões de página inválidas para reconstrução do PDF.');
    }

    const jpg = await doc.embedJpg(item.bytes);
    const page = doc.addPage([item.widthPt, item.heightPt]);
    page.drawImage(jpg, {
      x: 0,
      y: 0,
      width: item.widthPt,
      height: item.heightPt,
    });
  }

  return doc.save();
}
