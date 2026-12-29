import { diseases } from "./diseases.js";

const byId = id => document.getElementById(id);
document.querySelectorAll("dialog").forEach(dialog => {
  const close = byId("close").content.firstElementChild.cloneNode(true);
  close.onclick = () => dialog.close();
  dialog.append(close);
  dialog.addEventListener("click", e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
});
document.querySelectorAll("[data-open]").forEach(button => {
  button.setAttribute("aria-haspopup", "dialog");
  button.onclick = () => byId(button.dataset.open).showModal();
});

byId("atlasLink").onclick = () => {
  byId("atlasTitle").focus({preventScroll:true});
  byId("atlasTitle").scrollIntoView({block:"center", behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});

};
const specimens = [
  ["yellow_rust","黄斑成条"],
  ["brown_rust","橙褐色圆斑"],
  ["mildew","白色粉层"],
  ["septoria","黄褐色病斑"]
];
let current = 0;
function describe(index) {
  current = (index + specimens.length) % specimens.length;
  const item = diseases[specimens[current][0]];
  byId("specimenTitle").textContent = item.zh;
  byId("latin").textContent = item.pathogen;
  byId("sign").textContent = item.tip;
  byId("care").textContent = item.prevention;
  document.querySelector(".detail-head .sample").style.setProperty("--position", current * 100 / 3 + "%");
}
specimens.forEach(([key, sign], i) => {
  const button = document.createElement("button");
  button.innerHTML = '<span class="sample" aria-hidden="true"></span><span><b></b><small></small></span>';
  button.querySelector("b").textContent = diseases[key].zh;
  button.querySelector("b").append(byId("next").querySelector("svg").cloneNode(true));
  button.querySelector("small").textContent = sign;
  button.style.setProperty("--position", i * 100 / 3 + "%");
  button.setAttribute("aria-haspopup", "dialog");
  button.onclick = () => {
    describe(i);
    byId("specimen").showModal();
  };
  document.querySelector(".specimens").append(button);
});
byId("specimenTitle").setAttribute("aria-live", "polite");
byId("next").onclick = () => describe(current + 1);
byId("prev").onclick = () => describe(current - 1);

// Map the lens to the same point of the cover-cropped 4:3 field at every size.
const field = document.querySelector(".field");
const scope = byId("scope");
const lens = byId("lens");
const glass = lens.querySelector(".glass");
const zoom = byId("zoom");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const follow = matchMedia("(min-width:801px) and (any-hover:hover) and (any-pointer:fine) and (prefers-reduced-motion:no-preference)");
let drawLens;
let x, y, magnification = 2, drag, frame, target, lastTime;
let cx, cy;
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));

// A single illustration per visit, separate from uploaded photos and V6 predictions.
const surprise = Math.floor(Math.random() * specimens.length);
const [spotKey, symptom] = specimens[surprise];
const spotName = diseases[spotKey].zh;
const spotAcross = .65 + Math.random() * .28;
const spotDown = Math.random() - .5;
const caption = scope.querySelector(".drag-caption");
const discovery = byId("discovery");
const hint = byId("searchHint");
scope.style.setProperty("--position", surprise * 100 / (specimens.length - 1) + "%");
discovery.onclick = () => {
  describe(surprise);
  byId("specimen").showModal();
};
function inspectSpot(startX, startY, limitX, limitY, radius) {
  // Pick the farther side of the reachable area even when the photo is cropped.
  const left = limitX(0), right = limitX(Infinity);
  const side = startX - left > right - startX ? left : right;
  const px = startX + (side - startX) * spotAcross;
  // A straight horizontal sweep also works with a keyboard or on a tall screen.
  const py = limitY(startY + spotDown * Math.min(radius * .8, Math.abs(px - startX)));
  const dx = px - cx, dy = py - cy;
  scope.style.setProperty("--spot-x", px + "px");
  scope.style.setProperty("--spot-y", py + "px");
  const reach = Math.min(radius * .57, Math.hypot(px - startX, py - startY) * .8);
  const hit = x != null && Math.hypot(dx,dy) <= reach;
  scope.classList.toggle("on-spot", hit);
  if (discovery.hidden) {
    const clue = "用方向键向" + (side === left ? "左" : "右") + "移动镜片，寻找光点处的病斑示例。";
    if (hint.textContent !== clue) hint.textContent = clue;
  }
  scope.style.setProperty("--dx", dx + "px");
  scope.style.setProperty("--dy", dy + "px");
  scope.style.setProperty("--power", magnification / 2);
  if (!hit || !discovery.hidden) return;
  byId("foundName").textContent = spotName + "示例";
  discovery.setAttribute("aria-label", spotName + "示例，" + symptom + "，查看病害详情");
  caption.hidden = true;
  discovery.hidden = false;
  hint.textContent = "找到" + spotName + "示例：" + symptom + "。按 Tab 查看详情。";
}

