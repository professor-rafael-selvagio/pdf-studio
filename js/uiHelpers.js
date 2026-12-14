const activePreviewUrls = new Set();
let previewModalInitialized = false;

/**
 * Formata uma quantidade de bytes em unidade legível (B, KB, MB, GB).
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) {
    return `${bytes || 0} B`;
  }
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2).replace('.', ',')} ${units[unitIndex]}`;
}

/**
 * Retorna contagem com substantivo singular ou plural.
 * @param {number} count
 * @param {string} singular
 * @param {string} plural
 * @returns {string}
 */
export function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Atualiza o banner de status (#status-banner) na interface.
 * @param {string} message
 * @param {'info' | 'success' | 'error'} type
 */
export function setStatus(message, type = 'info') {
  const statusBanner = document.getElementById('status-banner');
  if (!statusBanner) {
    return;
  }

  if (!message) {
    statusBanner.hidden = true;
    statusBanner.textContent = '';
    statusBanner.className = 'status-banner';
    return;
  }

  statusBanner.hidden = false;
  statusBanner.textContent = message;
  statusBanner.className = `status-banner is-${type}`;
}

/**
 * Dispara o download de um buffer no navegador.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {string} filename
 * @param {string} mimeType
 */
export function triggerDownload(bytes, filename, mimeType = 'application/pdf') {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Empacota múltiplos arquivos em um ZIP usando window.JSZip e dispara o download.
 * @param {Array<{ name: string, bytes: Uint8Array | ArrayBuffer | string }>} files
 * @param {string} zipFilename
 * @returns {Promise<void>}
 */
export async function triggerZipDownload(files, zipFilename = 'arquivos.zip') {
  const JSZip = window.JSZip;
  if (!JSZip) {
    throw new Error('Biblioteca JSZip não carregada.');
  }

  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.name, file.bytes);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = zipFilename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Lê um objeto File do navegador como Uint8Array.
 * @param {File} file
 * @returns {Promise<Uint8Array>}
 */
export async function fileToUint8Array(file) {
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Prepara uma imagem para incorporação em PDF (PNG/JPEG direto, outros formatos via canvas para PNG).
 * @param {File} file
 * @returns {Promise<{ bytes: Uint8Array, mimeType: 'image/png' | 'image/jpeg' }>}
 */
export async function prepareImageForPdf(file) {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/png') {
    return { bytes: await fileToUint8Array(file), mimeType: 'image/png' };
  }
  if (type === 'image/jpeg' || type === 'image/jpg') {
    return { bytes: await fileToUint8Array(file), mimeType: 'image/jpeg' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Não foi possível decodificar a imagem "${file.name}".`));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D indisponível para converter imagem.');
    }
    ctx.drawImage(img, 0, 0);

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Falha ao converter "${file.name}" para PNG.`));
        }
      }, 'image/png');
    });

    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    return { bytes, mimeType: 'image/png' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function closePreviewModal() {
  const previewModal = document.getElementById('preview-modal');
  const previewFrame = document.getElementById('preview-frame');
  if (!previewModal || previewModal.hidden) {
    return;
  }
  previewModal.hidden = true;
  if (previewFrame) {
    previewFrame.src = 'about:blank';
  }
  document.body.classList.remove('modal-open');
}

/**
 * Inicializa os eventos do modal de visualização de PDF.
 */
export function initPreviewModal() {
  if (previewModalInitialized) {
    return;
  }

  const previewModal = document.getElementById('preview-modal');
  const previewCloseBtn = document.getElementById('preview-close-btn');
  if (!previewModal || !previewCloseBtn) {
    return;
  }

  previewModalInitialized = true;

  previewCloseBtn.addEventListener('click', closePreviewModal);

  previewModal.addEventListener('click', (event) => {
    if (event.target === previewModal) {
      closePreviewModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !previewModal.hidden) {
      closePreviewModal();
    }
  });

  window.addEventListener('beforeunload', revokeAllPreviewUrls);
}

/**
 * Abre o modal de visualização com os bytes de um PDF.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {string} title
 * @param {string} metaText
 */
export function openPreview(bytes, title = 'Visualização do PDF', metaText = '') {
  initPreviewModal();

  const previewModal = document.getElementById('preview-modal');
  const previewTitle = document.getElementById('preview-title');
  const previewMeta = document.getElementById('preview-meta');
  const previewOpenTab = document.getElementById('preview-open-tab');
  const previewFrame = document.getElementById('preview-frame');

  if (!previewModal || !previewFrame) {
    return;
  }

  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  activePreviewUrls.add(url);

  if (previewTitle) {
    previewTitle.textContent = title;
    previewTitle.title = title;
  }
  if (previewMeta) {
    previewMeta.textContent = metaText;
  }
  if (previewOpenTab) {
    previewOpenTab.href = url;
  }

  previewFrame.src = url;
  previewModal.hidden = false;
  document.body.classList.add('modal-open');

  const previewCloseBtn = document.getElementById('preview-close-btn');
  previewCloseBtn?.focus();
}

/**
 * Revoga todas as Object URLs criadas para visualização.
 */
export function revokeAllPreviewUrls() {
  for (const url of activePreviewUrls) {
    URL.revokeObjectURL(url);
  }
  activePreviewUrls.clear();
}

function getPdfJsCopy(bytes) {
  const pdfjsLib = window.pdfjsLib;
  if (!pdfjsLib?.getDocument) {
    throw new Error('Biblioteca PDF.js não carregada.');
  }
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes.slice(0));
  return { pdfjsLib, data };
}

