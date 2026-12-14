import {
  inspectPdf,
  mergePdfs,
  reorderItems,
  sanitizeOutputFilename,
} from './pdfMerger.js';

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const statusBanner = document.getElementById('status-banner');
const workspaceSection = document.getElementById('workspace-section');
const summaryCounter = document.getElementById('summary-counter');
const pdfList = document.getElementById('pdf-list');
const sortAzBtn = document.getElementById('sort-az-btn');
const sortZaBtn = document.getElementById('sort-za-btn');
const reverseBtn = document.getElementById('reverse-btn');
const clearBtn = document.getElementById('clear-btn');
const outputFilenameInput = document.getElementById('output-filename');
const mergeBtn = document.getElementById('merge-btn');
const mergeBtnLabel = document.getElementById('merge-btn-label');
const previewModal = document.getElementById('preview-modal');
const previewTitle = document.getElementById('preview-title');
const previewMeta = document.getElementById('preview-meta');
const previewOpenTab = document.getElementById('preview-open-tab');
const previewCloseBtn = document.getElementById('preview-close-btn');
const previewFrame = document.getElementById('preview-frame');

/** @type {Array<{ id: string, name: string, size: number, pageCount: number, bytes: Uint8Array, previewUrl?: string }>} */
let pdfItems = [];
let nextId = 1;
let isMerging = false;
let draggedIndex = null;
let previewingItemId = null;

