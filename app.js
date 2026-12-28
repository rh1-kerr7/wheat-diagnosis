const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const elements = {
  serviceState: document.getElementById("serviceState"),
  serviceLabel: document.getElementById("serviceLabel"),
  modelVersion: document.getElementById("modelVersion"),
  error: document.getElementById("errorMessage"),
  captureShell: document.getElementById("captureShell"),
  captureEmpty: document.getElementById("captureEmpty"),
  capturePreview: document.getElementById("capturePreview"),
  dropField: document.getElementById("dropField"),
  cameraButton: document.getElementById("cameraButton"),
  fileButton: document.getElementById("fileButton"),
  cameraInput: document.getElementById("cameraInput"),
  fileInput: document.getElementById("fileInput"),
  previewImage: document.getElementById("previewImage"),
  fileName: document.getElementById("fileName"),
  fileMeta: document.getElementById("fileMeta"),
  analyzeButton: document.getElementById("analyzeButton"),
  cancelButton: document.getElementById("cancelButton"),
  replaceButton: document.getElementById("replaceButton"),
  loadingShell: document.getElementById("loadingShell"),
  loadingStatus: document.getElementById("loadingStatus"),
  resultShell: document.getElementById("resultShell"),
  resultMeta: document.getElementById("resultMeta"),
  newDiagnosisButton: document.getElementById("newDiagnosisButton"),
  originalTab: document.getElementById("originalTab"),
  gradcamTab: document.getElementById("gradcamTab"),
  resultImage: document.getElementById("resultImage"),
  mediaLegend: document.getElementById("mediaLegend"),
  imageDimensions: document.getElementById("imageDimensions"),
  resultState: document.getElementById("resultState"),
  resultTitle: document.getElementById("resultTitle"),
  scoreValue: document.getElementById("scoreValue"),
  resultDescription: document.getElementById("resultDescription"),
  actionTitle: document.getElementById("actionTitle"),
  actionCopy: document.getElementById("actionCopy"),
  preventionCopy: document.getElementById("preventionCopy"),
  qualityNotice: document.getElementById("qualityNotice"),
  qualityList: document.getElementById("qualityList"),
  className: document.getElementById("className"),
  pathogen: document.getElementById("pathogen"),
  urgency: document.getElementById("urgency"),
  modelInfo: document.getElementById("modelInfo"),
  sourceCopy: document.getElementById("sourceCopy"),
  disclaimerCopy: document.getElementById("disclaimerCopy"),
  probabilityList: document.getElementById("probabilityList")
};

let selectedFile = null;
let previewUrl = "";
let gradcamUrl = "";
let currentView = "original";
let worker = null;
let analysisTimeout = null;
let pixels;

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPercent(value) {
  return new Intl.NumberFormat("zh-CN", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value);
}

function showError(message) {
  elements.error.textContent = message;
  elements.error.classList.add("show");
  elements.error.scrollIntoView({ behavior: "smooth", block: "center" });
}

function clearError() {
  elements.error.textContent = "";
  elements.error.classList.remove("show");
}

function setScreen(screen) {
  elements.captureShell.hidden = screen !== "capture";
  elements.loadingShell.classList.toggle("show", screen === "loading");
  elements.resultShell.classList.toggle("show", screen === "result");
}

function clearObjectUrls() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = "";
  gradcamUrl = "";
}

