// AD-113 (AD-047 §1.2, §6 step 2): the only owner of the open project's draft, the projects of this tab and the open
// project's id. Other modules read them (`draft`, `projects`, `projectId` are live bindings: importers see every change
// and cannot assign them) and change them only through the actions below. No DOM, no network, no other imports.
//   - A redraw is still asked for by the caller (render), as before the split: an action never redraws on its own.
//   - subscribe(): listeners hear each change after it is made (none yet; for later steps such as the 3D stage).

/** The open project's draft: replaced only by showProject (the address opened another project). */
export let draft = null;
/** The open project's id. It can move ahead of `draft` (a saved copy, another tab) until the next showProject. */
export let projectId = null;
/** The highest number given to a new project in this tab, so a new home is named after the next one. */
export let projectCount = 0;
/** id -> project ({id, name, page, draft, …}). Read it freely; add and remove projects with putProject / dropProject. */
export const projects = new Map();

const listeners = new Set();
/** Hear every change (the action's name and its arguments). Returns the call that stops listening. */
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function changed(action, ...args) {
  for (const listener of listeners) listener(action, ...args);
}

/** The state as one object, for code that wants a snapshot (tests, debugging). */
export const getState = () => ({draft, projects, projectId, projectCount});

/** The tab's first state: its projects (examples, demo homes) and the project the page opens on. */
export function startStore(entries, id) {
  projects.clear();
  for (const [key, project] of entries) projects.set(key, project);
  projectId = id;
  draft = projects.get(id)?.draft ?? null;
  projectCount = 0;
  changed('startStore', id);
}

/* ---------- projects ---------- */
export function putProject(id, project) {
  projects.set(id, project);
  changed('putProject', id);
  return projects;
}
export function dropProject(id) {
  const dropped = projects.delete(id);
  changed('dropProject', id);
  return dropped;
}
/** Point at another project; the draft follows on the next showProject (as `projectId = …` did). */
export function setProjectId(id) {
  projectId = id;
  changed('setProjectId', id);
  return id;
}
/** Show this project's draft (the redraw found the project the address means). */
export function showProject(project) {
  draft = project.draft;
  changed('showProject', project.id);
  return draft;
}
/** A project read from storage or another tab carries a number: new homes are numbered after it. */
export function noteProjectNumber(number) {
  projectCount = Math.max(projectCount, number);
  changed('noteProjectNumber', number);
  return projectCount;
}
/** The number for a new home in this tab. */
export function nextProjectNumber() {
  projectCount += 1;
  changed('nextProjectNumber', projectCount);
  return projectCount;
}

/* ---------- the open draft ---------- */
/** Set fields of the draft (Object.assign). */
export function setDraft(patch) {
  Object.assign(draft, patch);
  changed('setDraft', patch);
}
/** Set one field and give the value back, as an assignment does (`a = draft.x = 1`). */
export function putDraft(key, value) {
  draft[key] = value;
  changed('putDraft', key, value);
  return value;
}
/** Add to a number field (`draft.layoutVersion++`, `draft.quizStep += n`). Gives the value it had before. */
export function bumpDraft(key, by = 1) {
  const was = draft[key];
  draft[key] = was + by;
  changed('bumpDraft', key, by);
  return was;
}
/** A change inside a field (a Set, a list, an AI plan item): `fn(draft)` makes it; its result is given back. */
export function changeDraft(fn) {
  const result = fn(draft);
  changed('changeDraft', fn);
  return result;
}
/** Pick a piece in the editor: the same inspector opens in the plan and the 3D view (AD-042: one selection). */
export function selectPiece(key) {
  setDraft({editItem:key, pieceActive:true, panelTab:'選中', editTab:'', editMessage:''});
}
