// AD-113 (AD-047 §6 step 2): the shape of a fresh draft (the defaults a project and an older saved draft start from).

export const briefTags = ['靜謐橡木', '收納都藏起來', '米白為主', '一個重點色', '淺色地板'];

export const newDraft = () => ({
  room: 0, style: 0, shot: 0, roomSizes: new Map(), zoomIndex: 1, editZoomIndex: 1, editRoomSize: false,
  filter: '', regFilter: 'all', fengFilter: 'all', view: '實景', wholeView: '等角', sceneMode:'orbit',
  changedRooms: new Set(), chairChanged: false, pickedColourways: [], materialTier: 'base', libItem: 'chair',
  idea: '', referenceRound:0, referenceVotes:new Map(), referenceSeen:new Set(), planCycle:'month', planTier:1, planReturn:'result',
  tuneMessage: '', photos: [], supplementalPhotos: [], source: null, pendingSource: null, mepFile: '',
  houseAge: null, excludedQuoteKeys: new Set(), signedIn: false,
  windowType: '落地窗', scan: {len:562, wid:471, ceil:285, beam:242},
  appliedLayout: false, changes: [], layoutVersion: 1, removed: new Set(), positions:{}, editMode:'3d', own: [],
  edits: null, history: [], future: [], confirmReset: false, aiPlan: null,
  aiText: '', aiTextScope: null, aiLoading: false, aiApplied: null, aiLastTarget: null, aiProgress: 0,
  ownDraft: {w:68, d:72, h:76, link:'', photo:''},
  editItem: 'chair', editTab: '換一款', editMessage: '', addOpen: false,
  dismissed: new Set(), fengOn: true, fengAnswers: {stove:true, hall:false}, facing: null, facingApprox: false, facingMessage: '', moveInYear: null, quizStep: 0, quizAnswers: [], prefsShared: false, shareMessage: '',
  unlocked: false, drawing: 'A-01', drawingTab: '平面', comparisonStage: 4, compareSplit: 46,
  floor: '', floorInput: '', note: '', refs: '', tags: briefTags.slice(0, 4),
  teamType: '設計師＋工班', teams: new Set(), sentTeams: [], sentSnapshot: null, sent: false, slotPicked: '',
});
