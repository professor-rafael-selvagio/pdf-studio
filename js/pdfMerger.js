const DEFAULT_FILENAME = 'pdfs-unidos.pdf';
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;

/**
 * Inspeciona um buffer PDF e retorna contagem de páginas ou motivo de falha.
 * @param {ArrayBuffer | Uint8Array} arrayBuffer
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<{ pageCount: number, encrypted: boolean, error: string | null }>}
 */
export async function inspectPdf(arrayBuffer, PDFLib) {
  if (!PDFLib?.PDFDocument) {
    return {
      pageCount: 0,
      encrypted: false,
      error: 'Biblioteca PDF não carregada.',
    };
  }

  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    return {
      pageCount: 0,
      encrypted: false,
      error: 'O arquivo está vazio.',
    };
  }

  try {
    const doc = await PDFLib.PDFDocument.load(arrayBuffer, {
      ignoreEncryption: true,
    });

    if (doc.isEncrypted) {
      return {
        pageCount: 0,
        encrypted: true,
        error: 'Arquivo protegido por senha. Remova a senha antes de juntar.',
      };
    }

    const pageCount = doc.getPageCount();
    if (pageCount <= 0) {
      return {
        pageCount: 0,
        encrypted: false,
        error: 'O PDF não possui páginas válidas.',
      };
    }

    return {
      pageCount,
      encrypted: false,
      error: null,
    };
  } catch {
    return {
      pageCount: 0,
      encrypted: false,
      error: 'Arquivo PDF inválido ou corrompido.',
    };
  }
}

/**
 * Une uma lista ordenada de PDFs em um único documento PDF.
 * @param {Array<{ name: string, bytes: ArrayBuffer | Uint8Array }>} items
 * @param {typeof import('pdf-lib')} PDFLib
 * @returns {Promise<Uint8Array>}
 */
export async function mergePdfs(items, PDFLib) {
  if (!PDFLib?.PDFDocument) {
    throw new Error('Biblioteca PDF não carregada.');
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Adicione pelo menos um arquivo PDF para juntar.');
  }

  const mergedPdf = await PDFLib.PDFDocument.create();

  for (const item of items) {
    const label = item?.name || 'arquivo';
    if (!item?.bytes || item.bytes.byteLength === 0) {
      throw new Error(`O arquivo "${label}" está vazio ou inválido.`);
    }

    let sourceDoc;
    try {
      sourceDoc = await PDFLib.PDFDocument.load(item.bytes);
    } catch (err) {
      const message = String(err?.message || '').toLowerCase();
      if (message.includes('encrypt') || message.includes('password')) {
        throw new Error(`O arquivo "${label}" está protegido por senha.`);
      }
      throw new Error(`Não foi possível processar o arquivo "${label}".`);
    }

    const indices = sourceDoc.getPageIndices();
    const copiedPages = await mergedPdf.copyPages(sourceDoc, indices);
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  return mergedPdf.save();
}

/**
 * Sanitiza o nome do arquivo de saída e garante a extensão .pdf.
 * @param {string} name
 * @returns {string}
 */
export function sanitizeOutputFilename(name) {
  if (typeof name !== 'string') {
    return DEFAULT_FILENAME;
  }

  const cleaned = name
    .replace(INVALID_FILENAME_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');

  if (!cleaned) {
    return DEFAULT_FILENAME;
  }

  const withoutExt = cleaned.replace(/\.pdf$/i, '').trim().replace(/\.+$/, '');
  if (!withoutExt) {
    return DEFAULT_FILENAME;
  }

  return `${withoutExt}.pdf`;
}

/**
 * Reordena um item de uma lista de forma imutável.
 * @template T
 * @param {T[]} list
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {T[]}
 */
export function reorderItems(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) {
    return [];
  }

  const copy = [...list];
  const isValidIndex = (idx) =>
    Number.isInteger(idx) && idx >= 0 && idx < copy.length;

  if (!isValidIndex(fromIndex) || !isValidIndex(toIndex) || fromIndex === toIndex) {
    return copy;
  }

  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
