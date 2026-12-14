import {
  formatBytes,
  pluralize,
  setStatus,
  triggerDownload,
  fileToUint8Array,
  openPreview,
} from '../uiHelpers.js';
import {
  addWatermark,
  addPageNumbersAndHeaderFooter,
  signPdf,
  readMetadata,
  updateMetadata,
} from '../pdfTools.js';
import { inspectPdf } from '../pdfMerger.js';

function wireDropzone(dropzone, input, onFile) {
  dropzone.addEventListener('click', (event) => {
    if (event.target !== input) {
      input.click();
    }
  });

  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      input.click();
    }
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-drag-over');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-drag-over');
  });

  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-drag-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      onFile(file);
    }
  });

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      onFile(file);
    }
  });
}

function renderPdfChip(chipEl, state, onClear) {
  chipEl.innerHTML = '';
  if (!state.bytes) {
    chipEl.hidden = true;
    return;
  }

  chipEl.hidden = false;

  const info = document.createElement('div');
  info.className = 'file-info';

  const nameEl = document.createElement('p');
  nameEl.className = 'file-name';
  nameEl.textContent = state.name;
  nameEl.title = state.name;

  const metaEl = document.createElement('p');
  metaEl.className = 'file-meta';
  metaEl.textContent = `${pluralize(state.pageCount, 'página', 'páginas')} • ${formatBytes(state.bytes.byteLength)}`;

  info.append(nameEl, metaEl);

  const actions = document.createElement('div');
  actions.className = 'item-actions';

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'btn btn-ghost';
  previewBtn.textContent = 'Visualizar';
  previewBtn.addEventListener('click', () => {
    openPreview(
      state.bytes,
      state.name,
      `${pluralize(state.pageCount, 'página', 'páginas')} • ${formatBytes(state.bytes.byteLength)}`
    );
  });

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-icon btn-icon-remove';
  removeBtn.title = 'Remover arquivo';
  removeBtn.setAttribute('aria-label', 'Remover arquivo');
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', onClear);

  actions.append(previewBtn, removeBtn);
  chipEl.append(info, actions);
}

async function loadSinglePdfFile(file) {
  const isPdf =
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error(`O arquivo "${file.name}" não é um PDF válido.`);
  }

  const bytes = await fileToUint8Array(file);
  const info = await inspectPdf(bytes, window.PDFLib);
  if (info.error) {
    throw new Error(info.error);
  }

  return {
    name: file.name,
    bytes,
    pageCount: info.pageCount,
  };
}

/**
 * Ferramenta: Marca d'água
 * @param {HTMLElement} container
 */
