import * as ort from "./vendor/ort.wasm.bundle.min.mjs";
import { diseases } from "./diseases.js";

const size = 320;
const plane = size * size;
const labels = ["BrownRust", "Healthy", "Mildew", "Septoria", "YellowRust", "not_wheat"];
const keys = ["brown_rust", "healthy", "mildew", "septoria", "yellow_rust", "not_wheat"];
const mean = [0.485, 0.456, 0.406];
const std = [0.229, 0.224, 0.225];
const progress = (message, value, total) => postMessage({ message, value, total });
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = {
  wasm: new URL("./vendor/ort-wasm-simd-threaded.wasm", import.meta.url).href
};
let session;

async function load() {
  progress("正在下载 V6 模型，首次使用约需 49 MB");
  const response = await fetch(new URL("./wheat-v6.onnx", import.meta.url));
  if (!response.ok) throw new Error("model");
  const buffer = new Uint8Array(33666775);
  const reader = response.body.getReader();
  let offset = 0, last = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    buffer.set(value, offset);
    offset += value.byteLength;
    const percent = Math.floor(offset / buffer.length * 100);
    if (percent > last) progress("正在载入 V6 模型", percent, 100);
    last = percent;
  }
  if (offset !== buffer.length) throw new Error("model");
  progress("正在准备浏览器推理组件，请稍候");
  return ort.InferenceSession.create(buffer, {executionProviders: ["wasm"]});
}

function input(pixels, view) {
  const data = new Float32Array(3 * plane);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const sx = view === 1 ? size - 1 - x : view === 3 ? size - 1 - y : x;
      const sy = view === 2 ? size - 1 - y : view === 3 ? x : y;
      const j = 4 * (sy * size + sx);
      for (let c = 0; c < 3; c++) {
        data[c * plane + i] = (pixels[j + c] / 255 - mean[c]) / std[c];
      }
    }
  }
  return new ort.Tensor("float32", data, [1, 3, size, size]);
}

function quality(pixels, width, height) {
  const warnings = [];
  if (Math.min(width, height) < 224) warnings.push("分辨率较低，请靠近叶片重新拍摄。");
  const gray = new Float32Array(plane);
  let sum = 0, edges = 0;
  for (let i = 0; i < plane; i++) {
    const j = 4 * i;
    gray[i] = pixels[j] * 0.299 + pixels[j+1] * 0.587 + pixels[j+2] * 0.114;
    sum += gray[i];
  }
  for (let i = size + 1; i < plane - size - 1; i++) {
    if (i % size === 0 || i % size === size - 1) continue;
    const edge = 4 * gray[i] - gray[i-1] - gray[i+1] - gray[i-size] - gray[i+size];
    edges += edge * edge;
  }
  if (sum / plane < 45) warnings.push("画面偏暗，请在自然光下重新拍摄。");
  if (sum / plane > 225) warnings.push("画面可能过曝，请避开强反光。");
  if (edges / plane < 40) warnings.push("画面可能失焦，请保持手机稳定并对焦叶片。");
  return warnings;
}

self.onmessage = async ({ data: {pixels, width, height} }) => {
  try {
    session ??= await load();
    const scores = new Float32Array(6);
    let maps;
    for (let view = 0; view < 4; view++) {
      progress("正在本机分析叶片 · 第 " + (view + 1) + " / 4 次", view, 4);
      const result = await session.run({leaf: input(pixels, view)});
      if (!view) maps = result.maps.data.slice();
      result.scores.data.forEach((p, i) => { scores[i] += p / 4; });
      result.scores.dispose();
      result.maps.dispose();
    }
    const confidence = Math.max(...scores);
    const i = scores.indexOf(confidence);
    const item = diseases[keys[i]];
    const probabilities = labels.map((class_name, j) => ({
      class_name, display_name: diseases[keys[j]].zh, score: scores[j]
    })).sort((a, b) => b.score - a.score);
    postMessage({
      map: maps.slice(i * 100, i * 100 + 100),
      result: {
        ...item, confidence, low_confidence: confidence < 0.6, probabilities,
        display_name: item.zh, description: item.tip, prediction: labels[i], class_key: keys[i],
        image: {width, height, quality_warnings: quality(pixels, width, height)},
        model: {version: "V6", architecture: "EfficientNet-B2 + SpatialAttention", input_size: size},
        disclaimer: "仅用于辅助筛查。关注区域显示模型的判断依据，不代表病斑边界。请结合现场症状和当地植保意见。"
      }
    });
  } catch {
    postMessage({error: session ? "设备分析失败，请关闭其他标签页后重试。" : "无法加载模型，请检查网络，或更新浏览器后重试。"});
  }
};