function paint(now) {
  frame = null;
  const r = scope.getBoundingClientRect(), f = field.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const radius = lens.offsetWidth / 2;

  const w = Math.max(f.width, f.height * 4 / 3), h = w * .75;
  const position = getComputedStyle(field);
  const left = (f.width - w) * parseFloat(position.backgroundPositionX) / 100;
  const top = (f.height - h) * parseFloat(position.backgroundPositionY) / 100;
  const start = f.left + left + w * (f.left ? .545 : .53) - r.left;
  const limitX = value => clamp(value, radius + 2, r.width - radius - 14);
  const limitY = value => clamp(value, radius + 2, r.height - radius - (follow.matches ? 62 : 50));
  cx = limitX(x == null ? start : x * r.width);
  cy = limitY(y == null ? r.height * .46 : y * r.height);
  if (target) {
    const dx = limitX(target.x - r.left) - cx;
    const dy = limitY(target.y - r.top) - cy;
    // Ease only the mouse path. Keep the optical sample locked to the visible center.
    const settled = Math.hypot(dx, dy) < .5;
    const step = settled ? 1 : 1 - Math.exp(-Math.max(1, now - lastTime) / 34);
    lastTime = now;
    cx += dx * step;
    cy += dy * step;
    x = cx / r.width;
    y = cy / r.height;
    if (settled) target = null;
    else schedule();
  }
  inspectSpot(limitX(start), limitY(r.height * .46), limitX, limitY, radius);
  const sx = r.left + cx - f.left - left;
  const sy = r.top + cy - f.top - top;
  const size = scale => w * scale + "px " + h * scale + "px";
  const offset = scale => (radius - sx * scale) + "px " + (radius - sy * scale) + "px";
  scope.style.setProperty("--cx", cx + "px");
  scope.style.setProperty("--cy", cy + "px");
  glass.style.backgroundSize = size(magnification);
  glass.style.backgroundPosition = offset(magnification);
  const edge = 1 + (magnification - 1) * .55;
  glass.style.setProperty("--rim-size", size(edge));
  glass.style.setProperty("--rim-position", offset(edge));
  const angle = (cx / r.width - .45) * 48 + (cy / r.height - .46) * 32;
  glass.style.setProperty("--angle", reduceMotion.matches ? "0deg" : angle + "deg");
  drawLens?.(sx / w, sy / h, radius / w, radius / h, radius, magnification,
    reduceMotion.matches ? 0 : angle * Math.PI / 180);
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(paint);
}
const observer = new ResizeObserver(schedule);
[field,scope,lens].forEach(el => observer.observe(el));
function updateMode() {
  target = null;
  scope.classList.toggle("following", follow.matches);
  caption.querySelector("span").textContent = follow.matches ? "移动鼠标找光点" : "拖动镜片找光点";
  schedule();
}
follow.addEventListener("change", updateMode);
updateMode();
scope.onpointermove = e => {
  if (!follow.matches || e.pointerType !== "mouse" || drag || e.buttons) return;
  if (e.target.closest(".lens-controls")) {
    target = null;
    return;
  }
  if (!target) lastTime = performance.now() - 16;
  target = {x:e.clientX, y:e.clientY};
  schedule();
};
scope.onpointerleave = () => { target = null; };
lens.onpointerdown = e => {
  if (e.button !== 0 || !e.isPrimary) return;
  target = null;
  const box = lens.getBoundingClientRect();
  drag = {dx:e.clientX - box.left - box.width/2, dy:e.clientY - box.top - box.height/2};
  lens.setPointerCapture(e.pointerId);
};
lens.onpointermove = e => {
  if (!drag || !lens.hasPointerCapture(e.pointerId)) return;
  const r = scope.getBoundingClientRect();
  x = clamp((e.clientX - r.left - drag.dx)/r.width,0,1);
  y = clamp((e.clientY - r.top - drag.dy)/r.height,0,1);
  schedule();
};
lens.onlostpointercapture = () => { drag = null; };
zoom.title = "点击切换倍率，拖动或用方向键移动放大镜";
zoom.onclick = () => {
  magnification = magnification === 2 ? 3 : magnification === 3 ? 1.5 : 2;
  zoom.textContent = magnification.toFixed(1) + "×";
  zoom.setAttribute("aria-label", "当前放大 " + magnification + " 倍，点击切换，方向键移动放大镜");
  schedule();
};
zoom.onkeydown = e => {
  const delta = {ArrowUp:[0,-18], ArrowDown:[0,18], ArrowLeft:[-18,0], ArrowRight:[18,0]}[e.key];
  if (!delta) return;
  e.preventDefault();
  target = null;
  cx += delta[0];
  cy += delta[1];
  x = cx / scope.clientWidth;
  y = cy / scope.clientHeight;
  schedule();
};