export function initWatermarkTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Marca d'água</h2>
        <p class="panel-desc">Adicione um texto de marca d'água centralizado em todas as páginas do PDF.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-wm-workspace" hidden>
        <div class="form-grid">
          <div class="field">
            <label for="wm-text">Texto da marca d'água</label>
            <input id="wm-text" type="text" value="CONFIDENCIAL" placeholder="Ex: CONFIDENCIAL">
          </div>

          <div class="field">
            <label for="wm-size">Tamanho da fonte</label>
            <select id="wm-size">
              <option value="36">36 pt</option>
              <option value="48" selected>48 pt</option>
              <option value="64">64 pt</option>
            </select>
          </div>

          <div class="field">
            <label for="wm-opacity">Opacidade</label>
            <select id="wm-opacity">
              <option value="0.15">15% (Sutil)</option>
              <option value="0.25" selected>25% (Padrão)</option>
              <option value="0.4">40% (Forte)</option>
            </select>
          </div>

          <div class="field">
            <label for="wm-angle">Ângulo</label>
            <select id="wm-angle">
              <option value="45" selected>45° (Diagonal)</option>
              <option value="0">0° (Horizontal)</option>
              <option value="-45">-45° (Invertido)</option>
            </select>
          </div>

          <div class="field">
            <label for="wm-color">Cor</label>
            <select id="wm-color">
              <option value="#dc2626" selected>Vermelho</option>
              <option value="#52525b">Cinza</option>
              <option value="#1d4ed8">Azul</option>
            </select>
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-wm-apply">Aplicar marca d'água e Baixar</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-wm-workspace');
  const textEl = container.querySelector('#wm-text');
  const sizeEl = container.querySelector('#wm-size');
  const opacityEl = container.querySelector('#wm-opacity');
  const angleEl = container.querySelector('#wm-angle');
  const colorEl = container.querySelector('#wm-color');
  const applyBtn = container.querySelector('.js-wm-apply');

  let state = { name: '', bytes: null, pageCount: 0 };

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async (file) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  applyBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    const text = textEl.value.trim();
    if (!text) {
      setStatus('Informe o texto da marca d\'água.', 'error');
      textEl.focus();
      return;
    }

    applyBtn.disabled = true;
    const origText = applyBtn.textContent;
    applyBtn.textContent = 'Aplicando...';

    try {
      const outBytes = await addWatermark(
        state.bytes,
        {
          text,
          fontSize: Number(sizeEl.value),
          opacity: Number(opacityEl.value),
          angle: Number(angleEl.value),
          colorHex: colorEl.value,
        },
        window.PDFLib
      );
      triggerDownload(outBytes, 'pdf-marca-dagua.pdf');
      setStatus('Marca d\'água aplicada com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao aplicar marca d\'água.', 'error');
    } finally {
      applyBtn.disabled = false;
      applyBtn.textContent = origText;
    }
  });
}

/**
 * Ferramenta: Numeração de páginas, Cabeçalho e Rodapé
 * @param {HTMLElement} container
 */
export function initNumberingTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Numeração e Cabeçalho/Rodapé</h2>
        <p class="panel-desc">Adicione numeração de páginas, cabeçalho e rodapé personalizados ao seu PDF.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-num-workspace" hidden>
        <div class="form-grid">
          <div class="field">
            <label for="num-show">
              <input id="num-show" type="checkbox" checked>
              Numerar páginas
            </label>
          </div>

          <div class="field">
            <label for="num-format">Formato da numeração</label>
            <select id="num-format">
              <option value="slash" selected>1 / N</option>
              <option value="pt">Página 1 de N</option>
              <option value="number">1</option>
            </select>
          </div>

          <div class="field">
            <label for="num-position">Posição da numeração</label>
            <select id="num-position">
              <option value="bottom-center" selected>Rodapé centro</option>
              <option value="bottom-right">Rodapé direita</option>
              <option value="top-right">Cabeçalho direita</option>
              <option value="top-center">Cabeçalho centro</option>
            </select>
          </div>

          <div class="field">
            <label for="num-header">Cabeçalho (opcional)</label>
            <input id="num-header" type="text" placeholder="Ex: Documento Interno">
          </div>

          <div class="field">
            <label for="num-footer">Rodapé (opcional)</label>
            <input id="num-footer" type="text" placeholder="Ex: Uso Confidencial">
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-num-apply">Aplicar e Baixar PDF</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-num-workspace');
  const showEl = container.querySelector('#num-show');
  const formatEl = container.querySelector('#num-format');
  const positionEl = container.querySelector('#num-position');
  const headerEl = container.querySelector('#num-header');
  const footerEl = container.querySelector('#num-footer');
  const applyBtn = container.querySelector('.js-num-apply');

  let state = { name: '', bytes: null, pageCount: 0 };

  const syncNumberFields = () => {
    const disabled = !showEl.checked;
    formatEl.disabled = disabled;
    positionEl.disabled = disabled;
  };
  showEl.addEventListener('change', syncNumberFields);

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async (file) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  applyBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    const showPageNumbers = showEl.checked;
    const headerText = headerEl.value.trim();
    const footerText = footerEl.value.trim();

    if (!showPageNumbers && !headerText && !footerText) {
      setStatus('Ative a numeração ou preencha cabeçalho/rodapé.', 'error');
      return;
    }

    applyBtn.disabled = true;
    const origText = applyBtn.textContent;
    applyBtn.textContent = 'Aplicando...';

    try {
      const outBytes = await addPageNumbersAndHeaderFooter(
        state.bytes,
        {
          showPageNumbers,
          format: formatEl.value,
          position: positionEl.value,
          headerText,
          footerText,
        },
        window.PDFLib
      );
      triggerDownload(outBytes, 'pdf-numerado.pdf');
      setStatus('Numeração aplicada com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao aplicar numeração.', 'error');
    } finally {
      applyBtn.disabled = false;
      applyBtn.textContent = origText;
    }
  });
}

