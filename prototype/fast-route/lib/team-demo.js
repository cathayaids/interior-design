/** A self-contained collaborative workflow for one fictional home. No account or project data enters it. */
export const TEAM_DEMO_ROUTES = ['team-connect', 'team-cases', 'team-join', 'team-room', 'team-decisions', 'team-members'];

const KEY = 'interior-design.team-demo.v1';
const INVITATION_KEY = 'interior-design.team-demo.invitation.v1';
const CLOSED = {code:null, expires:0};
const DAY = 24 * 60 * 60 * 1000;
const DEMO_HOME = '橡木新家';
const DEMO_TEAM = '示意團隊 A';
const MARKS = ['電視牆', '單椅', '插座'];
const ROLES = {
  manager:['管理者','管理示意成員和案件，查看設計及提案。'],
  designer:['設計師','查看共同空間、留言並準備提案。'],
  builder:['工班','查看已確認清單與示意圖面，記下進度。'],
  sales:['業務','查看邀請與丈量階段。'],
};
const MEMBERS = [['管','樹木工作室管理者','manager'],['林','林設計師','designer'],['工','工班主任','builder'],['業','業務夥伴','sales']];
const CONFIRMED = [
  ['單椅', '墨綠絨布，寬 68 公分', '示意屋主・v4', '＋0'],
  ['天花板', '降低 10 公分，保留冷氣位置', '示意屋主・P1', '＋2.4 萬'],
  ['沙發', '向窗邊移 50 公分', '示意屋主・v3', '＋0'],
  ['玄關', '加一道屏風櫃', '示意屋主・v2', '＋1.2 萬'],
];
const PROPOSAL = ['電視牆', '改用橡木格柵，寬 2.6 公尺', '林設計師提案・P2', '＋1.8 萬'];
const EXAMPLE_NOTES = [
  ['示意屋主', '電視牆想加一點木頭的質感。', 'v4', '電視牆'],
  ['林設計師', '準備了橡木格柵，可以先看材質對照。', 'v4', '電視牆'],
  ['工班主任', '在施工備註記下插座迴路。', 'v4', '插座'],
];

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
  const fresh = {localInvitation:null, pendingInvitation:null, request:'idle', permission:'propose',
    role:'manager', proposal:'pending', decidedAt:null, notes:[], progress:''};
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    return saved && Array.isArray(saved.notes) && Object.hasOwn(ROLES, saved.role) ? {...fresh,...saved} : fresh;
  } catch { return fresh; }
}