// Optical layer only. It samples the public field photo, never a selected file.
// The CSS lens underneath remains usable without WebGL or on context loss.
async function prepareLens() {
  const photo = new Image();
  photo.src = new URL("./wheat.webp", import.meta.url).href;
  await photo.decode();
  const surface = document.createElement("canvas");
  surface.setAttribute("aria-hidden", "true");
  const gl = surface.getContext("webgl2", {alpha:false, antialias:false, depth:false});
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < photo.width) return;
  const program = gl.createProgram();
  function shader(type, source) {
    const item = gl.createShader(type);
    gl.shaderSource(item, source);
    gl.compileShader(item);
    gl.attachShader(program, item);
    gl.deleteShader(item);
  }
  shader(gl.VERTEX_SHADER, `#version 300 es
    out vec2 point;
    void main() {
      vec2 v = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
      gl_Position = vec4(v, 0., 1.);
      point = vec2(v.x, -v.y);
    }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec2 point;
    uniform sampler2D fieldPhoto;
    uniform vec4 spot;
    uniform float zoom, tilt;
    out vec4 color;
    void main() {
      float r = min(length(point), 1.);
      vec2 dir = point / max(r, .001);
      // A shallow convex center rolls into a steeper, dispersive glass edge.
      float rim = smoothstep(.83, 1., r);
      float radial = r / zoom * (1. + .24 * r*r*r*r);
      radial += (.94 - radial) * rim - .15 * sin(3.14159 * rim);
      vec2 ray = dir * spot.zw;
      vec2 uv = spot.xy + ray * radial;
      vec2 fringe = ray * (.003 * r*r + .014 * sin(rim * 3.14159));
      vec3 rgb = vec3(texture(fieldPhoto, uv + fringe).r,
                      texture(fieldPhoto, uv).g,
                      texture(fieldPhoto, uv - fringe).b);
      vec2 light = vec2(cos(tilt - 2.25), sin(tilt - 2.25));
      float facing = dot(dir, light);
      float shine = pow(abs(facing), 9.) * smoothstep(.92, .99, r);
      float arc = exp(-pow(abs(r-.982)*70.,2.)) * (.1 + .65 * pow(abs(facing),4.));
      float glint = smoothstep(.38, 1., dot(point, light)) * .19;
      rgb = (rgb - .38) * 1.1 + .39;
      rgb *= 1. - .32 * sin(rim * 3.14159);
      color = vec4(rgb + vec3(.96,1.,.97) * (glint + shine*.44 + arc), 1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
  if (gl.getError() !== gl.NO_ERROR) return;
  const spot = gl.getUniformLocation(program, "spot");
  const power = gl.getUniformLocation(program, "zoom");
  const tilt = gl.getUniformLocation(program, "tilt");
  surface.addEventListener("webglcontextlost", () => {
    drawLens = null;
    glass.classList.remove("refracting");
    surface.remove();
  });
  drawLens = (u, v, rx, ry, radius, scale, angle) => {
    const size = Math.round(2 * radius * Math.min(devicePixelRatio, 2));
    if (surface.width !== size || surface.height !== size) {
      surface.width = surface.height = size;
      gl.viewport(0, 0, size, size);
    }
    gl.uniform4f(spot, u, v, rx, ry);
    gl.uniform1f(power, scale);
    gl.uniform1f(tilt, angle);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!surface.isConnected) {
      glass.append(surface);
      glass.classList.add("refracting");
    }
  };
  schedule();
}
prepareLens().catch(() => { /* Keep the CSS lens on unsupported devices. */ });