/**
 * Ferramenta: Assinar PDF
 * @param {HTMLElement} container
 */
export function initSignTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Assinar PDF</h2>
        <p class="panel-desc">Desenhe sua assinatura ou envie uma imagem PNG transparente para aplicar no documento.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-sign-workspace" hidden>
        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-mode-draw">Desenhar assinatura</button>
          <button type="button" class="btn btn-ghost js-mode-upload">Enviar imagem PNG</button>
        </div>

        <div class="js-draw-box">
          <canvas class="sign-canvas" width="420" height="140" style="touch-action: none;"></canvas>
          <div class="panel-actions">
            <button type="button" class="btn btn-ghost js-clear-canvas">Limpar traço</button>
          </div>
        </div>

        <div class="js-upload-box field" hidden>
          <label for="sign-png-input">Imagem da assinatura (.png)</label>
          <input id="sign-png-input" type="file" accept="image/png">
          <p class="file-meta js-png-status">Nenhuma imagem PNG selecionada.</p>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="sign-page">Página de destino</label>
            <input id="sign-page" type="number" min="1" value="1">
            <label for="sign-all-pages">
              <input id="sign-all-pages" type="checkbox">
              Todas as páginas
            </label>
          </div>

          <div class="field">
            <label for="sign-position">Posição</label>
            <select id="sign-position">
              <option value="bottom-right" selected>Inferior direita</option>
              <option value="bottom-left">Inferior esquerda</option>
              <option value="bottom-center">Inferior centro</option>
              <option value="center">Centro</option>
            </select>
          </div>

          <div class="field">
            <label for="sign-width">Largura da assinatura</label>
            <select id="sign-width">
              <option value="100">100 pt (Pequena)</option>
              <option value="140" selected>140 pt (Média)</option>
              <option value="180">180 pt (Grande)</option>
            </select>
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-primary js-sign-apply">Assinar e Baixar PDF</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-sign-workspace');

  const modeDrawBtn = container.querySelector('.js-mode-draw');
  const modeUploadBtn = container.querySelector('.js-mode-upload');
  const drawBox = container.querySelector('.js-draw-box');
  const uploadBox = container.querySelector('.js-upload-box');

  const canvas = container.querySelector('.sign-canvas');
  const clearCanvasBtn = container.querySelector('.js-clear-canvas');
  const pngInput = container.querySelector('#sign-png-input');
  const pngStatus = container.querySelector('.js-png-status');

  const pageEl = container.querySelector('#sign-page');
  const allPagesEl = container.querySelector('#sign-all-pages');
  const positionEl = container.querySelector('#sign-position');
  const widthEl = container.querySelector('#sign-width');
  const applyBtn = container.querySelector('.js-sign-apply');

  let state = { name: '', bytes: null, pageCount: 0 };
  let signMode = 'draw';
  let hasStroke = false;
  let uploadedPngBytes = null;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#18181b';
  }

  let drawing = false;
  const getPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (!ctx) {
      return;
    }
    drawing = true;
    hasStroke = true;
    canvas.setPointerCapture(event.pointerId);
    const pt = getPoint(event);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!drawing || !ctx) {
      return;
    }
    const pt = getPoint(event);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  });

  const endStroke = () => {
    drawing = false;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  const clearCanvas = () => {
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasStroke = false;
  };
  clearCanvasBtn.addEventListener('click', clearCanvas);

  const setMode = (mode) => {
    signMode = mode;
    const isDraw = mode === 'draw';
    drawBox.hidden = !isDraw;
    uploadBox.hidden = isDraw;
    modeDrawBtn.className = isDraw ? 'btn btn-primary js-mode-draw' : 'btn btn-ghost js-mode-draw';
    modeUploadBtn.className = isDraw ? 'btn btn-ghost js-mode-upload' : 'btn btn-primary js-mode-upload';
  };

  modeDrawBtn.addEventListener('click', () => setMode('draw'));
  modeUploadBtn.addEventListener('click', () => setMode('upload'));

  pngInput.addEventListener('change', async () => {
    const file = pngInput.files?.[0];
    if (!file) {
      return;
    }
    if (file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png')) {
      setStatus('Selecione um arquivo de imagem PNG (.png).', 'error');
      pngInput.value = '';
      return;
    }
    uploadedPngBytes = await fileToUint8Array(file);
    pngStatus.textContent = `${file.name} (${formatBytes(uploadedPngBytes.byteLength)})`;
    setStatus('');
  });

  allPagesEl.addEventListener('change', () => {
    pageEl.disabled = allPagesEl.checked;
  });

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async (file) => {
    try {
      setStatus('Lendo PDF...', 'info');
      state = await loadSinglePdfFile(file);
      pageEl.max = String(state.pageCount);
      pageEl.value = '1';
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao carregar PDF.', 'error');
    }
  });

  applyBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    let signaturePngBytes;
    if (signMode === 'draw') {
      if (!hasStroke) {
        setStatus('Desenhe sua assinatura antes de continuar.', 'error');
        return;
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) {
        setStatus('Não foi possível capturar o desenho da assinatura.', 'error');
        return;
      }
      signaturePngBytes = new Uint8Array(await blob.arrayBuffer());
    } else {
      if (!uploadedPngBytes) {
        setStatus('Envie uma imagem PNG de assinatura antes de continuar.', 'error');
        return;
      }
      signaturePngBytes = uploadedPngBytes;
    }

    const pageNumber = allPagesEl.checked ? 'all' : Number(pageEl.value);
    if (
      pageNumber !== 'all' &&
      (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > state.pageCount)
    ) {
      setStatus(`Informe uma página válida entre 1 e ${state.pageCount}.`, 'error');
      pageEl.focus();
      return;
    }

    applyBtn.disabled = true;
    const origText = applyBtn.textContent;
    applyBtn.textContent = 'Assinando...';

    try {
      const outBytes = await signPdf(
        state.bytes,
        {
          signaturePngBytes,
          pageNumber,
          position: positionEl.value,
          widthPt: Number(widthEl.value),
        },
        window.PDFLib
      );
      triggerDownload(outBytes, 'pdf-assinado.pdf');
      setStatus('PDF assinado com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao assinar PDF.', 'error');
    } finally {
      applyBtn.disabled = false;
      applyBtn.textContent = origText;
    }
  });
}