function formatBytes(bytes) {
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

function pluralize(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function setStatus(message, type = 'info') {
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

function updateSummary() {
  const totalFiles = pdfItems.length;
  const totalPages = pdfItems.reduce((sum, item) => sum + item.pageCount, 0);
  summaryCounter.textContent = `${pluralize(totalFiles, 'arquivo', 'arquivos')} • ${pluralize(totalPages, 'página', 'páginas')}`;
}

function clearDropIndicators() {
  for (const el of pdfList.querySelectorAll('.pdf-item')) {
    el.classList.remove('drop-before', 'drop-after');
  }
}

function getPreviewUrl(item) {
  if (!item.previewUrl) {
    const blob = new Blob([item.bytes], { type: 'application/pdf' });
    item.previewUrl = URL.createObjectURL(blob);
  }
  return item.previewUrl;
}

function revokePreviewUrl(item) {
  if (item?.previewUrl) {
    URL.revokeObjectURL(item.previewUrl);
    item.previewUrl = undefined;
  }
}

function openPreview(item) {
  const url = getPreviewUrl(item);
  previewingItemId = item.id;
  previewTitle.textContent = item.name;
  previewTitle.title = item.name;
  previewMeta.textContent = `${formatBytes(item.size)} • ${pluralize(item.pageCount, 'página', 'páginas')}`;
  previewOpenTab.href = url;
  previewFrame.src = url;
  previewModal.hidden = false;
  document.body.classList.add('modal-open');
  previewCloseBtn.focus();
}

function closePreview() {
  if (previewModal.hidden) {
    return;
  }
  previewModal.hidden = true;
  previewFrame.src = 'about:blank';
  previewingItemId = null;
  document.body.classList.remove('modal-open');
}

function renderList() {
  workspaceSection.hidden = pdfItems.length === 0;
  updateSummary();

  const hasMultiple = pdfItems.length > 1;
  sortAzBtn.disabled = !hasMultiple || isMerging;
  sortZaBtn.disabled = !hasMultiple || isMerging;
  reverseBtn.disabled = !hasMultiple || isMerging;
  clearBtn.disabled = pdfItems.length === 0 || isMerging;
  mergeBtn.disabled = pdfItems.length === 0 || isMerging;

  pdfList.innerHTML = '';

  pdfItems.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'pdf-item';
    li.draggable = !isMerging;
    li.dataset.index = String(index);

    const handle = document.createElement('span');
    handle.className = 'drag-handle';
    handle.title = 'Arrastar para reordenar';
    handle.setAttribute('aria-hidden', 'true');
    handle.textContent = '⋮⋮';

    const orderBadge = document.createElement('span');
    orderBadge.className = 'order-badge';
    orderBadge.textContent = String(index + 1);
    orderBadge.setAttribute('aria-label', `Posição ${index + 1}`);

    const info = document.createElement('div');
    info.className = 'file-info';

    const nameEl = document.createElement('p');
    nameEl.className = 'file-name';
    nameEl.textContent = item.name;
    nameEl.title = item.name;

    const metaEl = document.createElement('p');
    metaEl.className = 'file-meta';
    metaEl.textContent = `${formatBytes(item.size)} • ${pluralize(item.pageCount, 'página', 'páginas')}`;

    info.append(nameEl, metaEl);

    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'btn btn-icon btn-icon-preview';
    previewBtn.title = 'Visualizar PDF';
    previewBtn.setAttribute('aria-label', `Visualizar ${item.name}`);
    previewBtn.disabled = isMerging;
    previewBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
        <circle cx="12" cy="12" r="3"></circle>
      </svg>
    `;
    previewBtn.addEventListener('click', () => {
      openPreview(item);
    });

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn btn-icon';
    upBtn.textContent = '↑';
    upBtn.title = 'Mover para cima';
    upBtn.setAttribute('aria-label', `Mover ${item.name} para cima`);
    upBtn.disabled = index === 0 || isMerging;
    upBtn.addEventListener('click', () => {
      pdfItems = reorderItems(pdfItems, index, index - 1);
      renderList();
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn btn-icon';
    downBtn.textContent = '↓';
    downBtn.title = 'Mover para baixo';
    downBtn.setAttribute('aria-label', `Mover ${item.name} para baixo`);
    downBtn.disabled = index === pdfItems.length - 1 || isMerging;
    downBtn.addEventListener('click', () => {
      pdfItems = reorderItems(pdfItems, index, index + 1);
      renderList();
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-icon btn-icon-remove';
    removeBtn.textContent = '×';
    removeBtn.title = 'Remover arquivo';
    removeBtn.setAttribute('aria-label', `Remover ${item.name}`);
    removeBtn.disabled = isMerging;
    removeBtn.addEventListener('click', () => {
      if (previewingItemId === item.id) {
        closePreview();
      }
      revokePreviewUrl(item);
      pdfItems = pdfItems.filter((entry) => entry.id !== item.id);
      renderList();
      if (pdfItems.length === 0) {
        setStatus('', 'info');
      }
    });

    actions.append(previewBtn, upBtn, downBtn, removeBtn);
    li.append(handle, orderBadge, info, actions);

    li.addEventListener('dragstart', (event) => {
      if (isMerging) {
        event.preventDefault();
        return;
      }
      draggedIndex = index;
      li.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(index));
      }
    });

    li.addEventListener('dragover', (event) => {
      if (draggedIndex === null || draggedIndex === index) {
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }
      clearDropIndicators();
      const rect = li.getBoundingClientRect();
      const isAfter = event.clientY - rect.top > rect.height / 2;
      li.classList.add(isAfter ? 'drop-after' : 'drop-before');
    });

    li.addEventListener('dragleave', () => {
      li.classList.remove('drop-before', 'drop-after');
    });

    li.addEventListener('drop', (event) => {
      if (draggedIndex === null) {
        return;
      }
      event.preventDefault();
      const rect = li.getBoundingClientRect();
      const isAfter = event.clientY - rect.top > rect.height / 2;
      let targetIndex = isAfter ? index + 1 : index;
      if (draggedIndex < targetIndex) {
        targetIndex -= 1;
      }
      clearDropIndicators();
      if (targetIndex !== draggedIndex) {
        pdfItems = reorderItems(pdfItems, draggedIndex, targetIndex);
      }
      draggedIndex = null;
      renderList();
    });

    li.addEventListener('dragend', () => {
      draggedIndex = null;
      clearDropIndicators();
      li.classList.remove('is-dragging');
    });

    pdfList.append(li);
  });
}

function isPdfCandidate(file) {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) {
    return;
  }

  if (!window.PDFLib) {
    setStatus('Erro ao carregar a biblioteca PDF local. Recarregue a página.', 'error');
    return;
  }

  setStatus(`Lendo ${pluralize(files.length, 'arquivo', 'arquivos')}...`, 'info');

  const errors = [];
  let addedCount = 0;

  for (const file of files) {
    if (!isPdfCandidate(file)) {
      errors.push(`"${file.name}" não é um arquivo PDF.`);
      continue;
    }

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const inspection = await inspectPdf(bytes, window.PDFLib);

      if (inspection.error) {
        errors.push(`"${file.name}": ${inspection.error}`);
        continue;
      }

      pdfItems.push({
        id: `pdf-${nextId++}`,
        name: file.name,
        size: file.size,
        pageCount: inspection.pageCount,
        bytes,
      });
      addedCount += 1;
    } catch {
      errors.push(`"${file.name}": falha ao ler o arquivo.`);
    }
  }

  renderList();

  if (errors.length > 0 && addedCount === 0) {
    setStatus(errors.join(' '), 'error');
  } else if (errors.length > 0) {
    setStatus(
      `${pluralize(addedCount, 'arquivo adicionado', 'arquivos adicionados')}. Avisos: ${errors.join(' ')}`,
      'error'
    );
  } else if (addedCount > 0) {
    setStatus(
      `${pluralize(addedCount, 'PDF adicionado', 'PDFs adicionados')} com sucesso.`,
      'success'
    );
  }
}

function triggerDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

dropzone.addEventListener('click', () => {
  if (!isMerging) {
    fileInput.click();
  }
});

dropzone.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && !isMerging) {
    event.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', async () => {
  await handleFiles(fileInput.files);
  fileInput.value = '';
});

dropzone.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy';
  }
  dropzone.classList.add('is-drag-over');
});

dropzone.addEventListener('dragleave', (event) => {
  if (!dropzone.contains(event.relatedTarget)) {
    dropzone.classList.remove('is-drag-over');
  }
});

dropzone.addEventListener('drop', async (event) => {
  event.preventDefault();
  dropzone.classList.remove('is-drag-over');
  if (draggedIndex !== null) {
    return;
  }
  await handleFiles(event.dataTransfer?.files);
});

sortAzBtn.addEventListener('click', () => {
  pdfItems = [...pdfItems].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
  );
  renderList();
});

sortZaBtn.addEventListener('click', () => {
  pdfItems = [...pdfItems].sort((a, b) =>
    b.name.localeCompare(a.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
  );
  renderList();
});

reverseBtn.addEventListener('click', () => {
  pdfItems = [...pdfItems].reverse();
  renderList();
});

clearBtn.addEventListener('click', () => {
  closePreview();
  for (const item of pdfItems) {
    revokePreviewUrl(item);
  }
  pdfItems = [];
  renderList();
  setStatus('Lista limpa.', 'info');
});

previewCloseBtn.addEventListener('click', closePreview);

previewModal.addEventListener('click', (event) => {
  if (event.target === previewModal) {
    closePreview();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !previewModal.hidden) {
    closePreview();
  }
});

window.addEventListener('beforeunload', () => {
  for (const item of pdfItems) {
    revokePreviewUrl(item);
  }
});

mergeBtn.addEventListener('click', async () => {
  if (pdfItems.length === 0 || isMerging) {
    return;
  }

  isMerging = true;
  mergeBtnLabel.textContent = 'Unindo PDFs...';
  renderList();
  setStatus('Gerando PDF unificado no navegador...', 'info');

  try {
    const mergedBytes = await mergePdfs(pdfItems, window.PDFLib);
    const filename = sanitizeOutputFilename(outputFilenameInput.value);
    triggerDownload(mergedBytes, filename);
    setStatus(
      `PDF "${filename}" gerado com sucesso (${pluralize(pdfItems.length, 'arquivo unido', 'arquivos unidos')}).`,
      'success'
    );
  } catch (err) {
    setStatus(err?.message || 'Ocorreu um erro ao juntar os PDFs.', 'error');
  } finally {
    isMerging = false;
    mergeBtnLabel.textContent = 'Juntar PDFs e Baixar';
    renderList();
  }
});
