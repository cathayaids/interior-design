/** H 設計團隊協作: a self-contained collaborative workflow for one fictional home (the board's 王先生・新家 and 團隊 A).
 *  No account or project data enters it, and nothing is sent out: codes, requests and messages live in this browser. */
export const TEAM_DEMO_ROUTES = ['team-mechanism', 'team-connect', 'team-cases', 'team-join', 'team-room', 'team-decisions', 'team-members'];

const KEY = 'interior-design.team-demo.v2';
const INVITATION_KEY = 'interior-design.team-demo.invitation.v1';
const CLOSED = {code:null, expires:0};
const DAY = 24 * 60 * 60 * 1000;
const HOME = '新家';
const OWNER = '王先生';
const TEAM = '團隊 A';
const ROLES = {
  manager:['管理者', '全部案件', 'ink'],
  designer:['設計師', '看全部資料、送提案、留言', 'team'],
  builder:['工班', '看已確認清單和施工圖、回報進度，不能送提案', 'builder'],
  sales:['業務', '接受新邀請、約丈量，看不到報價明細', 'linen'],
};
// [initial, name, role, what they are responsible for, avatar tone]
const MEMBERS = [
  ['A', '團隊負責人', 'manager', '全部案件', 'ink'],
  ['林', '林設計師', 'designer', '負責 3 案', 'team'],
  ['張', '張設計師', 'designer', '負責 1 案', 'team'],
  ['工', '工班主任', 'builder', '施工中 1 案', 'builder'],
  ['業', '業務', 'sales', '新邀請', 'moss'],
];
const AUTHOR = {manager:['A', '團隊負責人', '管理者', 'ink'], designer:['林', '林設計師', '設計師', 'team'],
  builder:['工', '工班主任', '工班', 'builder'], sales:['業', '業務', '業務', 'moss']};
// [label, name, x %, y %, tone, on the phone board (NMT4 shows pins 1 and 2)]
const PINS = [['1', '電視牆', 14, 46, 'team', true], ['2', '單椅', 86, 60, 'ink', true], ['3', '插座', 48, 82, 'builder', false]];
// [initial, name, role tag, tone, time, text, pin, mine, extra, phone text (NMT4's short copy; null: not on the phone board)]
const NOTES = [
  ['王', OWNER, '屋主', 'ink', '昨天 21:10', '電視牆可以不要那麼素嗎？想要有一點木頭的感覺。', '1', true, null, null],
  ['林', '林設計師', '設計師', 'team', '10 分鐘前', '做了一版橡木格柵，價差和走道都標在提案裡，可以切「比較」看。', null, false, 'proposal', '做了一版橡木格柵，價差標在提案裡。'],
  ['工', '工班主任', '工班', 'builder', '5 分鐘前', '格柵後面要留插座迴路，我先記在施工備註。', '3', false, null, null],
  ['太', '太太', '屋主', 'ink', '剛剛', '單椅我換成墨綠了，這個顏色配格柵 OK 嗎？', '2', true, null, '單椅換墨綠，配格柵 OK 嗎？'],
];
// [#, item, decision, who, when, quote, phone line, phone decision (NMT5's short copy; null: not on the phone board)]
const PENDING = ['13', '電視牆', '橡木格柵，寬 2.6 米，後方留插座迴路', '等 ' + OWNER, '提案 P2', '＋1.8 萬', '等' + OWNER + '確認・提案 P2', '橡木格柵 2.6 米，後方留插座迴路'];
const CONFIRMED = [
  ['12', '單椅', '墨綠絨布，寬 68 公分', '太太（屋主）', '今天 14:02・v4', '＋0', '太太確認・今天', null],
  ['11', '天花板', '降 10 公分，藏吊隱式冷氣', OWNER + ' ← 林設計師提案', '昨天・P1', '＋2.4 萬', OWNER + '確認・昨天', '降 10 公分，藏吊隱式冷氣'],
  ['10', '沙發位置', '往窗邊 50 公分，走道留 95 公分', OWNER, '昨天・v3', '—', OWNER + '確認・昨天', '往窗邊 50 公分，走道 95 公分'],
  ['9', '玄關', '加屏風櫃（風水建議）', OWNER, '11/24・v2', '＋1.2 萬', OWNER + '確認・11/24', '加屏風櫃'],
];
// [column, name, photo, line, initial, tag, tag tone, unread]
const CASES = [
  [0, '陳小姐・老家', 'reference-kitchen.jpg', '廚房・平台媒合・1 小時前', '—', '待接受', 'brick'],
  [0, '黃先生・套房', 'hq-living-bare.jpg', '客廳・屋主代碼・今天', '—', '待接受', 'brick'],
  [2, '李小姐・書房', 'hq-study.jpg', '書房・等屋主確認提案', '張', '提案待確認', 'oak', 1],
  [3, '吳先生・餐廳', 'hq-dining.jpg', '餐廳・已確認 12 項', '林'],
  [4, '周小姐・主臥', 'hq-master.jpg', '主臥・工班回報進度・昨天', '工', '施工中', 'moss'],
];
const COLUMNS = ['新邀請', '丈量', '報價', '簽約', '施工'];

const PATHS = {
  home:'<path d="M4 11l8-7 8 7v9H4z"/><path d="M12 15v2"/>',
  people:'<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 6a3 3 0 0 1 0 6M18 14c2 .6 3 2.6 3 6"/>',
  card:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3 1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8 1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  board:'<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  chat:'<path d="M4 5h16v11H8l-4 4z"/>',
  list:'<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><path d="m3 6 1.5 1.5L7 5"/><path d="m3 12 1.5 1.5L7 11"/><path d="m3 18 1.5 1.5L7 17"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  pin:'<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  arrow:'<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
};
function icon(name, size = 18) {
  const wrap = document.createElement('span');
  wrap.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return wrap.firstElementChild;
}

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(6))].map(value => alphabet[value % 32]).join('');
}