export function createTeamDemo({el, button, pill, mark, redraw, model, plan}) {
  let state;
  let report = '';
  let lastPage;
  let display = 'model';
  const setup = () => state ??= restore();
  const store = patch => {
    Object.assign(state, patch);
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* this visit still works */ }
  };
  const save = (patch, message = '') => {
    store(patch);
    report = message;
    redraw();
  };
  const currentInvitation = () => state.localInvitation ?? readInvitation();
  const timeLeft = invitation => Math.max(0, Math.ceil((invitation.expires - Date.now()) / 3600000));
  const pending = () => {
    const invite = currentInvitation();
    return state.request === 'pending' && invite?.code && timeLeft(invite) &&
      state.pendingInvitation?.code === invite.code && state.pendingInvitation.expires === invite.expires;
  };
  const issue = () => publishInvitation({code:newCode(),expires:Date.now() + DAY});
  const close = () => state.localInvitation ? CLOSED : publishInvitation(CLOSED);
  const access = () => state.request === 'allowed';
  const version = () => state.proposal === 'accepted' ? 'v5' : 'v4';
  const bar = (label, ...children) => el('div', {class:'team-demo-actions', role:'group', 'aria-label':label}, ...children);
  const note = message => el('p', {class:'team-demo-note', role:'status'}, message);
  const picture = (src, alt) => el('img', {src:'./imagery/' + src, alt});
  const item = (letter, title, description) => el('div', {class:'team-demo-person'},
    el('span', {class:'team-demo-avatar', 'aria-hidden':'true'}, letter), el('div', {}, el('strong', {}, title), el('small', {}, description)));
  const action = (text, click, main = false) => button(text, click, null, 'button ' + (main ? 'primary' : 'secondary'));

  window.addEventListener('storage', event => {
    if ((event.key === INVITATION_KEY || event.key === null) && location.hash.split('?')[0] === '#team-connect') redraw();
  });

  return (page, {projectId, from, side, code}) => {
    setup();
    if (page === 'team-connect' && currentInvitation() === undefined) store({localInvitation:issue()});
    if (lastPage !== page) report = '';
    lastPage = page;
    const team = side === 'team' || ['team-cases','team-join','team-members'].includes(page);
    const forbiddenRoom = team && (!access() || ['builder','sales'].includes(state.role));
    const forbiddenDetails = team && (!access() || state.role === 'sales');
    const makeUrl = (target, as = team ? 'team' : 'owner', preview = '') => {
      const query = new URLSearchParams({from, as});
      if (projectId) query.set('project', projectId);
      if (preview) query.set('code', preview);
      return '#' + target + '?' + query;
    };
    const destinations = {home:'回作品', project:'回作品', sent:'回交接預覽', team:'回交給團隊', members:'回家人與共用'};
    const hasOrigin = projectId && Object.hasOwn(destinations, from);
    const exitUrl = hasOrigin ? '#' + from + '?project=' + encodeURIComponent(projectId) : '#homes';
    const nav = (text, target, as, classes = 'button secondary') => el('a', {href:makeUrl(target,as),class:classes}, text);
    const exit = el('a', {href:exitUrl,class:'button secondary'}, hasOrigin ? destinations[from] : '回我的家');
    const roleTag = pill(team ? '團隊角色試用' : '屋主角色試用');
    const head = el('header', {class:'team-demo-head'},
      el('a', {href:'#entry', class:'return-home'}, mark(), el('span', {}, '回首頁')),
      el('strong', {}, '設計團隊協作'), roleTag, exit);
    const ownerLinks = [
      ['連結團隊','team-connect'], ['共同空間','team-room'], ['已確認清單','team-decisions'],
    ];
    const teamLinks = [
      ['案件','team-cases'], ['共同空間','team-room'], ['已確認清單','team-decisions'], ['團隊成員','team-members'],
    ];
    const menu = el('aside', {class:'team-demo-menu'},
      el('nav', {'aria-label':team ? '團隊試用' : '屋主試用'}, (team ? teamLinks : ownerLinks).map(([name,target]) =>
        el('a', {href:makeUrl(target), ...(target === page ? {'aria-current':'page'} : {})}, name))),
      item(team ? 'A' : '屋', team ? DEMO_TEAM : '示意屋主', team ? ROLES[state.role][0] : DEMO_HOME),
      team ? nav('切回屋主角色','team-connect','owner') : nav('用團隊角色試看','team-cases','team'));
    const title = (heading, description, options) => el('div', {class:'team-demo-heading'},
      el('div', {}, el('h1', {}, heading), description && el('p', {}, description)), options);
    const resetInvitation = () => save({localInvitation:issue(),pendingInvitation:null,request:access() ? 'allowed' : 'idle'}, '已換一組示意代碼。');
    const acceptPending = (request, permission = state.permission) => {
      if (!pending()) {
        save({request:'closed',pendingInvitation:null}, '這次示意請求的代碼已失效，請以有效代碼再試。');
        return;
      }
      save({request,permission,pendingInvitation:null}, request === 'allowed' ? '已允許示意團隊。' : '已拒絕這次示意請求。');
    };

    const connect = () => {
      const waiting = pending();
      const invitation = currentInvitation();
      const codeOpen = Boolean(invitation?.code && timeLeft(invitation));
      let permission = state.permission;
      const status = el('small', {class:'team-demo-status',role:'status'});
      const qr = el('div', {class:'team-demo-qr', hidden:''});
      const showQR = action('顯示試用 QR', async () => {
        const image = el('canvas', {'aria-label':'開啟團隊試用輸碼頁的 QR 碼'});
        try {
          const {default:api} = await import('../../capture-qr.js');
          const current = currentInvitation();
          if (!qr.isConnected || current?.code !== invitation.code || current.expires !== invitation.expires || !timeLeft(current)) return;
          const url = new URL(location.pathname, location.origin);
          url.hash = '#team-join?code=' + invitation.code;
          await api.toCanvas(image, url.href, {width:184, margin:2});
          qr.replaceChildren(image, el('small', {}, '用同一瀏覽器開啟試用輸碼頁。加入及確認在接收分頁完成。'));
        } catch { qr.replaceChildren(el('small', {}, 'QR 無法顯示，可以直接使用示意代碼。')); }
        qr.hidden = false;
      });
      return [
        title('連結你的設計團隊', '用合成案件試走代碼、加入請求與屋主確認。'),
        el('section', {class:'team-demo-card team-demo-invite'},
          el('h2', {}, '「' + DEMO_HOME + '」的示意代碼'), codeOpen ? el('strong', {class:'team-demo-code'}, invitation.code) : el('p', {}, invitation?.code ? '示意代碼已過期。' : invitation ? '示意代碼已關閉。' : '目前沒有可用的示意代碼。'),
          codeOpen && el('small', {}, '約 ' + timeLeft(invitation) + ' 小時內有效'),
          codeOpen && state.localInvitation && el('small', {}, '這個瀏覽器無法在分頁間儲存代碼。請在同一分頁切換角色試用。'),
          codeOpen ? bar('代碼操作',
            action('複製代碼', async () => {
              try { await navigator.clipboard.writeText(invitation.code); status.textContent = '已複製示意代碼。'; }
              catch { status.textContent = '可以直接選取上方六碼代碼。'; }
            }, true),
            !state.localInvitation && showQR,
            action('關閉代碼', () => save({localInvitation:close(),pendingInvitation:null,request:access() ? 'allowed' : 'closed'}, '示意代碼已關閉。'))) :
            action('建立示意代碼', resetInvitation, true),
          status, qr),
        el('section', {class:'team-demo-card'},
          el('h2', {}, waiting ? '有團隊想加入' : '團隊連結'),
          waiting ? [
            item('A', DEMO_TEAM, '待你決定'),
            el('fieldset', {class:'team-demo-radios'}, el('legend', {}, '他們可以做什麼'),
              [['propose','送提案，我確認'],['discuss','只能看和留言']].map(([value,label]) =>
                el('label', {}, el('input', {type:'radio',name:'team-demo-permission',value,
                  ...(state.permission === value ? {checked:''} : {}),onchange:() => { permission = value; }}), label))),
            bar('加入請求',
              action('允許示意團隊', () => acceptPending('allowed',permission), true),
              action('不要加入', () => acceptPending('denied'))),
          ] : access() ? [
            item('A', DEMO_TEAM, state.permission === 'propose' ? '可以留言與準備提案' : '可以查看與留言'),
            bar('團隊連結', nav('開啟共同空間','team-room','owner','button primary'),
              action('移出示意團隊', () => save({request:'closed',localInvitation:close(),pendingInvitation:null}, '示意團隊已移出，原有討論仍可查看。'))),
          ] : [el('p', {}, state.request === 'denied' ? '本次示意請求已拒絕。' : '目前沒有加入請求。'),
            nav('以團隊角色輸入代碼','team-join','team')],
        ),
        el('div', {class:'team-demo-mobile-role'}, nav('用團隊角色試看','team-cases','team')),
      ];
    };

    const cases = () => {
      const status = pending() ? '等屋主確認' : state.request === 'denied' ? '示意請求已拒絕' : '用代碼加入';
      const activeColumn = state.proposal === 'accepted' ? 2 : 1;
      return [
        title('案件', '每張卡是團隊流程的試用案例。', nav('用屋主代碼加入','team-join','team','button primary')),
        el('div', {class:'team-demo-board'}, ['新邀請', '丈量', '報價', '簽約', '施工'].map((label,index) =>
          el('section', {class:'team-demo-column'}, el('h2', {}, label),
            index === 0 && !access() ? el('article', {class:'team-demo-card'}, el('strong', {}, DEMO_HOME),
              el('small', {}, status), nav('查看加入狀態','team-join','team')) :
            index === activeColumn && access() ? el('article', {class:'team-demo-card'}, el('strong', {}, DEMO_HOME),
              el('small', {}, '客廳・' + version()),
              state.role !== 'sales' && nav(state.role === 'builder' ? '已確認清單' : '共同空間', state.role === 'builder' ? 'team-decisions' : 'team-room','team')) :
            el('p', {class:'muted'}, '此階段沒有示意案')))),
      ];
    };

    const join = () => {
      const status = el('p', {class:'team-demo-note', role:'status'});
      const form = el('form', {class:'team-demo-card team-demo-join', onsubmit:event => {
        event.preventDefault();
        const value = event.currentTarget.elements.invite.value.trim().toUpperCase();
        const invitation = currentInvitation();
        if (!invitation) { status.textContent = '這個分頁找不到可核對的示意代碼。請回到顯示代碼的瀏覽器。'; return; }
        if (!invitation.code) { status.textContent = '這組示意代碼已關閉。'; return; }
        if (!timeLeft(invitation)) { status.textContent = '這組示意代碼已過期。'; return; }
        if (value !== invitation.code) { status.textContent = '找不到這組示意代碼，請再核對。'; return; }
        save({request:'pending',pendingInvitation:{code:invitation.code,expires:invitation.expires}}, '已在本分頁建立示意請求。');
      }},
      el('label', {for:'team-demo-key'}, '六碼示意代碼'),
      el('input', {id:'team-demo-key',name:'invite',maxlength:6,autocapitalize:'characters',autocomplete:'off',spellcheck:'false',
        value:/^[A-Z2-9]{6}$/.test(code) ? code : '',required:''}),
      el('small', {}, '在這個分頁切換角色，試走允許或拒絕。'),
      el('button', {type:'submit',class:'button primary'}, '建立示意加入請求'), status);
      return [
        title('輸入屋主給你的代碼', '代碼只用來試走加入。本案須由示意屋主允許，才能切到團隊共同空間。', nav('回案件','team-cases','team')),
        pending() ? el('section', {class:'team-demo-card'}, el('h2', {}, '等屋主確認'),
          el('p', {}, '這份示意請求已在本分頁建立。'), nav('切回屋主確認','team-connect','owner','button primary')) :
        access() ? el('section', {class:'team-demo-card'}, el('h2', {}, '示意屋主已允許'),
          nav('回案件','team-cases','team','button primary')) : form,
      ];
    };

    const roomNav = () => el('div', {class:'team-demo-actions team-demo-tabs',role:'group','aria-label':'共同空間'},
      nav('討論','team-room'), nav('已確認清單','team-decisions'),
      ...(team && state.role === 'builder' ? [] : [el('a', {href:makeUrl('team-decisions') + '&summary=quote',class:'button secondary'}, '報價')]),
      el('a', {href:makeUrl('team-decisions') + '&summary=drawings',class:'button secondary'}, '施工圖'));
    const noAccess = heading => [title(heading, '這個試用角色目前看不到此頁。'),
      el('div', {class:'team-demo-card'}, nav('回案件','team-cases','team','button primary'),
        nav('切回屋主角色','team-connect','owner'))];
    const discuss = () => {
      if (forbiddenRoom) return noAccess('共同空間');
      const input = el('input', {name:'message',maxlength:140,placeholder:'留言，或選擇位置',required:'','aria-label':'留言'});
      const where = el('select', {name:'spot','aria-label':'留言位置'}, ['整間客廳', ...MARKS].map(value => el('option', {value}, value)));
      const proposal = el('section', {class:'team-demo-card team-demo-proposal'},
        el('strong', {}, '提案 P2：電視牆改橡木格柵'),
        pill({pending:'待屋主確認',accepted:'已確認',rejected:'未採用'}[state.proposal], state.proposal === 'accepted' ? 'green' : 'linen'),
        el('small', {}, '示意價差 ＋1.8 萬'),
        state.proposal === 'pending' && !team && bar('提案決定',
          action('確認採用', () => save({proposal:'accepted',decidedAt:Date.now()}, '示意提案已確認，清單更新為 v5。'), true),
          action('不採用', () => save({proposal:'rejected'}, '這項示意提案沒有列入清單。'))),
        action('看材質對照', () => { display = 'compare'; redraw(); }));
      const notes = [...EXAMPLE_NOTES,...state.notes];
      return [
        title(DEMO_HOME + '・共同空間', '客廳・目前 ' + version(),
          nav(team ? '回案件' : '回連結團隊',team ? 'team-cases' : 'team-connect')),
        roomNav(),
        el('div', {class:'team-demo-workspace'},
          el('aside', {class:'team-demo-card team-demo-versions'}, el('h2', {}, '版本與提案'),
            el('ol', {}, [
              ['P2','橡木格柵提案'], [version(),'目前示意版本'], ['P1','天花板降 10 公分'], ['v3','調整沙發位置'],
            ].map(([ver,text])=>el('li',{},el('strong',{},ver),el('span',{},text))))),
          el('section', {class:'team-demo-visual','aria-label':'示意客廳'},
            el('div', {class:'team-demo-scene'},
              display === 'plan' ? plan() : display === 'compare' ?
                el('div', {class:'team-demo-compare'}, [['hq-living-1.jpg','目前材質'],['hq-living-2.jpg','提案材質示意']].map(([src,label])=>
                  el('figure', {}, picture(src,label), el('figcaption', {}, label)))) : model(),
              display !== 'compare' && el('div', {class:'team-demo-marks'}, MARKS.map((label,i) =>
                button(String(i+1) + ' ' + label, () => { where.value = label; input.focus(); }, null, 'pill-btn')))),
            bar('顯示方式', [['model','3D'],['plan','平面'],['compare','比較']].map(([kind,name]) =>
              button(name, () => { display = kind; redraw(); }, display === kind, 'secondary')))),
          el('section', {class:'team-demo-discussion'}, el('h2', {}, '討論'), proposal,
            el('ul', {class:'team-demo-comments'}, notes.slice(-8).map(([name,message,ver,spot]) =>
              el('li', {}, el('strong', {}, name), el('small', {}, ver + '・' + spot), el('p', {}, message)))),
            el('form', {class:'team-demo-comment',onsubmit:event=>{
              event.preventDefault();
              const text = input.value.trim();
              if (!text) return;
              save({notes:[...state.notes,[team ? ROLES[state.role][0] : '示意屋主',text,version(),where.value]].slice(-16)},'留言已加入試用討論。');
            }}, where,input,el('button',{type:'submit',class:'button primary'},'新增留言')))),
      ];
    };

    const decisions = () => {
      if (forbiddenDetails) return noAccess('已確認清單');
      const showQuote = !team || state.role !== 'builder';
      const rows = [
        ...(state.proposal === 'accepted' ? [[...PROPOSAL.slice(0,2), '示意屋主確認・v5・' + new Date(state.decidedAt).toLocaleDateString('zh-TW'), PROPOSAL[3]]] : []),
        ...CONFIRMED,
      ];
      const summary = new URLSearchParams(location.hash.split('?')[1]).get('summary');
      const exportPreview = () => {
        const url = URL.createObjectURL(new Blob([
          ['試用已確認清單・' + DEMO_HOME + '・' + version(),...rows.map(row=>(showQuote ? row : row.slice(0,3)).join('　'))].join('\n'),
        ], {type:'text/plain;charset=utf-8'}));
        const download = el('a', {href:url,download:'試用已確認清單.txt'});
        download.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      return [
        title('已確認清單', DEMO_HOME + '・' + version(), bar('清單操作',
          nav(team && state.role === 'builder' ? '回案件' : '回共同空間', team && state.role === 'builder' ? 'team-cases' : 'team-room'),
          action('下載試用清單',exportPreview,true))),
        roomNav(),
        el('div', {class:'team-demo-stats'}, [['已確認',rows.length + ' 項'],['待屋主確認',state.proposal === 'pending' ? '1 項' : '0 項'],
          ...(showQuote ? [['示意報價',state.proposal === 'accepted' ? '36.3 萬' : '34.5 萬']] : [])].map(([label,value])=>
          el('div', {class:'team-demo-card'}, el('small',{},label), el('strong',{},value)))),
        summary === 'drawings' && el('figure',{class:'team-demo-card team-demo-plan'},plan(),el('figcaption',{},'客廳示意平面・供試用')),
        summary === 'quote' && showQuote && el('p',{class:'team-demo-note'},'示意估價用來比較提案差額，正式金額由團隊丈量後提供。'),
        state.proposal === 'pending' && el('div', {class:'team-demo-card team-demo-pending'},
          el('h2', {}, '待確認提案'), el('p', {}, PROPOSAL[0] + '・' + PROPOSAL[1]),
          nav('回共同空間檢視','team-room')),
        el('ul',{class:'team-demo-list','aria-label':'已確認的項目'},rows.map(([name,detail,who,impact])=>
          el('li',{class:'team-demo-card'},el('div',{},el('strong',{},name),el('p',{},detail)),el('small',{},who),showQuote && el('span',{},impact),pill('已確認','green')))),
        team && state.role === 'builder' && el('form',{class:'team-demo-card team-demo-comment',onsubmit:event=>{
          event.preventDefault();
          const progress = event.currentTarget.elements.progress.value.trim();
          if (progress) save({progress},'已留下一筆試用進度。');
        }},el('label',{for:'team-demo-progress'},'施工進度'),el('input',{id:'team-demo-progress',name:'progress',maxlength:80,required:''}),
        el('button',{type:'submit',class:'button primary'},'記下試用進度'),state.progress && el('p',{},state.progress)),
      ];
    };

    const members = () => [
      title('團隊成員', '用下列合成角色試看案件、共同空間與清單。'),
      el('ul', {class:'team-demo-list','aria-label':'示意成員'}, MEMBERS.map(([letter,name,role]) =>
        el('li',{class:'team-demo-card'},
          item(letter,name,ROLES[role][0]), el('span',{},ROLES[role][1]),
          state.role === role ? pill('目前試用角色','green') :
            action('切換為' + ROLES[role][0], () => { display = 'model'; save({role}, '已切換成 ' + ROLES[role][0] + ' 試用視角。'); })))),
    ];

    const screens = {'team-connect':connect,'team-cases':cases,'team-join':join,'team-room':discuss,'team-decisions':decisions,'team-members':members};
    const sharedRoom = page === 'team-room' || page === 'team-decisions';
    return el('div', {class:'team-demo','data-demo-page':page}, head,
      el('div', {class:'team-demo-shell' + (sharedRoom ? ' team-demo-wide' : '')}, !sharedRoom && menu,
        el('section', {class:'team-demo-page'}, report && note(report), ...screens[page]())));
  };
}
