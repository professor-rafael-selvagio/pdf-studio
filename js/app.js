import { initPreviewModal, setStatus } from './uiHelpers.js';
import { initMergeTool } from './tools/mergeTool.js';
import { initCropTool, initOrganizeTool, initSplitTool } from './tools/pageTools.js';
import {
  initCompressTool,
  initExtractTextTool,
  initImagesToPdfTool,
  initPdfToImagesTool,
  initTextToPdfTool,
} from './tools/convertTools.js';
import {
  initMetadataTool,
  initNumberingTool,
  initSignTool,
  initWatermarkTool,
} from './tools/finishTools.js';

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
}

initPreviewModal();

const TOOL_INITIALIZERS = {
  juntar: initMergeTool,
  dividir: initSplitTool,
  organizar: initOrganizeTool,
  'img-para-pdf': initImagesToPdfTool,
  'pdf-para-img': initPdfToImagesTool,
  'texto-para-pdf': initTextToPdfTool,
  'marca-dagua': initWatermarkTool,
  numerar: initNumberingTool,
  assinar: initSignTool,
  metadados: initMetadataTool,
  'extrair-texto': initExtractTextTool,
  recortar: initCropTool,
  comprimir: initCompressTool,
};

const navButtons = Array.from(document.querySelectorAll('.tool-nav .tool-pill[data-tool]'));
const panels = new Map(
  Object.keys(TOOL_INITIALIZERS).map((toolId) => [
    toolId,
    document.getElementById(`panel-${toolId}`),
  ])
);

for (const [toolId, initFn] of Object.entries(TOOL_INITIALIZERS)) {
  const panelEl = panels.get(toolId);
  if (panelEl) {
    initFn(panelEl);
  }
}

function activateTool(toolId, { updateHash = true } = {}) {
  const targetId = TOOL_INITIALIZERS[toolId] ? toolId : 'juntar';

  for (const btn of navButtons) {
    const isSelected = btn.dataset.tool === targetId;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-pressed', String(isSelected));
  }

  for (const [id, panelEl] of panels.entries()) {
    if (panelEl) {
      panelEl.hidden = id !== targetId;
    }
  }

  setStatus('', 'info');

  if (updateHash && window.location.hash !== `#${targetId}`) {
    history.replaceState(null, '', `#${targetId}`);
  }
}

for (const btn of navButtons) {
  btn.addEventListener('click', () => {
    activateTool(btn.dataset.tool);
  });
}

window.addEventListener('hashchange', () => {
  const hashTool = window.location.hash.replace(/^#/, '');
  if (hashTool && TOOL_INITIALIZERS[hashTool]) {
    activateTool(hashTool, { updateHash: false });
  }
});

const initialHash = window.location.hash.replace(/^#/, '');
if (initialHash && TOOL_INITIALIZERS[initialHash]) {
  activateTool(initialHash, { updateHash: false });
} else {
  activateTool('juntar', { updateHash: false });
}