/**
 * Renderiza miniaturas de todas as páginas de um PDF usando PDF.js.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {number} scale
 * @returns {Promise<Array<{ pageNumber: number, dataUrl: string, width: number, height: number }>>}
 */
export async function renderPdfThumbnails(bytes, scale = 0.35) {
  const { pdfjsLib, data } = getPdfJsCopy(bytes);
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdfDoc = await loadingTask.promise;

  try {
    const thumbnails = [];
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;

      thumbnails.push({
        pageNumber,
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return thumbnails;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Renderiza páginas de um PDF para imagens PNG ou JPEG usando PDF.js.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @param {{ format?: 'png' | 'jpeg', scale?: number, quality?: number }} options
 * @returns {Promise<Array<{ pageNumber: number, name: string, bytes: Uint8Array, dataUrl: string, widthPt: number, heightPt: number }>>}
 */
export async function renderPdfPagesToImages(bytes, options = {}) {
  const { format = 'png', scale = 1.5, quality = 0.92 } = options;
  const isJpeg = format === 'jpeg' || format === 'jpg';
  const mimeType = isJpeg ? 'image/jpeg' : 'image/png';
  const ext = isJpeg ? 'jpg' : 'png';

  const { pdfjsLib, data } = getPdfJsCopy(bytes);
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdfDoc = await loadingTask.promise;

  try {
    const results = [];
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (isJpeg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvasContext: ctx, viewport }).promise;

      const dataUrl = canvas.toDataURL(mimeType, quality);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) {
              resolve(result);
            } else {
              reject(new Error(`Falha ao gerar imagem da página ${pageNumber}.`));
            }
          },
          mimeType,
          quality
        );
      });

      const imgBytes = new Uint8Array(await blob.arrayBuffer());
      const padded = String(pageNumber).padStart(3, '0');

      results.push({
        pageNumber,
        name: `pagina-${padded}.${ext}`,
        bytes: imgBytes,
        dataUrl,
        widthPt: baseViewport.width,
        heightPt: baseViewport.height,
      });
    }
    return results;
  } finally {
    await pdfDoc.destroy();
  }
}

/**
 * Extrai texto página a página de um PDF usando PDF.js.
 * @param {Uint8Array | ArrayBuffer} bytes
 * @returns {Promise<{ pageCount: number, pages: Array<{ pageNumber: number, text: string }>, fullText: string, markdownText: string }>}
 */
export async function extractPdfText(bytes) {
  const { pdfjsLib, data } = getPdfJsCopy(bytes);
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdfDoc = await loadingTask.promise;

  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();

      const lines = [];
      let currentLine = '';
      let lastY = null;

      for (const item of textContent.items) {
        if (!('str' in item)) {
          continue;
        }
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = '';
        }

        currentLine += item.str;
        if (item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = '';
        }
        lastY = y;
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }

      pages.push({
        pageNumber,
        text: lines.join('\n').trim(),
      });
    }

    const fullText = pages
      .map((p) => p.text)
      .filter(Boolean)
      .join('\n\n');

    const markdownText = pages
      .map((p) => `## Página ${p.pageNumber}\n\n${p.text || '_Sem texto extraível_'}`)
      .join('\n\n');

    return {
      pageCount: pdfDoc.numPages,
      pages,
      fullText,
      markdownText,
    };
  } finally {
    await pdfDoc.destroy();
  }
}