function resetDiagnosis() {
  clearError();
  clearObjectUrls();
  selectedFile = null;
  elements.cameraInput.value = "";
  elements.fileInput.value = "";
  elements.previewImage.removeAttribute("src");
  elements.resultImage.removeAttribute("src");
  elements.capturePreview.classList.remove("show");
  elements.captureEmpty.classList.remove("hidden");
  setScreen("capture");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function validateFile(file) {
  if (!file) return "没有读取到图片，请重新选择。";
  if (file.size > MAX_FILE_BYTES) return "图片超过 12 MB，请压缩后重试。";
  if (file.type && !ALLOWED_TYPES.has(file.type)) return "仅支持 JPG、PNG 或 WebP 图片。";
  return "";
}

function selectFile(file) {
  clearError();
  const validationMessage = validateFile(file);
  if (validationMessage) {
    showError(validationMessage);
    return;
  }

  clearObjectUrls();
  selectedFile = file;
  previewUrl = URL.createObjectURL(file);
  elements.previewImage.src = previewUrl;
  elements.fileName.textContent = file.name || "相机照片";
  elements.fileMeta.textContent = `${formatBytes(file.size)} · ${file.type || "图片"}`;
  elements.captureEmpty.classList.add("hidden");
  elements.capturePreview.classList.add("show");
}

function setMediaView(view) {
  currentView = view;
  const showingOriginal = view === "original";
  elements.originalTab.setAttribute("aria-pressed", String(showingOriginal));
  elements.gradcamTab.setAttribute("aria-pressed", String(!showingOriginal));
  elements.resultImage.src = showingOriginal ? previewUrl : gradcamUrl;
  elements.resultImage.alt = showingOriginal
    ? "本次诊断的原始叶片照片"
    : "AI 关注区域热力图，暖色表示模型更关注的位置";
  elements.mediaLegend.classList.toggle("show", !showingOriginal);
}

function setResultState(data) {
  elements.resultState.className = "result-state";

  if (data.low_confidence) {
    elements.resultState.textContent = "结果不确定，建议复核";
    elements.resultState.classList.add("error");
    elements.resultTitle.textContent = `疑似${data.display_name}`;
    elements.actionTitle.textContent = "先重新拍摄";
    elements.actionCopy.textContent = "换一片叶片，在自然光下对焦病斑后再次诊断。不要仅依据这次结果用药。";
    return;
  }

  if (data.class_key === "not_wheat") {
    elements.resultState.textContent = "对象不在识别范围";
    elements.resultState.classList.add("error");
    elements.resultTitle.textContent = "请拍摄小麦叶片";
    elements.actionTitle.textContent = "重新确认作物";
    elements.actionCopy.textContent = data.prevention;
    return;
  }

  if (data.class_key === "healthy") {
    elements.resultState.textContent = "未发现已知病害特征";
    elements.resultState.classList.add("healthy");
    elements.resultTitle.textContent = data.display_name;
    elements.actionTitle.textContent = "保持巡查";
    elements.actionCopy.textContent = data.treatment;
    return;
  }

  elements.resultState.textContent = data.urgency === "高" ? "高风险病害特征" : "发现病害特征";
  if (data.urgency === "高") elements.resultState.classList.add("high");
  elements.resultTitle.textContent = data.display_name;
  elements.actionTitle.textContent = data.urgency === "高" ? "尽快核查并处理" : "核查田间发病范围";
  elements.actionCopy.textContent = data.treatment;
}

function renderProbabilities(rows) {
  elements.probabilityList.replaceChildren();
  rows.forEach((row, index) => {
    const item = document.createElement("li");
    item.className = "probability-row";

    const rank = document.createElement("span");
    rank.className = "probability-rank";
    rank.textContent = String(index + 1).padStart(2, "0");

    const name = document.createElement("span");
    name.className = "probability-name";
    name.textContent = row.display_name;

    const score = document.createElement("span");
    score.className = "probability-score";
    score.textContent = formatPercent(row.score);

    item.append(rank, name, score);
    elements.probabilityList.append(item);
  });
}

function renderQuality(warnings) {
  elements.qualityList.replaceChildren();
  elements.qualityNotice.classList.toggle("show", warnings.length > 0);
  warnings.forEach((warning) => {
    const item = document.createElement("li");
    item.textContent = warning;
    elements.qualityList.append(item);
  });
}

function renderResult(data) {

  currentView = "original";
  setMediaView("original");
  setResultState(data);

  elements.scoreValue.textContent = formatPercent(data.confidence);
  elements.resultDescription.textContent = data.description;
  elements.preventionCopy.textContent = data.low_confidence
    ? "检查叶片是否完整、画面是否对焦，并拍摄同一地块的另一片叶片。连续结果不一致时请联系当地植保人员复核。"
    : data.prevention;
  elements.imageDimensions.textContent = `${data.image.width} × ${data.image.height} 像素`;
  elements.resultMeta.textContent = `诊断完成 · ${data.model.version} · 输入尺寸 ${data.model.input_size}`;
  elements.className.textContent = data.prediction;
  elements.pathogen.textContent = data.pathogen;
  elements.urgency.textContent = `${data.urgency}风险`;
  elements.modelInfo.textContent = `${data.model.version} · ${data.model.architecture}`;
  elements.sourceCopy.textContent = `技术依据：${data.source}`;
  elements.disclaimerCopy.textContent = data.disclaimer;

  renderProbabilities(data.probabilities);
  renderQuality(data.image.quality_warnings || []);
  setScreen("result");
  elements.resultTitle.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Match the two-pass antialiased bilinear resize used by the V6 PIL pipeline.
function kernel(length) {
  const scale = length / 320;
  const radius = Math.max(1, scale);
  return Array.from({length: 320}, (_, i) => {
    const center = (i + 0.5) * scale - 0.5;
    const first = Math.max(0, Math.ceil(center - radius));
    const last = Math.min(length - 1, Math.floor(center + radius));
    const weights = [];
    let total = 0;
    for (let x = first; x <= last; x++) {
      const weight = Math.max(0, 1 - Math.abs(x - center) / radius);
      weights.push(weight);
      total += weight;
    }
    return {first, weights: weights.map(w => w / total)};
  });
}

function resize(photo) {
  const {width, height} = photo;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 128;
  const ctx = canvas.getContext("2d", {willReadFrequently: true});
  const columns = kernel(width);
  const rows = kernel(height);
  const tmp = new Uint8Array(320 * height * 3);
  for (let y = 0; y < height; y += 128) {
    const h = Math.min(128, height - y);
    ctx.clearRect(0, 0, width, h);
    ctx.drawImage(photo, 0, y, width, h, 0, 0, width, h);
    const data = ctx.getImageData(0, 0, width, h).data;
    for (let row = 0; row < h; row++) {
      for (let x = 0; x < 320; x++) {
        const {first, weights} = columns[x];
        let r = 0, g = 0, b = 0, j = (row * width + first) * 4;
        for (const w of weights) {
          r += data[j] * w;
          g += data[j+1] * w;
          b += data[j+2] * w;
          j += 4;
        }
        const out = ((row + y) * 320 + x) * 3;
        tmp[out] = Math.round(r);
        tmp[out+1] = Math.round(g);
        tmp[out+2] = Math.round(b);
      }
    }
  }
  const result = new ImageData(320, 320);
  for (let y = 0; y < 320; y++) {
    const {first, weights} = rows[y];
    for (let x = 0; x < 320; x++) {
      const out = (y * 320 + x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0, j = (first * 320 + x) * 3 + c;
        for (const w of weights) {
          sum += tmp[j] * w;
          j += 960;
        }
        result.data[out + c] = Math.round(sum);
      }
      result.data[out + 3] = 255;
    }
  }
  return result;
}

function heatmap(map) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext("2d");
  ctx.putImageData(pixels, 0, 0);
  const max = Math.max(...map);
  if (max > 0) {
    const mask = document.createElement("canvas");
    mask.width = mask.height = 10;
    const paint = mask.getContext("2d");
    map.forEach((value, i) => {
      paint.fillStyle = "hsl(" + 240 * (1 - value / max) + " 100% 50%)";
      paint.fillRect(i % 10, Math.floor(i / 10), 1, 1);
    });
    ctx.globalAlpha = 0.45;
    ctx.drawImage(mask, 0, 0, 320, 320);
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}

function stopAnalysis(reason) {
  worker?.terminate();
  worker = null;
  pixels = null;
  clearTimeout(analysisTimeout);
  analysisTimeout = null;
  elements.analyzeButton.disabled = false;
  setScreen("capture");
  showError(reason);
}

async function analyze() {
  if (!selectedFile || elements.analyzeButton.disabled) return;
  clearError();
  elements.analyzeButton.disabled = true;
  setScreen("loading");
  elements.loadingStatus.textContent = "正在读取这张照片";
  const run = setTimeout(() => stopAnalysis("等待时间过长，请检查网络后重试。"), 240000);
  analysisTimeout = run;
  try {
    const image = elements.previewImage;
    await image.decode();
    if (analysisTimeout !== run || !elements.analyzeButton.disabled) return;
    const {naturalWidth: width, naturalHeight: height} = image;
    if (width * height > 25000000) return stopAnalysis("照片超过 2500 万像素，请缩小后重试。");
    if (Math.max(width, height) > 16384) return stopAnalysis("图片边长过大，请先裁剪。");
    const bitmap = await createImageBitmap(selectedFile, {colorSpaceConversion: "none"});
    try {
      if (analysisTimeout !== run) return;
      pixels = resize(bitmap);
    } finally {
      bitmap.close();
    }
    worker ??= new Worker(new URL("./inference.js", import.meta.url), {type: "module"});
    worker.onerror = () => stopAnalysis("无法启动识别，请使用较新版本的浏览器并检查网络。");
    worker.onmessage = ({data}) => {
      if (data.error) return stopAnalysis(data.error);
      if (data.message) {
        elements.loadingStatus.textContent = data.message;
        return;
      }
      clearTimeout(run);
      gradcamUrl = heatmap(data.map);
      pixels = null;
      renderResult(data.result);
      elements.analyzeButton.disabled = false;
    };
    worker.postMessage({pixels: pixels.data, width, height});
  } catch {
    if (analysisTimeout === run) stopAnalysis("无法读取图片，请换一张清晰的 JPG、PNG 或 WebP 图片。");
  }
}

elements.cameraInput.addEventListener("change", (event) => selectFile(event.target.files[0]));
elements.fileInput.addEventListener("change", (event) => selectFile(event.target.files[0]));
elements.cameraButton.addEventListener("click", () => elements.cameraInput.click());
elements.fileButton.addEventListener("click", () => elements.fileInput.click());
elements.analyzeButton.addEventListener("click", analyze);
elements.cancelButton.addEventListener("click", () => {
  stopAnalysis("分析已取消，可以更换照片或重新开始。");
});
elements.replaceButton.addEventListener("click", () => elements.fileInput.click());
elements.newDiagnosisButton.addEventListener("click", resetDiagnosis);
elements.originalTab.addEventListener("click", () => setMediaView("original"));
elements.gradcamTab.addEventListener("click", () => setMediaView("gradcam"));

["dragenter", "dragover"].forEach((eventName) => {
  elements.dropField.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropField.classList.add("dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  elements.dropField.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropField.classList.remove("dragging");
  });
});

elements.dropField.addEventListener("drop", (event) => {
  if (event.dataTransfer.files.length) selectFile(event.dataTransfer.files[0]);
});

window.addEventListener("beforeunload", clearObjectUrls);
elements.modelVersion.textContent = "· V6";
if ("WebAssembly" in window && "Worker" in window) {
  elements.serviceState.className = "service-state ready";
} else {
  elements.serviceState.className = "service-state offline";
  elements.serviceLabel.textContent = "请更新浏览器";
  elements.analyzeButton.disabled = true;
}