function readInvitation() {
  try {
    const raw = localStorage.getItem(INVITATION_KEY);
    if (raw === null) return undefined;
    const invitation = JSON.parse(raw);
    return /^[A-Z2-9]{6}$/.test(invitation?.code) && Number.isFinite(invitation.expires) ? invitation : CLOSED;
  } catch { return null; }
}

function publishInvitation(invitation) {
  try {
    const stored = JSON.stringify(invitation);
    localStorage.setItem(INVITATION_KEY, stored);
    return localStorage.getItem(INVITATION_KEY) === stored ? null : invitation;
  } catch { return invitation; }
}

function restore() {
  // The board's first state: 團隊 A is already waiting for the owner's answer (bound to the code on first show).
  const fresh = {localInvitation:null, pendingInvitation:null, request:'pending', seeded:true, sent:false, permission:'propose',
    role:'manager', proposal:'pending', notes:[]};
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    return saved && Array.isArray(saved.notes) && Object.hasOwn(ROLES, saved.role) ? {...fresh, ...saved} : fresh;
  } catch { return fresh; }
}

export function createTeamDemo({el, redraw, model, plan, mark, account = () => ({name:'訪客', detail:'此裝置'})}) {
  let state;
  let report = '';
  let lastPage;
  let display = 'model';
  let spot = '';        // the pin the next message is attached to
  let newPin = null;    // a pin placed by clicking the 3D: {x, y} in percent
  let draft = null;     // the half-typed message, kept across redraws
  let toastTimer;
  const setup = () => state ??= restore();
  const store = patch => {
    Object.assign(state, patch);
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* this visit still works */ }
  };
  const announce = message => {
    report = message;
    clearTimeout(toastTimer);
    if (message) toastTimer = setTimeout(() => { if (report === message) { report = ''; document.querySelector('.team-demo-toast')?.remove(); } }, 3500);
  };
  const save = (patch, message = '') => {
    store(patch);
    announce(message);
    redraw();
  };
  const say = message => { announce(message); redraw(); };
  const currentInvitation = () => state.localInvitation ?? readInvitation();
  const timeLeft = invitation => Math.max(0, Math.ceil((invitation.expires - Date.now()) / 3600000));
  const pending = () => {
    const invite = currentInvitation();
    return state.request === 'pending' && invite?.code && timeLeft(invite) &&
      state.pendingInvitation?.code === invite.code && state.pendingInvitation.expires === invite.expires;
  };
  const issue = () => publishInvitation({code:newCode(), expires:Date.now() + DAY});
  const close = () => state.localInvitation ? CLOSED : publishInvitation(CLOSED);
  const access = () => state.request === 'allowed';
  const accepted = () => state.proposal === 'accepted';
  const version = () => accepted() ? 'v5' : 'v4';
  const picture = src => './imagery/' + src;
  const tag = (text, tone = 'linen') => el('span', {class:'team-demo-tag tone-' + tone}, text);
  const avatar = (letter, tone = 'team', size = '') => el('span', {class:'team-demo-avatar tone-' + tone + (size ? ' size-' + size : ''), 'aria-hidden':'true'}, letter);
  const avatars = list => el('span', {class:'team-demo-avatars', role:'img', 'aria-label':'成員：' + list.map(([, name]) => name).join('、')},
    list.map(([letter, , tone]) => avatar(letter, tone, 'sm')));
  const people = [['王', OWNER, 'ink'], ['太', '太太', 'oak'], ['林', '林設計師', 'team'], ['工', '工班主任', 'builder']];

  window.addEventListener('storage', event => {
    if ((event.key === INVITATION_KEY || event.key === null) && location.hash.split('?')[0] === '#team-connect') redraw();
  });

  return (page, {projectId, from, side, code}) => {
    setup();
    if (page === 'team-connect' && currentInvitation() === undefined) store({localInvitation:issue()});
    if (state.seeded) {
      const invite = currentInvitation();
      if (invite?.code && timeLeft(invite)) store({seeded:false, pendingInvitation:{code:invite.code, expires:invite.expires}});
    }
    if (lastPage !== page) { report = ''; spot = ''; newPin = null; draft = null; display = 'model'; }
    lastPage = page;
    const team = side === 'team' || ['team-cases', 'team-join', 'team-members'].includes(page);
    const forbidden = team && (!access() || state.role === 'sales');
    const params = new URLSearchParams(location.hash.split('?')[1]);
    const makeUrl = (target, as = team ? 'team' : 'owner', extra = {}) => {
      const query = new URLSearchParams({from, as, ...extra});
      if (projectId) query.set('project', projectId);
      return '#' + target + '?' + query;
    };
    const destinations = {home:HOME, project:HOME, sent:'交接預覽', team:'交給團隊', members:'家人與共用'};
    const hasOrigin = projectId && Object.hasOwn(destinations, from);
    const exitUrl = hasOrigin ? '#' + from + '?project=' + encodeURIComponent(projectId) : '#homes';
    const exitName = hasOrigin ? destinations[from] : '我的家';
    const link = (text, target, as, classes = 'team-demo-btn', extra) => el('a', {href:makeUrl(target, as, extra), class:classes}, text);
    const act = (text, click, classes = 'team-demo-btn') => el('button', {type:'button', class:classes, onclick:click}, text);
    // The one 試用 mark per page: SPEC.md, "Owner 12/08 決定的例外" (H 區). It opens H0, where every role's entry is.
    const trial = () => page === 'team-mechanism'
      ? el('span', {class:'team-demo-trial'}, '試用')
      : el('a', {class:'team-demo-trial', href:makeUrl('team-mechanism', 'owner'), 'aria-label':'試用：看協作機制'}, '試用');
    const back = (text, url, classes = 'team-demo-back') => el('a', {href:url, class:classes}, '‹ ' + text);
    const phoneBar = (title, url, ...extra) => el('header', {class:'team-demo-phonebar'},
      el('a', {href:url, class:'team-demo-round', 'aria-label':'返回'}, '‹'), el('h1', {}, title), trial(), ...extra);
    const heading = (title, sub, ...extra) => el('div', {class:'team-demo-heading'},
      el('div', {}, el('h1', {}, title, trial()), sub && el('span', {class:'team-demo-sub'}, sub)), ...extra);

    const ownerShell = (...main) => el('div', {class:'team-demo-shell is-owner'},
      el('aside', {class:'team-demo-side', 'aria-label':'帳號選單'},
        el('a', {href:'#entry', class:'team-demo-brand'}, mark(30), el('b', {}, '空間設計')),
        el('nav', {'aria-label':'帳號'}, [['home', '我的家', '#homes'], ['people', '家人與共用', projectId ? '#members?project=' + encodeURIComponent(projectId) : '#members'],
          ['card', '方案與帳單', '#billing'], ['gear', '設定', '#settings']].map(([name, label, url]) =>
          el('a', {href:url, ...(name === 'people' ? {'aria-current':'true'} : {})}, icon(name), label))),
        // The same account card as oak's account pages (passed in), not a made-up profile.
        ((who = account()) => el('div', {class:'team-demo-who'}, el('span', {class:'team-demo-avatar tone-ink size-md', 'aria-hidden':'true'}, icon('user', 16)),
          el('span', {}, el('b', {}, who.name), el('small', {}, who.detail))))()),
      el('main', {class:'team-demo-main'}, ...main));
    const teamShell = (...main) => el('div', {class:'team-demo-shell is-team'},
      el('aside', {class:'team-demo-side', 'aria-label':'業者選單'},
        el('a', {href:'#entry', class:'team-demo-brand'}, mark(30), el('b', {}, '空間設計')),
        el('span', {class:'team-demo-edition'}, '業者版'),
        el('nav', {'aria-label':'業者'}, [['board', '案件', 'team-cases'], ['chat', '共同空間', 'team-room'], ['list', '已確認清單', 'team-decisions'],
          ['people', '團隊成員', 'team-members']].map(([name, label, target]) =>
          el('a', {href:makeUrl(target, 'team'), ...(target === page || (page === 'team-join' && target === 'team-cases') ? {'aria-current':'page'} : {})}, icon(name), label))),
        el('div', {class:'team-demo-who'}, avatar('A', 'team', 'md'), el('span', {}, el('b', {}, TEAM), el('small', {}, '專業方案・5 位成員')))),
      el('main', {class:'team-demo-main'}, ...main));

    const noAccess = title => teamShell(heading(title, access() ? '業務看不到共同空間和報價明細。' : '屋主允許之後，這裡才看得到這個家。'),
      el('div', {class:'team-demo-actions'}, link('回案件', 'team-cases', 'team', 'team-demo-btn is-primary'),
        !access() && link('用屋主代碼加入', 'team-join', 'team')));

    /* H0 協作機制 */
    const mechanism = () => {
      const role = (title, lines, tone) => el('div', {class:'team-demo-role tone-' + tone}, el('b', {}, title), el('span', {}, lines.flatMap((line, i) => i ? [el('br'), line] : [line])));
      const card = (title, text, tone) => el('div', {class:'team-demo-rule tone-' + tone}, el('b', {}, title), el('span', {}, text));
      const arrow = flip => el('span', {class:'team-demo-arrow' + (flip ? ' flip' : '')}, icon('arrow', 22));
      return el('div', {class:'team-demo-mechanism'},
        el('div', {class:'team-demo-heading'}, el('div', {}, el('h1', {}, '屋主和團隊，看的是同一個家。', trial()),
          el('span', {class:'team-demo-sub'}, '不再用 LINE 傳截圖、Excel 傳報價。3D、版本、報價、討論、已確認清單都在同一個地方，誰改了什麼都看得到。'))),
        el('div', {class:'team-demo-roles'},
          role('屋主（一般帳號）', ['擁有這個家', '決定誰能進來、能做什麼', '確認提案 → 變成正式版本'], 'ink'), arrow(false),
          role('共同空間（一個家一個）', ['3D＋版本與提案＋討論（可釘在家具上）', '已確認清單 → 報價 → 施工圖', '所有人看到同一份'], 'line'), arrow(true),
          role('設計團隊（業者帳號）', ['自己的後台：案件看板、團隊成員', '設計師送提案、工班看清單', '看不到屋主其他的家'], 'team')),
        el('h2', {}, '三種連起來的方式'),
        el('div', {class:'team-demo-rules'},
          card('1　屋主在平台挑團隊', '「交給團隊」選最多 3 組 → 團隊在後台「新邀請」接受 → 自動開共同空間。', 'moss'),
          card('2　屋主給代碼（已經在談的團隊）', '屋主在「連結團隊」拿 6 碼代碼或 QR → 團隊輸入 → 屋主按允許。代碼 24 小時有效。', 'ink'),
          card('3　團隊邀屋主上平台', '團隊在後台開新案件、傳 LINE 邀請 → 屋主登入後成為擁有者，團隊自動加入。', 'team')),
        el('h2', {}, '三條規則，避免後面的人不知道在幹嘛'),
        el('div', {class:'team-demo-rules'},
          card('團隊改的是「提案」', '團隊的修改不會直接蓋掉屋主的設計，先成為提案；屋主確認後才變正式版本，可以並排比較。', 'oak'),
          card('決定都進「已確認清單」', '每一條寫明決定了什麼、誰確認、報價差多少，連回版本和討論；施工圖只畫已確認的。', 'oak'),
          card('屋主永遠握有開關', '隨時移出團隊、調整權限；移出後留言和提案仍保留，資料不會跟著團隊走。', 'oak')),
        el('nav', {class:'team-demo-entries', 'aria-label':'協作頁面'},
          [['屋主：連結團隊', 'team-connect', 'owner'], ['團隊：案件看板', 'team-cases', 'team'], ['共同空間', 'team-room', 'owner'], ['已確認清單', 'team-decisions', 'owner']]
            .map(([text, target, as]) => el('a', {href:makeUrl(target, as)}, text, icon('arrow', 14)))));
    };

    /* H1 屋主：連結團隊 */
    const connect = () => {
      const waiting = pending();
      const invitation = currentInvitation();
      const codeOpen = Boolean(invitation?.code && timeLeft(invitation));
      let permission = state.permission;
      const qr = el('span', {class:'team-demo-qr', 'aria-hidden':'true'});
      if (codeOpen && !state.localInvitation) queueMicrotask(async () => {
        try {
          const {default:api} = await import('../../capture-qr.js');
          const current = currentInvitation();
          if (!qr.isConnected || current?.code !== invitation.code) return;
          const url = new URL(location.pathname, location.origin);
          url.hash = '#team-join?as=team&code=' + invitation.code;
          const image = el('canvas', {});
          await api.toCanvas(image, url.href, {width:76, margin:0});
          qr.replaceChildren(image);
        } catch { /* the code alone still works */ }
      });
      const copy = act('複製代碼', async () => {
        try { await navigator.clipboard.writeText(invitation.code); say('已複製代碼。'); }
        catch { say('可以直接選取上方 6 碼代碼。'); }
      }, 'team-demo-btn is-line');
      const segment = el('div', {class:'team-demo-segment', role:'radiogroup', 'aria-label':'他們可以做什麼'},
        [['propose', '送提案，我確認'], ['discuss', '只能看和留言']].map(([value, label]) => el('button', {type:'button', role:'radio',
          'aria-checked':String(permission === value), onclick:event => {
            permission = value;
            event.currentTarget.parentNode.querySelectorAll('button').forEach(item => item.setAttribute('aria-checked', String(item === event.currentTarget)));
          }}, label)));
      const decide = request => {
        if (!pending()) { save({request:'closed', pendingInvitation:null}, '這次請求的代碼已失效。'); return; }
        save({request, permission, pendingInvitation:null}, request === 'allowed' ? '已允許' + TEAM + '。' : '已拒絕這次請求。');
      };
      const codeCard = el('section', {class:'team-demo-code-card', 'aria-label':'「' + HOME + '」的代碼'},
        el('b', {class:'wide-only'}, '「' + HOME + '」的代碼'),
        codeOpen ? [
          el('small', {class:'phone-only'}, '「' + HOME + '」的代碼・24 小時有效'),
          el('div', {class:'team-demo-code-row'}, el('strong', {class:'team-demo-code'}, invitation.code), qr),
          el('small', {class:'wide-only'}, timeLeft(invitation) + ' 小時內有效・給團隊輸入或掃 QR'),
          el('div', {class:'team-demo-actions'},
            act([el('span', {class:'wide-only'}, '用 LINE 傳給團隊'), el('span', {class:'phone-only'}, '用 LINE 傳')],
              () => say('試用版不會傳出去，可以先複製代碼。'), 'team-demo-btn is-line-app'), copy),
        ] : [el('p', {}, invitation?.code ? '代碼已過期。' : '代碼已關閉。'),
          act('換一組代碼', () => save({localInvitation:issue(), pendingInvitation:null, request:access() ? 'allowed' : state.seeded ? 'pending' : 'idle'}, '已換一組代碼。'), 'team-demo-btn is-primary')]);
      const requestCard = el('section', {class:'team-demo-request' + (waiting ? ' is-waiting' : ''), 'aria-label':'團隊加入請求'},
        waiting ? [
          el('div', {class:'team-demo-request-top'}, el('b', {class:'wide-only'}, '有團隊想加入'), avatar('A', 'team', 'lg'),
            el('span', {class:'team-demo-team'}, el('b', {}, TEAM, el('span', {class:'phone-only'}, ' 想加入')), el('small', {class:'wide-only'}, '設計＋統包・已在平台完成 12 案')),
            tag('待你決定', 'brick')),
          el('b', {class:'wide-only team-demo-label'}, '他們可以做什麼'), segment,
          el('div', {class:'team-demo-decide'}, act('允許', () => decide('allowed'), 'team-demo-btn is-primary'), act('不要', () => decide('denied'), 'team-demo-btn is-soft')),
        ] : access() ? [
          el('div', {class:'team-demo-request-top'}, el('b', {class:'wide-only'}, '已加入的團隊'), avatar('A', 'team', 'lg'),
            el('span', {class:'team-demo-team'}, el('b', {}, TEAM), el('small', {}, state.permission === 'propose' ? '可以送提案，由你確認' : '只能看和留言')),
            tag('已允許', 'moss')),
          el('div', {class:'team-demo-decide'}, link('開啟共同空間', 'team-room', 'owner', 'team-demo-btn is-primary'),
            act('移出', () => save({request:'closed', localInvitation:close(), pendingInvitation:null}, TEAM + '已移出，留言和提案還在。'), 'team-demo-btn is-soft')),
        ] : [
          el('b', {}, '還沒有團隊想加入'),
          el('span', {class:'team-demo-sub'}, state.request === 'denied' ? '已拒絕上一次請求。團隊輸入代碼後，會在這裡等你允許。' : '團隊輸入代碼後，會在這裡等你允許。'),
          codeOpen && link('用團隊角色試輸入代碼', 'team-join', 'team', 'team-demo-btn is-line', {code:invitation.code}),
        ]);
      return ownerShell(
        back(exitName, exitUrl, 'team-demo-back wide-only'),
        phoneBar('連結設計團隊', exitUrl),
        heading('連結你的設計團隊', '已經在談的團隊，把代碼給他們；還沒找的，可以從「交給團隊」挑最多 3 組。'),
        el('div', {class:'team-demo-connect'}, codeCard, requestCard),
        el('small', {class:'team-demo-foot wide-only'}, '團隊看不到你其他的家；你隨時可以在「家人與共用」把團隊移出，移出後他們留下的留言和提案還在。'),
        el('small', {class:'team-demo-foot phone-only'}, '團隊看不到你其他的家；隨時可以把團隊移出。'));
    };

    /* H2 業者：案件看板 */
    const cases = () => {
      const demo = access()
        ? [1, '王先生・新家', 'hq-living-3.jpg', '客廳、主臥・屋主改了單椅・2 小時前', '林', null, null, 3, makeUrl(state.role === 'builder' ? 'team-decisions' : 'team-room', 'team')]
        : [0, '王先生・新家', 'hq-living-3.jpg', '客廳、主臥・屋主代碼・剛剛', '—', pending() && state.sent ? '等屋主允許' : '用代碼加入', 'brick', 0, makeUrl('team-join', 'team')];
      const all = [...CASES, demo];
      const card = ([, name, photo, line, initial, label, tone, unread, url]) => el(url ? 'a' : 'article', {class:'team-demo-case', ...(url ? {href:url} : {})},
        el('img', {src:picture(photo), alt:'', loading:'lazy'}),
        el('span', {class:'team-demo-case-name'}, el('b', {}, name), unread ? el('span', {class:'team-demo-unread'}, String(unread), el('span', {class:'team-demo-sr'}, ' 則未讀')) : null),
        el('small', {}, line),
        el('span', {class:'team-demo-case-foot'}, avatar(initial, 'team', 'xs'), label && tag(label, tone)));
      return teamShell(
        heading('案件', '每張卡都連到屋主的同一個家。你看到的 3D、報價、版本，和屋主看到的是同一份。',
          link([icon('plus'), '用屋主代碼加入'], 'team-join', 'team', 'team-demo-btn is-primary is-big')),
        el('div', {class:'team-demo-board'}, COLUMNS.map((label, index) => {
          const list = all.filter(item => item[0] === index);
          return el('section', {class:'team-demo-column', 'aria-label':label},
            el('div', {class:'team-demo-column-head'}, el('b', {}, label), el('small', {}, String(list.length))), list.map(card));
        })));
    };

    /* H3 業者：用代碼加入 */
    const join = () => {
      const invitation = currentInvitation();
      const prefill = /^[A-Z2-9]{6}$/.test(code) ? code : '';
      const status = el('small', {class:'team-demo-status', role:'status'});
      const boxes = [...Array(6)].map((_, i) => el('input', {class:'team-demo-box', inputmode:'text', autocapitalize:'characters', autocomplete:i ? 'off' : 'one-time-code',
        spellcheck:'false', 'aria-label':'代碼第 ' + (i + 1) + ' 碼', value:prefill[i] ?? ''}));
      const value = () => boxes.map(box => box.value).join('').toUpperCase();
      const found = el('div', {class:'team-demo-found'},
        el('small', {}, '找到了'), el('img', {src:picture('hq-living-3.jpg'), alt:'王先生・新家的客廳'}),
        el('b', {class:'team-demo-found-name'}, OWNER + '・' + HOME), el('span', {class:'team-demo-sub'}, '客廳、主臥・目前版本 v4・初步報價 34.5 萬'),
        el('div', {class:'team-demo-can'}, el('b', {}, '加入後你可以'), ['・看 3D、平面、報價明細和空間條件', '・在共同空間留言、釘在家具上討論', '・送「提案版本」，屋主確認後才會變成正式版本'].map(line => el('span', {}, line))));
      const empty = el('div', {class:'team-demo-found-empty'}, el('small', {}, '輸入 6 碼代碼後，這裡會顯示找到的家。'));
      const matches = () => Boolean(invitation?.code && timeLeft(invitation) && value() === invitation.code);
      const sync = () => { const ok = matches(); found.hidden = !ok; empty.hidden = ok; };
      boxes.forEach((box, i) => {
        box.addEventListener('input', () => {
          let chars = box.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
          // typing over a filled box keeps the new letter; a paste or one-time-code fill spreads across the boxes
          if (chars.length === 2 && box.dataset.was) chars = chars.replace(box.dataset.was, '') || box.dataset.was;
          if (chars.length > 1) chars.slice(0, 6 - i).split('').forEach((char, k) => { boxes[i + k].value = char; });
          else box.value = chars;
          if (chars && i < 5) boxes[Math.min(5, i + chars.length)].focus();
          boxes.forEach(item => { item.dataset.was = item.value; });
          status.textContent = '';
          sync();
        });
        box.addEventListener('keydown', event => { if (event.key === 'Backspace' && !box.value && i) boxes[i - 1].focus(); });
      });
      sync();
      const submit = () => {
        if (!invitation) { status.textContent = '這個分頁找不到可核對的代碼。請回到顯示代碼的瀏覽器。'; return; }
        if (!invitation.code) { status.textContent = '這組代碼已關閉。'; return; }
        if (!timeLeft(invitation)) { status.textContent = '這組代碼已過期。'; return; }
        if (value() !== invitation.code) { status.textContent = '找不到這組代碼，請再核對。'; return; }
        save({request:'pending', sent:true, pendingInvitation:{code:invitation.code, expires:invitation.expires}}, '已送出加入請求，等屋主允許。');
      };
      const end = access() ? link('屋主已允許，開啟共同空間', 'team-room', 'team', 'team-demo-btn is-primary is-big')
        : state.sent && pending() ? el('div', {class:'team-demo-actions'}, el('span', {class:'team-demo-sub'}, '已送出，等屋主允許。'),
          link('切回屋主確認', 'team-connect', 'owner', 'team-demo-btn is-line'))
          : act('送出加入請求', submit, 'team-demo-btn is-primary is-big');
      return teamShell(back('案件', makeUrl('team-cases', 'team')),
        el('div', {class:'team-demo-join'},
          el('div', {class:'team-demo-join-form'}, heading('輸入屋主給你的代碼', '屋主在「我的家 → 連結團隊」可以看到這組代碼，或直接給你掃 QR。送出後，要等屋主按允許，你才看得到這個家。'),
            el('div', {class:'team-demo-boxes', role:'group', 'aria-label':'6 碼代碼'}, boxes),
            el('small', {}, '代碼 24 小時內有效；屋主隨時可以把你移出。'), status),
          el('section', {class:'team-demo-preview', 'aria-label':'找到的家'}, found, empty, end)));
    };

    /* H4 共同空間 */
    const tabs = (current, phone = false) => el('nav', {class:'team-demo-tabs', 'aria-label':'共同空間'},
      [['討論', 'team-room', {}, 'room'], ['已確認', 'team-decisions', {}, 'decisions'], ['報價', 'team-decisions', {summary:'quote'}, 'quote'],
        ['施工圖', 'team-decisions', {summary:'drawings'}, 'drawings']].map(([label, target, extra, key]) =>
        el('a', {href:makeUrl(target, undefined, extra), ...(key === current ? {'aria-current':'page'} : {})}, label,
          key === 'decisions' && phone !== null && el('span', {class:'phone-only'}, ' ' + (accepted() ? 13 : 12)))));
    const roomHead = () => el('div', {class:'team-demo-room-head'}, el('h1', {}, OWNER + '・' + HOME), el('small', {}, '共同空間'), trial(), avatars(people));
    const proposalCard = () => el('div', {class:'team-demo-proposal'},
      el('span', {class:'team-demo-proposal-top'}, el('b', {}, '提案 P2：電視牆改橡木格柵'), accepted() ? tag('已確認', 'moss') : tag('待屋主確認', 'oak')),
      el('small', {}, '報價 ＋1.8 萬・不影響走道'),
      el('div', {class:'team-demo-actions'},
        !team && !accepted() && act('確認採用', () => save({proposal:'accepted'}, '已確認採用，已確認清單更新為 v5。'), 'team-demo-btn is-primary is-small'),
        act(display === 'compare' ? '回到 3D' : '先看看 3D', () => { display = display === 'compare' ? 'model' : 'compare'; redraw(); document.querySelector('.team-demo-stage')?.scrollIntoView({block:'nearest'}); }, 'team-demo-btn is-soft is-small')));
    const bubble = ([letter, name, role, tone, time, text, pin, mine, extra, short]) => el('div', {class:'team-demo-note' + (mine ? ' mine' : '') + (short === null ? ' wide-only' : '')},
      avatar(letter, tone, 'sm'),
      el('div', {class:'team-demo-note-body'},
        el('span', {class:'team-demo-note-who'}, el('b', {}, name), tag(role, tone), time),
        short ? [el('span', {class:'team-demo-bubble wide-only'}, text), el('span', {class:'team-demo-bubble phone-only'}, short)] : el('span', {class:'team-demo-bubble'}, text),
        extra === 'proposal' && proposalCard(),
        pin && el('span', {class:'team-demo-pin-chip'}, icon('pin', 12), PINS.find(([n]) => n === pin) ? pin + ' ' + PINS.find(([n]) => n === pin)[1] : pin)));
    const room = () => {
      if (forbidden) return noAccess('共同空間');
      const me = team ? AUTHOR[state.role] : ['王', OWNER, '屋主', 'ink'];
      const userPins = state.notes.filter(note => note.pin).map((note, i) => ({...note.pin, label:note.pin.label ?? String(4 + i)}));
      const nextLabel = String(Math.max(3, ...userPins.map(pin => Number(pin.label) || 0)) + 1);
      const pinLabel = label => PINS.find(([n]) => n === label) ? label + ' ' + PINS.find(([n]) => n === label)[1] : label + ' 釘點';
      const notes = [...NOTES, ...state.notes.map(note => [note.letter, note.name, note.role, note.tone, '剛剛', note.text, note.spot, note.mine, null, undefined])];
      const input = el('input', {name:'message', maxlength:140, autocomplete:'off', 'aria-label':'留言',
        placeholder:matchMedia('(max-width: 900px)').matches ? '留言，或點 3D 釘一則' : '留言，或 @ 某個人', value:draft ?? (params.get('compose') === 'progress' ? '施工進度：' : ''), oninput:event => { draft = event.currentTarget.value; }});
      const chip = (spot || newPin) && el('span', {class:'team-demo-pin-chip is-picked'}, icon('pin', 12), newPin ? '釘在這裡' : pinLabel(spot),
        el('button', {type:'button', 'aria-label':'不釘', onclick:() => { spot = ''; newPin = null; redraw(); document.querySelector('.team-demo-compose input')?.focus(); }}, '×'));
      const form = el('form', {class:'team-demo-compose', onsubmit:event => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        const label = newPin ? nextLabel : spot;
        const note = {letter:me[0], name:me[1], role:me[2], tone:me[3], text, spot:label ? pinLabel(label) : null, mine:!team, pin:newPin && {...newPin, label}};
        spot = ''; newPin = null; draft = '';
        save({notes:[...state.notes, note].slice(-16)}, '留言已加入討論。');
      }},
      chip, el('div', {class:'team-demo-compose-row'}, input,
        el('button', {type:'button', class:'team-demo-icon-btn', 'aria-label':'語音', onclick:() => say('試用版還不能用語音留言。')}, icon('mic', 20)),
        el('button', {type:'submit', class:'team-demo-icon-btn send', 'aria-label':'送出'}, icon('arrow', 20))));
      if (params.get('compose') === 'progress' && draft === null) queueMicrotask(() => input.isConnected && input.focus());
      const pinButton = (label, x, y, tone, name, extra = '') => el('button', {type:'button', class:'team-demo-pin tone-' + tone + (extra ? ' ' + extra : ''), style:`left:${x}%;top:${y}%`,
        'aria-label':'釘點 ' + label + (name ? ' ' + name : ''), onclick:() => { spot = label; newPin = null; redraw(); document.querySelector('.team-demo-compose input')?.focus(); }}, el('span', {}, label));
      let down = null;
      const stage = el('section', {class:'team-demo-stage', 'aria-label':'客廳 3D',
        onpointerdown:event => { down = event.target.closest('button,a') ? null : [event.clientX, event.clientY, Date.now()]; },
        onpointerup:event => {
          if (!down || display === 'compare' || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6 || Date.now() - down[2] > 600) return;
          const box = event.currentTarget.getBoundingClientRect();
          newPin = {x:Math.round((event.clientX - box.left) / box.width * 100), y:Math.round((event.clientY - box.top) / box.height * 100)};
          spot = '';
          redraw();
          document.querySelector('.team-demo-compose input')?.focus();
        }},
      display === 'plan' ? el('div', {class:'team-demo-plan-wrap'}, plan()) : display === 'compare'
        ? el('div', {class:'team-demo-compare'}, [['hq-living-green.jpg', 'v4 目前'], ['hq-living-lighting.jpg', 'P2 橡木格柵提案']].map(([src, label]) =>
          el('figure', {}, el('img', {src:picture(src), alt:label}), el('figcaption', {}, label))))
        : model(),
      el('span', {class:'team-demo-float team-demo-where'}, '客廳・' + version()),
      el('span', {class:'team-demo-float team-demo-hint wide-only'}, icon('pin', 16), '點畫面任一處，釘一則留言'),
      display !== 'compare' && [
        ...PINS.map(([label, name, x, y, tone, phone]) => pinButton(label, x, y, tone, name, phone ? '' : 'wide-only')),
        ...userPins.map(pin => pinButton(pin.label, pin.x, pin.y, 'oak')),
        newPin && el('span', {class:'team-demo-pin tone-oak is-new', style:`left:${newPin.x}%;top:${newPin.y}%`, 'aria-hidden':'true'}, el('span', {}, '＋')),
      ],
      el('div', {class:'team-demo-views wide-only', role:'group', 'aria-label':'顯示方式'},
        [['model', '3D'], ['plan', '平面'], ['compare', '比較 v4 ↔ P2']].map(([kind, name]) =>
          el('button', {type:'button', 'aria-pressed':String(display === kind), onclick:() => { display = kind; redraw(); }}, name))));
      const versions = accepted()
        ? [['v5', '目前', 'moss', '電視牆改橡木格柵', OWNER + '・剛剛', true], ['v4', '', '', '單椅換墨綠絨布', '太太・2 小時前'],
          ['P1', '已採用', 'linen', '天花板降 10 公分藏冷氣', TEAM + ' 林設計師・昨天'], ['v3', '', '', '沙發往窗邊 50 公分', OWNER + '・昨天']]
        : [['P2', '提案', 'team', '電視牆改橡木格柵', TEAM + ' 林設計師・10 分鐘前'], ['v4', '目前', 'moss', '單椅換墨綠絨布', '太太・2 小時前', true],
          ['P1', '已採用', 'linen', '天花板降 10 公分藏冷氣', TEAM + ' 林設計師・昨天'], ['v3', '', '', '沙發往窗邊 50 公分', OWNER + '・昨天']];
      const list = el('div', {class:'team-demo-chat'}, notes.map(bubble));
      // Start at the top like the boards; once someone has posted, show the newest message.
      if (state.notes.length) queueMicrotask(() => { if (list.isConnected) list.scrollTop = list.scrollHeight; });
      return el('div', {class:'team-demo-room'},
        el('aside', {class:'team-demo-versions', 'aria-label':'版本與提案'},
          team ? back('案件', makeUrl('team-cases', 'team'), 'team-demo-plain-back') : back(exitName, exitUrl, 'team-demo-plain-back'),
          el('b', {class:'team-demo-versions-title'}, '版本與提案'),
          versions.map(([ver, label, tone, text, who, current]) => el('div', {class:'team-demo-version' + (current ? ' is-current' : ''), ...(current ? {'aria-current':'true'} : {})},
            el('span', {}, el('b', {}, ver), label && tag(label, tone)), el('span', {}, text), el('small', {}, who))),
          el('small', {class:'team-demo-versions-note'}, '團隊的修改先成為「提案」，屋主確認後才變成正式版本。')),
        phoneBar(HOME + '・和' + TEAM + ' 討論', team ? makeUrl('team-cases', 'team') : exitUrl, avatars(people.slice(2))),
        stage,
        el('section', {class:'team-demo-talk', 'aria-label':'討論'},
          el('div', {class:'team-demo-talk-head'}, roomHead(), tabs('room')),
          list, form));
    };

    /* H5 已確認清單 */
    const decisions = () => {
      if (forbidden) return noAccess('已確認清單');
      const builder = team && state.role === 'builder';
      const showQuote = !builder;
      const summary = params.get('summary');
      const current = summary === 'quote' || summary === 'drawings' ? summary : 'decisions';
      const rows = [
        accepted() ? [PENDING[0], PENDING[1], PENDING[2], OWNER, '剛剛・v5', PENDING[5], OWNER + '確認・剛剛', PENDING[7], true] : [...PENDING, false],
        ...CONFIRMED.map(row => [...row, true]),
      ];
      const count = accepted() ? 13 : 12;
      const exportList = () => {
        const url = URL.createObjectURL(new Blob([
          [OWNER + '・' + HOME + '・已確認清單・' + version(), ...rows.map(([n, item, what, who, when, quote, , , done]) =>
            [n, item, what, who + '（' + when + '）', ...(showQuote ? [quote] : []), done ? '已確認' : '待確認'].join('　'))].join('\n'),
        ], {type:'text/plain;charset=utf-8'}));
        const download = el('a', {href:url, download:'已確認清單.txt'});
        download.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      return el('div', {class:'team-demo-decisions'},
        phoneBar(HOME + '・已確認 ' + count + ' 項', makeUrl('team-room'), builder && tag('工班看的', 'builder')),
        el('section', {class:'team-demo-sheet'},
          roomHead(),
          el('div', {class:'team-demo-sheet-bar'}, tabs(current, null), el('span', {class:'team-demo-sub'}, '屋主、設計師、工班看到的是同一份'),
            act('匯出給工班', exportList, 'team-demo-btn is-soft')),
          el('div', {class:'team-demo-stats'}, [['已確認', count + ' 項'], ['等屋主確認', (accepted() ? 0 : 1) + ' 項'],
            ...(showQuote ? [['目前報價', accepted() ? '38.1 萬' : '36.3 萬']] : [])].map(([label, value]) =>
            el('div', {}, el('small', {}, label), el('b', {}, value)))),
          summary === 'drawings' && el('figure', {class:'team-demo-drawing'}, plan(), el('figcaption', {}, '客廳平面・施工圖只會畫「已確認」的項目')),
          summary === 'quote' && showQuote && el('p', {class:'team-demo-sub'}, '目前報價含已確認的 ' + count + ' 項；提案確認後才算進去。正式金額由團隊丈量後提供。'),
          el('div', {class:'team-demo-table' + (showQuote ? '' : ' no-quote'), role:'table', 'aria-label':'已確認的項目'},
            el('div', {class:'team-demo-row is-head', role:'row'}, ['#', '項目', '決定了什麼', '誰確認', ...(showQuote ? ['報價影響'] : []), '狀態'].map(text =>
              el('span', {role:'columnheader'}, text))),
            rows.map(([n, item, what, who, when, quote, line, short, done]) => el('div', {class:'team-demo-row' + (short ? '' : ' is-wide-row'), role:'row'},
              el('span', {role:'cell', class:'team-demo-n'}, n), el('b', {role:'cell'}, item),
              el('span', {role:'cell'}, short && short !== what ? [el('span', {class:'wide-only'}, what), el('span', {class:'phone-only'}, short)] : what),
              el('span', {role:'cell', class:'team-demo-who-cell'}, el('span', {}, who), el('small', {}, when)),
              showQuote && el('span', {role:'cell', class:'team-demo-quote'}, quote),
              el('span', {role:'cell', class:'team-demo-state'}, done ? tag('已確認', 'moss') : tag('待確認', 'oak')),
              el('small', {role:'cell', class:'team-demo-line'}, line)))),
          el('small', {class:'team-demo-foot wide-only'}, '每一條都連回版本和討論；施工圖只會畫「已確認」的項目。')),
        builder && el('footer', {class:'team-demo-phone-foot'}, link('回報施工進度', 'team-room', 'team', 'team-demo-btn is-primary is-big', {compose:'progress'})));
    };

    /* H6 業者：團隊成員 */
    const members = () => teamShell(
      heading('團隊成員', '每個人用自己的帳號登入，留言和提案都會標上名字與角色。',
        act([icon('plus'), '邀請成員'], () => say('試用版還不能邀請成員。'), 'team-demo-btn is-primary is-big')),
      el('div', {class:'team-demo-members', role:'list'}, MEMBERS.map(([letter, name, role, duty, tone]) => el('div', {role:'listitem'}, el('details', {class:'team-demo-member'},
        el('summary', {}, avatar(letter, tone, 'lg'), el('b', {}, name), el('span', {}, tag(ROLES[role][0], ROLES[role][2])),
          el('span', {class:'team-demo-duty'}, duty), el('span', {class:'team-demo-perm'}, '權限 ▾')),
        el('div', {class:'team-demo-member-menu'}, el('small', {}, ROLES[role][1]),
          state.role === role ? tag('目前用這個角色試看', 'moss')
            : act('用這個角色試看', () => { display = 'model'; save({role}, '已切換成' + ROLES[role][0] + '的視角。'); }, 'team-demo-btn is-soft is-small')))))),
      el('div', {class:'team-demo-rolecards'}, ['designer', 'builder', 'sales'].map(role =>
        el('div', {}, el('b', {}, ROLES[role][0]), el('span', {}, ROLES[role][1])))));

    const screens = {'team-mechanism':mechanism, 'team-connect':connect, 'team-cases':cases, 'team-join':join, 'team-room':room,
      'team-decisions':decisions, 'team-members':members};
    return el('div', {class:'team-demo', 'data-demo-page':page},
      screens[page](), report && el('p', {class:'team-demo-toast', role:'status'}, report));
  };
}
