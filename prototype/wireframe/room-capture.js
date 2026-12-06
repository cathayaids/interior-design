import { createDraftStore, indexedDbBackend } from '/fast-route/lib/draft-store.js';
import { createSpaceCapture } from '/fast-route/lib/space-capture.js';
import { mountSpaceCapturePanel } from '/fast-route/lib/space-capture-panel.js';

const params = new URLSearchParams(location.search);
const projectId = params.get('project');
const roomId = params.get('room');
const main = document.querySelector('main');
const status = main.querySelector('[role="status"]');
const back = main.querySelector('a');

if (projectId && roomId) {
  back.href = '/?flow=generative#gather?' + new URLSearchParams({project:projectId});
  back.textContent = '返回空間資料';
  openRoom().catch(() => {
    status.textContent = '這台裝置無法開啟巡拍草稿，請返回空間資料再試。';
    main.replaceChildren(status, back);
  });
} else {
  status.textContent = '請從要拍的空間開啟巡拍。';
}

async function openRoom() {
  const store = createDraftStore({backend:indexedDbBackend(), local:localStorage});
  const project = await store.read(projectId);
  const room = project?.draft?.spaces?.find(item => item.id === roomId);
  if (!project?.gen || !room || !await store.touch(projectId)) {
    status.textContent = '這台裝置找不到這間房的草稿。請回原先的裝置開啟。';
    return;
  }
  if (project.draft.entry?.path === 'scan') back.href = '/?flow=quick#gather?' + new URLSearchParams({project:projectId});
  const scope = {projectId, gen:project.gen, roomId};
  const saved = await store.readRoomCapture(scope);
  const capture = createSpaceCapture({...scope, saved, commit:update => store.commitRoomCapture(scope, update)});
  const returnToRoom = () => location.replace(back.href);
  main.dataset.roomName = room.name;
  main.replaceChildren();
  const reviewRoom = () => location.replace(back.href + '&captureReview=' + encodeURIComponent(roomId));
  const panel = mountSpaceCapturePanel(main, {capture, onCancel:returnToRoom, onFinish:reviewRoom});
  main.querySelector('.space-capture-title')?.focus();
  if (saved?.phase === 'complete') await showSavedPhotos(store, scope, room, saved);
  addEventListener('pagehide', event => { if (!event.persisted) panel.dispose(); }, {once:true});
}

async function showSavedPhotos(store, scope, room, saved) {
  const byShot = new Map((room.capturePhotos ?? []).map(photo => [photo.captureShotId, photo.mediaId]));
  const images = await Promise.all(saved.frames.map(async (frame,index) => {
    const media = await store.readProjectMedia(byShot.get(frame.shotId), scope);
    if (!media?.blob) return null;
    const url = URL.createObjectURL(media.blob);
    const image = document.createElement('img');
    image.alt = '巡拍第 ' + (index + 1) + ' 張';
    image.src = url;
    image.loading = 'lazy';
    return image;
  }));
  const photos = document.createElement('section');
  photos.className = 'space-capture-saved';
  photos.setAttribute('aria-label','已保存的巡拍照片');
  photos.append(...images.filter(Boolean));
  if (photos.childElementCount) main.append(photos);
}
