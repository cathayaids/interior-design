// #102 WP3-B stand-in for the Owner's /api/photo-render (tests and replays only; never calls a model). It follows the
// agreed contract: a per-room allowance of 3, one action ticket per press (a used or stale ticket is 409), a request
// in doubt kept as uncertain until settled, results as image bytes. `plan` decides how each generate ends.
import { randomUUID, createHash } from 'node:crypto';

export function createPhotoRenderFixture({image, plan = () => 'succeeded'} = {}) {
  const projects = new Map();   // projectId → {key, rooms:Map(roomId → room)}
  const calls = [];
  const fixture = {calls, plan, enabled:true};
  const roomOf = (project, roomId) => {
    if (!project.rooms.has(roomId)) project.rooms.set(roomId, {mediaId:null, sha:null, requests:[], token:randomUUID()});
    return project.rooms.get(roomId);
  };
  const remaining = room => 3 - room.requests.filter(item => item.state !== 'failed_no_image').length;
  const open = room => room.requests.some(item => ['dispatching', 'uncertain'].includes(item.state));
  const view = room => ({remaining:remaining(room), actionToken:remaining(room) > 0 && !open(room) ? room.token : null,
    requests:room.requests.filter(item => item.state !== 'failed_no_image').concat(room.requests.filter(item => item.state === 'failed_no_image').slice(-1))});
  /** @returns {{status:number, json?:object, body?:Buffer, contentType?:string}} */
  fixture.handle = ({method, url, headers, body}) => {
    const query = new URL(url, 'http://local').searchParams;
    const action = query.get('action');
    calls.push({action, method, query:Object.fromEntries(query), body:body && {...body, data:body.data ? body.data.length : undefined}});
    if (action === 'availability') return {status:200, json:{enabled:fixture.enabled}};
    const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(headers.authorization ?? '')?.[1];
    if (!key) return {status:401, json:{error:'auth'}};
    if (action === 'register') {
      let projectId = body.projectId;
      if (!projectId) { projectId = 'p_' + createHash('sha256').update(body.importId + key).digest('base64url').slice(0, 22); projects.set(projectId, projects.get(projectId) ?? {key, rooms:new Map()}); }
      const project = projects.get(projectId);
      if (!project || project.key !== key) return {status:403, json:{error:'auth'}};
      const room = roomOf(project, body.roomId);
      if (room.mediaId !== body.mediaId || room.sha !== body.sourceSha256) { Object.assign(room, {mediaId:body.mediaId, sha:body.sourceSha256}); room.token = randomUUID(); }
      return {status:200, json:{projectId}};
    }
    const project = projects.get(query.get('projectId') ?? body?.projectId);
    if (!project || project.key !== key) return {status:403, json:{error:'auth'}};
    const room = roomOf(project, query.get('roomId') ?? body?.roomId);
    if (action === 'status') return {status:200, json:view(room)};
    if (action === 'result') {
      const request = room.requests.find(item => item.requestId === query.get('requestId') && item.state === 'succeeded');
      return request ? {status:200, body:image, contentType:'image/jpeg'} : {status:404, json:{error:'missing'}};
    }
    if (action === 'generate') {
      if (remaining(room) <= 0) return {status:429, json:{error:'room_limit'}};
      if (body.actionToken !== room.token || open(room) || body.mediaId !== room.mediaId) return {status:409, json:{error:'stale'}};
      const step = fixture.plan(body);
      if (['daily_limit', 'unavailable'].includes(step)) return {status:429, json:{error:step}};
      room.token = randomUUID();
      // 'interrupted': the service took the request, then the answer broke (a 503); status shows it in doubt.
      const request = {requestId:randomUUID(), state:step === 'interrupted' ? 'dispatching' : step, mediaId:body.mediaId, styleId:body.styleId, createdAt:Date.now()};
      room.requests.push(request);
      if (step === 'interrupted') return {status:503, json:{error:'unavailable'}};
      return {status:['dispatching', 'uncertain'].includes(step) ? 202 : 200, json:{...view(room), request}};
    }
    return {status:400, json:{error:'action'}};
  };
  /** Settle a request in doubt (as the service would later). */
  fixture.finish = (state = 'succeeded') => {
    for (const project of projects.values()) for (const room of project.rooms.values())
      for (const item of room.requests) if (['dispatching', 'uncertain'].includes(item.state)) item.state = state;
  };
  return fixture;
}

/** Wire the fixture to a Playwright page. */
export async function routePhotoRender(page, fixture) {
  await page.route(/\/api\/photo-render(\?|$)/, async route => {
    const request = route.request();
    let body;
    try { body = request.postDataJSON(); } catch { body = undefined; }
    const answer = fixture.handle({method:request.method(), url:request.url(), headers:await request.allHeaders(), body});
    await fixture.beforeRespond?.(new URL(request.url()).searchParams.get('action'));
    await route.fulfill(answer.body ? {status:answer.status, body:answer.body, contentType:answer.contentType} : {status:answer.status, json:answer.json});
  });
}
