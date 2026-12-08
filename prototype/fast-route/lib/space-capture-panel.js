const CONSTRAINTS = {video:{facingMode:{ideal:'environment'}, width:{ideal:1280}}, audio:false};
const SAMPLE_INTERVAL = 120;
const CAPTURE_INTERVAL = 650;
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const CAMERA_TARGET_BYTES = 200 * 1024;
const STYLE_URL = new URL('./space-capture-panel.css', import.meta.url).href;
const QUALITY = {
  'awaiting-frame':'相機畫面準備中',
  'hold-still':'對準房間，穩住一下就會自動拍',
  moving:'畫面變動太快，先停一下',
  dark:'太暗了，開燈或轉向亮一點的地方',
  overexposed:'畫面太亮了，移開直射光再試',
  'low-coverage':'請讓房間填滿畫面',
  'invalid-frame':'暫時無法讀取畫面',
  duplicate:'換個角度，拍到房間的另一側',
  ready:'穩住，正在準備拍攝',
  full:'已拍滿，接著查看這次拍的照片',
};
const FAILURES = {
  ...QUALITY,
  duplicate:'這張和已存照片很相似，請換個角度',
  'invalid-file':'請選擇 12 MB 以下的 JPG、PNG 或 WebP 照片',
  'storage-error':'這次沒有存好。請清出一些空間後再試',
  conflict:'其他分頁已更新這間房的巡拍。請重新開啟，再繼續',
  'invalid-snapshot':'這份巡拍紀錄目前無法開啟',
  'too-few-frames':'再加入不同角度的照片，就能完成巡拍',
};
let panelNumber = 0;

function addStyles(document) {
  if (document.head.querySelector('link[data-space-capture-panel]')) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = STYLE_URL;
  css.dataset.spaceCapturePanel = '';
  document.head.append(css);
}