/**
 * Ferramenta: Editar Metadados do PDF
 * @param {HTMLElement} container
 */
export function initMetadataTool(container) {
  container.innerHTML = `
    <div class="card workspace-card">
      <div class="panel-header">
        <h2 class="panel-title">Editar Metadados</h2>
        <p class="panel-desc">Visualize, edite ou limpe os metadados internos do documento PDF.</p>
      </div>

      <div class="dropzone" role="button" tabindex="0" aria-label="Selecionar arquivo PDF">
        <input class="sr-only" type="file" accept=".pdf,application/pdf">
        <p class="dropzone-title">Arraste um arquivo PDF aqui</p>
        <p class="dropzone-hint">ou <span class="dropzone-link">clique para escolher</span></p>
        <p class="dropzone-meta">Aceita um arquivo <code>.pdf</code></p>
      </div>

      <div class="file-chip" hidden></div>

      <div class="js-meta-workspace" hidden>
        <div class="form-grid">
          <div class="field">
            <label for="meta-title">Título</label>
            <input id="meta-title" type="text" placeholder="Título do documento">
          </div>

          <div class="field">
            <label for="meta-author">Autor</label>
            <input id="meta-author" type="text" placeholder="Nome do autor">
          </div>

          <div class="field">
            <label for="meta-subject">Assunto</label>
            <input id="meta-subject" type="text" placeholder="Assunto ou descrição">
          </div>

          <div class="field">
            <label for="meta-keywords">Palavras-chave (separadas por vírgula)</label>
            <input id="meta-keywords" type="text" placeholder="Ex: contrato, relatório, 2026">
          </div>

          <div class="field">
            <label for="meta-creator">Criador</label>
            <input id="meta-creator" type="text" placeholder="Aplicativo ou autor criador">
          </div>
        </div>

        <div class="panel-actions">
          <button type="button" class="btn btn-ghost js-meta-clear">Limpar campos</button>
          <button type="button" class="btn btn-primary js-meta-save">Salvar metadados e Baixar</button>
        </div>
      </div>
    </div>
  `;

  const dropzone = container.querySelector('.dropzone');
  const fileInput = container.querySelector('input[type="file"]');
  const chipEl = container.querySelector('.file-chip');
  const workspace = container.querySelector('.js-meta-workspace');

  const titleEl = container.querySelector('#meta-title');
  const authorEl = container.querySelector('#meta-author');
  const subjectEl = container.querySelector('#meta-subject');
  const keywordsEl = container.querySelector('#meta-keywords');
  const creatorEl = container.querySelector('#meta-creator');
  const clearBtn = container.querySelector('.js-meta-clear');
  const saveBtn = container.querySelector('.js-meta-save');

  let state = { name: '', bytes: null, pageCount: 0 };

  const fillFields = (meta) => {
    titleEl.value = meta?.title || '';
    authorEl.value = meta?.author || '';
    subjectEl.value = meta?.subject || '';
    keywordsEl.value = meta?.keywords || '';
    creatorEl.value = meta?.creator || '';
  };

  const reset = () => {
    state = { name: '', bytes: null, pageCount: 0 };
    renderPdfChip(chipEl, state, reset);
    workspace.hidden = true;
    fillFields({});
    setStatus('');
  };

  wireDropzone(dropzone, fileInput, async (file) => {
    try {
      setStatus('Lendo PDF e metadados...', 'info');
      state = await loadSinglePdfFile(file);
      const meta = await readMetadata(state.bytes, window.PDFLib);
      fillFields(meta);
      renderPdfChip(chipEl, state, reset);
      workspace.hidden = false;
      setStatus('');
    } catch (err) {
      setStatus(err?.message || 'Erro ao ler metadados do PDF.', 'error');
    }
  });

  clearBtn.addEventListener('click', () => {
    fillFields({});
    setStatus('Campos limpos. Clique em "Salvar metadados e Baixar" para gravar.', 'info');
  });

  saveBtn.addEventListener('click', async () => {
    if (!state.bytes) {
      return;
    }

    saveBtn.disabled = true;
    const origText = saveBtn.textContent;
    saveBtn.textContent = 'Salvando...';

    try {
      const outBytes = await updateMetadata(
        state.bytes,
        {
          title: titleEl.value,
          author: authorEl.value,
          subject: subjectEl.value,
          keywords: keywordsEl.value,
          creator: creatorEl.value,
        },
        window.PDFLib
      );
      triggerDownload(outBytes, 'pdf-metadados.pdf');
      setStatus('Metadados salvos com sucesso!', 'success');
    } catch (err) {
      setStatus(err?.message || 'Erro ao salvar metadados.', 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = origText;
    }
  });
}