function drawSized(canvas, image, width, height, limit) {
  if (!width || !height) return null;
  const scale = Math.min(1, limit / Math.max(width, height));
  const w = Math.max(16, Math.round(width * scale)), h = Math.max(12, Math.round(height * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const context = canvas.getContext('2d', {willReadFrequently:true});
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context;
}

/** Adapt JPEG quality to the capture budget without touching a selected photo's original bytes. */
export async function encodeCaptureStill(canvas) {
  let bytes = null;
  for (const quality of [.86,.76,.66,.56]) {
    const frame = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',quality));
    if (!frame) break;
    bytes = frame;
    if (frame.size <= CAMERA_TARGET_BYTES) break;
  }
  return bytes;
}

const stopTracks = stream => { for (const track of stream?.getTracks() ?? []) track.stop(); };

/**
 * Same-device C5 capture. The camera request only runs from the explicit camera button. It needs HTTPS and a
 * top-level Permissions-Policy allowing camera=(self); a blocked site can still use the file input.
 * Set the host's data-room-name to display the current room. Callbacks receive the durable local snapshot.
 * Cross-device QR and measurement are separate flows.
 */
export function mountSpaceCapturePanel(container, {capture, onFinish, onCancel, openStream} = {}) {
  const document = container.ownerDocument;
  const window = document.defaultView;
  const getStream = openStream ?? (constraints => {
    if (!window.navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
    return window.navigator.mediaDevices.getUserMedia(constraints);
  });
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const button = (text, kind, action) => {
    const node = element('button', 'button ' + kind, text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

  addStyles(document);
  const panel = element('section', 'space-capture-panel');
  const title = element('h2', 'space-capture-title', '拍一圈');
  title.id = 'space-capture-heading-' + ++panelNumber;
  title.tabIndex = -1;
  panel.setAttribute('aria-labelledby', title.id);
  // 12/08 C2m1 (NMS11_Scanning): the camera fills the screen; ✕, the room and the count sit on top, a ring of one
  // segment per photo shows what is done, and the bottom sheet holds the last photos and 拍好了.
  const svgNS = 'http://www.w3.org/2000/svg';
  const leave = button('', 'space-capture-leave', () => { void leaveCapture(); });
  leave.setAttribute('aria-label', '離開');
  leave.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const head = element('header', 'space-capture-head');
  const stage = element('div', 'space-capture-stage');
  const video = element('video', 'space-capture-video');
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('aria-hidden', 'true');
  const ring = document.createElementNS(svgNS, 'svg');
  ring.setAttribute('class', 'space-capture-ring');
  ring.setAttribute('viewBox', '0 0 220 220');
  ring.setAttribute('aria-hidden', 'true');
  const room = element('span', 'space-capture-room', container.dataset.roomName?.trim());
  room.hidden = !room.textContent;
  const count = element('span', 'space-capture-count');
  const note = element('p', 'space-capture-hint');
  note.setAttribute('role', 'status');
  note.tabIndex = -1;
  stage.append(video, ring, note);
  head.append(leave, room, count);
  const progress = element('progress', 'space-capture-progress');
  progress.setAttribute('aria-label', '本房間已存照片');
  const cameraButton = button('開啟相機', 'secondary', () => {
    if (camera === 'live' && autoBlocked) { autoBlocked = false; notice = ''; update(); }
    else void requestCamera();
  });
  const files = element('input');
  files.type = 'file';
  files.accept = 'image/jpeg,image/png,image/webp';
  files.multiple = true;
  files.hidden = true;
  files.setAttribute('aria-label', '選擇空間照片');
  const select = button('選擇照片', 'secondary', () => {
    stopCamera();
    notice = '';
    update();
    files.click();
  });
  const done = button('拍好了', 'primary', () => { void finishCapture(); });
  const controls = element('div', 'space-capture-controls');
  controls.append(cameraButton, files, select, done);
  const thumbs = element('div', 'space-capture-thumbs');
  thumbs.setAttribute('aria-hidden', 'true');
  const saved = element('span');
  const guidance = element('p', 'space-capture-guidance');
  guidance.append(element('span', '', '穩住就自動拍，照片存在這支手機'), saved);
  const strip = element('div', 'space-capture-strip');
  strip.append(thumbs, guidance);
  const sheet = element('div', 'space-capture-sheet');
  sheet.append(strip, controls);
  panel.append(title, stage, head, progress, sheet);
  container.append(panel);

  const sample = document.createElement('canvas');
  const still = document.createElement('canvas');
  let disposed = false, transitioning = false, camera = 'off', stream = null, timer = null, generation = 0;
  let job = null, notice = '', autoBlocked = false, conflict = false, lastAuto = -Infinity;
  const shots = [];   // object URLs of the photos added on this visit, newest last (the sheet shows three)
  function addThumb(blob) {
    shots.push(window.URL.createObjectURL(blob));
    while (shots.length > 3) window.URL.revokeObjectURL(shots.shift());
    thumbs.replaceChildren(...shots.map(url => { const image = element('img'); image.alt = ''; image.src = url; return image; }));
  }
  let ringShape = '';
  function drawRing(total, filled, current) {
    const shape = total + ':' + filled + ':' + current;
    if (shape === ringShape) return;
    ringShape = shape;
    const point = degrees => { const r = (degrees - 90) * Math.PI / 180; return (110 + 100 * Math.cos(r)).toFixed(1) + ' ' + (110 + 100 * Math.sin(r)).toFixed(1); };
    const step = 360 / Math.max(1, total);
    ring.replaceChildren(...Array.from({length:total}, (_, index) => {
      const arc = document.createElementNS(svgNS, 'path');
      arc.setAttribute('d', 'M' + point(index * step + 4) + ' A100 100 0 0 1 ' + point((index + 1) * step - 4));
      arc.setAttribute('class', index < filled ? 'done' : index === filled && current ? 'now' : 'left');
      return arc;
    }));
  }

  function update() {
    if (disposed) return;
    const state = capture.status();
    const complete = state.phase === 'complete';
    const full = state.count >= state.maximum;
    const waiting = transitioning || Boolean(job) || state.busy;
    panel.dataset.camera = camera;
    panel.dataset.quality = camera === 'live' ? state.quality : 'idle';
    setText(count, '已拍 ' + state.count + '/' + state.maximum);
    count.classList.toggle('some', state.count > 0);
    drawRing(state.maximum, state.count, camera === 'live' && !full);
    setText(saved, '已存 ' + state.count + ' 張');
    progress.max = state.maximum;
    progress.value = state.count;
    progress.setAttribute('aria-valuetext', state.count + ' 張已存，上限 ' + state.maximum + ' 張');
    const prompt = state.error === 'invalid-snapshot' ? FAILURES['invalid-snapshot']
      : complete ? '這次的照片已存好，可以回去補上實際量得的尺寸'
      : full ? QUALITY.full
      : camera === 'opening' ? '正在等待相機開啟'
      : camera === 'live' ? QUALITY[state.quality] ?? QUALITY['awaiting-frame']
      : state.phase === 'paused' ? '可繼續拍攝，或選擇這間房的照片'
      : '對準這間房拍一圈，也可以直接選擇照片';
    setText(note, notice || prompt);
    const retry = camera === 'live' && autoBlocked;
    cameraButton.hidden = camera === 'live' && !retry;
    cameraButton.disabled = waiting || camera === 'opening' || complete || full || conflict || state.error === 'invalid-snapshot';
    setText(cameraButton, retry ? '再試一次' : state.phase === 'paused' ? '繼續拍攝' : '開啟相機');
    select.hidden = camera === 'live';   // the board's live screen has only 拍好了; ✕ pauses and leaves
    select.disabled = files.disabled = waiting || complete || full || conflict || state.error === 'invalid-snapshot';
    done.disabled = waiting || conflict || state.error === 'invalid-snapshot' || state.count < state.minimum;
    setText(done, complete ? '回到空間條件' : '拍好了');
    leave.disabled = transitioning;
  }

  function stopCamera() {
    generation++;
    window.clearInterval(timer);
    timer = null;
    for (const track of stream?.getTracks() ?? []) track.removeEventListener('ended', onStreamEnded);
    stopTracks(stream);
    stream = null;
    video.srcObject = null;
    camera = 'off';
    autoBlocked = false;
  }

  function reportFailure(reason) {
    notice = FAILURES[reason] ?? '目前無法繼續，請再試一次';
    if (reason === 'conflict') {
      conflict = true;
      stopCamera();
    }
  }

  async function ensureSession() {
    const {phase} = capture.status();
    if (phase === 'capturing') return true;
    if (phase === 'complete') return false;
    const result = await (phase === 'paused' ? capture.resume() : capture.start());
    if (!result.ok) reportFailure(result.reason);
    return result.ok;
  }

  function run(task) {
    job = task().catch(() => { notice = '這次無法處理照片，請再試一次'; });
    update();
    return job.finally(() => { job = null; update(); });
  }

  async function requestCamera() {
    if (disposed || transitioning || camera !== 'off' || job) return;
    const startedWithFocus = document.activeElement === cameraButton;
    const token = ++generation;
    camera = 'opening';
    notice = '';
    update();
    try {
      // Keep this call on the user activation; a save or preload before requesting camera can lose it.
      const opened = await getStream(CONSTRAINTS);
      if (disposed || token !== generation) { stopTracks(opened); return; }
      stream = opened;
      const tracks = stream.getVideoTracks();
      if (!tracks.length) throw new Error('Camera has no video track');
      for (const track of tracks) track.addEventListener('ended', onStreamEnded, {once:true});
      await run(async () => {
        if (!await ensureSession() && token === generation) stopCamera();
      });
      if (disposed || token !== generation) return;
      video.srcObject = opened;
      await video.play();
      if (disposed || token !== generation) return;
      const shouldFocus = startedWithFocus && (document.activeElement === cameraButton || document.activeElement === document.body);
      camera = 'live';
      lastAuto = -Infinity;
      timer = window.setInterval(tick, SAMPLE_INTERVAL);
      tick();
      if (shouldFocus) note.focus({preventScroll:true});
    } catch (error) {
      if (disposed || token !== generation) return;
      stopCamera();
      notice = ['NotAllowedError', 'SecurityError'].includes(error?.name)
        ? '目前未能使用相機權限。可以在瀏覽器允許相機，或選擇照片繼續'
        : '目前無法開啟相機。可以選擇照片繼續';
    } finally { update(); }
  }

  function imageDataFrom(image, width, height) {
    const context = drawSized(sample, image, width, height, 192);
    return context?.getImageData(0, 0, sample.width, sample.height) ?? null;
  }

  async function readImage(file) {
    const url = window.URL.createObjectURL(file);
    try {
      const image = new window.Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = url;
      });
      return imageDataFrom(image, image.naturalWidth, image.naturalHeight);
    } finally { window.URL.revokeObjectURL(url); }
  }

  function tick() {
    if (disposed || document.hidden || camera !== 'live' || video.readyState < 2) return;
    let data;
    try { data = imageDataFrom(video, video.videoWidth, video.videoHeight); }
    catch { stopCamera(); notice = QUALITY['invalid-frame'] + '，可以改選照片'; update(); return; }
    const state = capture.observe(data);
    update();
    if (state.canCapture && !job && !transitioning && !autoBlocked && window.performance.now() - lastAuto >= CAPTURE_INTERVAL) {
      lastAuto = window.performance.now();
      const token = generation;
      void run(async () => {
        let frame, data;
        try {
          drawSized(still, video, video.videoWidth, video.videoHeight, 1280);
          frame = await encodeCaptureStill(still);
          if (!frame) throw new Error('No captured image');
          data = await readImage(frame);
        } catch {
          if (!disposed && token === generation) {
            autoBlocked = true;
            notice = '這次沒能拍下畫面，請再試一次';
          }
          return;
        }
        if (disposed || camera !== 'live' || token !== generation) return;
        const accepted = await capture.addFrame(frame, {imageData:data, source:'camera'});
        if (accepted.ok) {
          addThumb(frame);
          notice = '';
          if (accepted.status.count === accepted.status.maximum) stopCamera();
        } else if (accepted.reason === 'storage-error' || accepted.reason === 'conflict') {
          autoBlocked = true;
          reportFailure(accepted.reason);
        }
      });
    }
  }

  files.addEventListener('change', () => {
    const selected = Array.from(files.files ?? []);
    files.value = '';
    if (!selected.length || disposed || job || transitioning || conflict) return;
    const restoreFocus = document.activeElement === select;
    stopCamera();
    notice = '';
    void run(async () => {
      if (!await ensureSession()) return;
      for (const file of selected) {
        if (disposed || transitioning || !capture.status().canAddFile) break;
        if (file.size > MAX_FILE_BYTES || !files.accept.split(',').includes(file.type)) { reportFailure('invalid-file'); continue; }
        let data;
        try { data = await readImage(file); } catch { reportFailure('invalid-file'); continue; }
        if (disposed || transitioning) break;
        const accepted = await capture.addFrame(file, {imageData:data, source:'file'});
        if (accepted.ok) { addThumb(file); notice = '已存第 ' + accepted.status.count + ' 張照片'; }
        else reportFailure(accepted.reason);
        if (conflict) break;
        update();
      }
    }).then(() => {
      if (!disposed && restoreFocus && document.activeElement === document.body) {
        (select.disabled ? done : select).focus({preventScroll:true});
      }
    });
  });

  async function pauseCapture(exit = false) {
    if (disposed || transitioning) return;
    transitioning = true;
    stopCamera();
    notice = '';
    update();
    await job;
    if (disposed) return;
    if (capture.status().phase === 'capturing') {
      const result = await capture.pause();
      if (!result.ok) reportFailure(result.reason);
    }
    transitioning = false;
    update();
    if (exit && !disposed) onCancel?.(capture.snapshot());
  }
  function leaveCapture() { return pauseCapture(true); }

  async function finishCapture() {
    if (disposed || transitioning || job || conflict) return;
    transitioning = true;
    stopCamera();
    notice = '';
    update();
    try {
      if (capture.status().phase !== 'complete') {
        if (!await ensureSession() || disposed) return;
        const result = await capture.finish();
        if (!result.ok) { reportFailure(result.reason); return; }
      }
      if (!disposed) onFinish?.(capture.snapshot());
    } finally { transitioning = false; update(); }
  }

  function onStreamEnded() {
    void pauseCapture().then(() => {
      if (disposed) return;
      notice ||= '相機已中斷。可以繼續拍攝或選擇照片';
      update();
    });
  }
  function onVisibility() {
    if (document.hidden && camera !== 'off') void pauseCapture();
  }
  function onPageHide() {
    if (camera !== 'off') void pauseCapture();
  }

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  update();
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      stopCamera();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      panel.remove();
      for (const url of shots.splice(0)) window.URL.revokeObjectURL(url);
    },
  };
}
