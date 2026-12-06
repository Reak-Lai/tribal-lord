// 遊戲 2 第 1 週：單城、三資源、六建築、時間戳累積、本機存檔。規格 12-03-單城資源與建築規格.md。
(() => {
  'use strict';
  const C = window.CONFIG;
  const IDS = ['town', 'lumber', 'quarry', 'farm', 'storage', 'house'];
  const NAME = { town: '主城', lumber: '伐木場', quarry: '採石場', farm: '農田', storage: '倉庫', house: '房屋' };
  const RES = ['wood', 'stone', 'food'];
  const RES_NAME = { wood: '木', stone: '石', food: '糧' };
  const TOWN_PREREQ = ['lumber', 'quarry', 'farm', 'storage']; // 規則 A；房屋不列入
  // 格位位置（地圖座標，主畫面 v3.2 往右平移 80）。cx = 中心 x，top = 建築圖上緣。
  const SLOT_POS = {
    quarry: { cx: 235, top: 108 }, town: { cx: 345, top: 180 }, storage: { cx: 273, top: 256 },
    lumber: { cx: 375, top: 288 }, house: { cx: 325, top: 400 }, farm: { cx: 151, top: 480 },
  };
  const DEV = new URLSearchParams(location.search).has('dev');

  // —— 時鐘（開發版可整個時鐘乘倍率，§7-8） ——
  const DEV_KEY = 'game2_dev_offset';
  let devOffset = DEV ? Number(localStorage.getItem(DEV_KEY)) || 0 : 0;
  let devSpeed = 1, anchorReal = 0, anchorGame = 0;
  function now() {
    if (!DEV) return Date.now();
    return devSpeed === 1 ? Date.now() + devOffset : anchorGame + (Date.now() - anchorReal) * devSpeed;
  }
  function setDevSpeed(s) {
    const g = now();
    devSpeed = s; anchorReal = Date.now(); anchorGame = g;
    devOffset = g - Date.now();
    localStorage.setItem(DEV_KEY, String(devOffset));
  }

  // —— 規則（純函式） ——
  const rateOf = (id, lv) => (lv > 0 ? C.PROD[id].base * Math.pow(C.PROD_GROWTH, lv - 1) : 0);
  const capOf = (lv) => Math.floor(C.CAP_BASE * Math.pow(C.CAP_GROWTH, lv));
  const timeOf = (id, lv) => (id === 'town' ? C.TOWN_TIME : C.OTHER_TIME)[lv] * 1000;
  const costOf = (id, lv) => { const c = C.COST[id][lv]; return { wood: c[0], stone: c[1], food: c[2] }; };
  function rates(s) {
    const r = { wood: 0, stone: 0, food: 0 };
    for (const id in C.PROD) r[C.PROD[id].res] += rateOf(id, s.lv[id]);
    return r;
  }
  function accrue(s, t) {
    const h = (t - s.lastTs) / 3600000;
    if (h <= 0) return;
    const r = rates(s), cap = capOf(s.lv.storage);
    for (const k of RES) s.res[k] = Math.min(s.res[k] + r[k] * h, cap);
  }
  // §3.4 settle(now)：依完成時間先後逐段結算。
  function settle(s, t) {
    if (t < s.lastTs) { s.lastTs = t; return false; }
    const done = s.build.filter((b) => b.endTs <= t).sort((a, b) => a.endTs - b.endTs);
    for (const b of done) {
      accrue(s, b.endTs);
      s.lastTs = Math.max(s.lastTs, b.endTs);
      s.lv[b.id] += 1;
      s.build = s.build.filter((x) => x !== b);
    }
    accrue(s, t);
    s.lastTs = t;
    return done.length > 0;
  }
  const missingPrereq = (s) => TOWN_PREREQ.filter((id) => s.lv[id] < s.lv.town);
  const shortOf = (s, id) => {
    const c = costOf(id, s.lv[id]); const out = {};
    for (const k of RES) { const have = Math.floor(s.res[k] + 1e-6); if (have < c[k]) out[k] = c[k] - have; }
    return out;
  };
  // 主按鈕狀態。順序：Lv8 → 施工中 → 建造位已滿 → 等級條件 → 資源不足 → 建造／升級。
  function buttonState(s, id, t) {
    const lv = s.lv[id];
    if (lv >= C.MAX_LV) return { label: '青銅時代未開放' };
    const b = s.build.find((x) => x.id === id);
    if (b) return { label: '施工中', endTs: b.endTs };
    if (s.build.length >= C.SLOTS) return { label: '建造位已滿' };
    if (id === 'town' ? missingPrereq(s).length : lv + 1 > s.lv.town) {
      return { label: id === 'town' ? '前置未滿足' : '需主城 Lv' + (lv + 1) };
    }
    if (Object.keys(shortOf(s, id)).length) return { label: '資源不足' };
    return { label: lv === 0 ? '建造' : '升級', ok: true };
  }
  function startUpgrade(s, id, t) {
    settle(s, t);
    if (!buttonState(s, id, t).ok) return false;
    const c = costOf(id, s.lv[id]);
    for (const k of RES) s.res[k] = Math.max(0, s.res[k] - c[k]);
    s.build.push({ id, endTs: t + timeOf(id, s.lv[id]) });
    return true;
  }

  // —— 存檔（§3.5） ——
  function newState() {
    return { ver: 1, lastTs: now(), res: { ...C.START_RES }, lv: { ...C.START_LV }, build: [] };
  }
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isInt = (v) => Number.isInteger(v);
  // 匯入檢查：ver、欄位齊全、主城 1～8、其他 0～8、資源 ≥ 0、build ≤ 2 且不重複。
  function parseSave(obj) {
    if (!obj || typeof obj !== 'object' || obj.ver !== 1) return null;
    if (!isNum(obj.lastTs) || !obj.res || !obj.lv || !Array.isArray(obj.build)) return null;
    for (const k of RES) if (!isNum(obj.res[k]) || obj.res[k] < 0) return null;
    for (const id of IDS) {
      const v = obj.lv[id], min = id === 'town' ? 1 : 0;
      if (!isInt(v) || v < min || v > C.MAX_LV) return null;
    }
    if (obj.build.length > C.SLOTS) return null;
    const seen = new Set();
    for (const b of obj.build) {
      if (!b || !IDS.includes(b.id) || !isNum(b.endTs) || seen.has(b.id)) return null;
      seen.add(b.id);
    }
    return {
      ver: 1, lastTs: obj.lastTs,
      res: { wood: obj.res.wood, stone: obj.res.stone, food: obj.res.food },
      lv: Object.fromEntries(IDS.map((id) => [id, obj.lv[id]])),
      build: obj.build.map((b) => ({ id: b.id, endTs: b.endTs })),
    };
  }
  // 存檔損壞：先把原始資料寫入備份鍵，再開新檔並顯示提示（§10）。備份失敗就不覆蓋舊檔。
  let allowSave = true, saveBroken = false;
  function load() {
    // 提示是否顯示只看旗標，不依這次是否再偵測到損壞。Autosave 寫入新檔後重整仍要顯示，直到按 ×。
    if (localStorage.getItem(C.SAVE_NOTICE_KEY)) saveBroken = true;
    const raw = localStorage.getItem(C.SAVE_KEY);
    if (raw == null) return newState();
    try { const s = parseSave(JSON.parse(raw)); if (s) return s; } catch (e) { /* 損壞 */ }
    try { localStorage.setItem(C.SAVE_BACKUP_KEY, raw); }
    catch (e) { allowSave = false; saveBroken = true; return newState(); }
    localStorage.setItem(C.SAVE_NOTICE_KEY, '1');
    saveBroken = true;
    return newState();
  }
  function save() { if (allowSave) localStorage.setItem(C.SAVE_KEY, JSON.stringify(state)); }
  const exportStr = () => btoa(JSON.stringify(state));
  function importStr(str) {
    let s = null;
    try { s = parseSave(JSON.parse(atob(String(str).trim()))); } catch (e) { s = null; }
    if (!s) return false;
    state = s;
    settle(state, now());
    save();
    return true;
  }

  // —— 格式 ——
  const fl = Math.floor;
  const show = (v) => Math.floor(v + 1e-6); // 顯示用：無條件捨去，容許浮點誤差
  // 頂欄縮寫：未滿 1000 寫整數；以上一律一位小數。小數無條件捨去，顯示值不會超過實際持有。
  // 999,950 → 999.9K（不進位成 1.0M）；1,000,000 → 1.0M。K／M 固定一位小數（1.0K 不寫 1K）。
  function compactRes(v) {
    const n = show(v);
    if (n < 1000) return String(n);
    if (n < 1e6) return (Math.floor(n / 100) / 10).toFixed(1) + 'K';
    return (Math.floor(n / 1e5) / 10).toFixed(1) + 'M';
  }
  function commaRes(v) { return show(v).toLocaleString('en-US'); }
  window.GAME_FMT = { compactRes, commaRes };
  function fmtLeft(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    const h = fl(sec / 3600), m = fl((sec % 3600) / 60), x = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h ? h + ':' + p(m) + ':' + p(x) : p(m) + ':' + p(x);
  }
  function fmtDur(ms) {
    const sec = ms / 1000;
    if (sec < 60) return sec + ' 秒';
    return (sec / 60) + ' 分';
  }
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const HAMMER = '<img src="art/ui/icon_queue_hammer_32.webp" alt="">';
  const Q_HAMMER = '<img class="q-hammer" src="art/ui/icon_queue_hammer_32.webp" alt="">';
  const timerSpan = (endTs) => '<span data-end="' + endTs + '">' + fmtLeft(endTs - now()) + '</span>';

  // —— 狀態 ——
  let state = load();
  settle(state, now());
  save();
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');

  // 提示文字 §10 未指定，暫用這句，已列入待問。
  const SAVE_HINT_TEXT = '存檔損壞，已另存備份並開新檔。';
  function showSaveHint(on) {
    const el = $('save-hint');
    if (!el) return;
    $('save-hint-text').textContent = SAVE_HINT_TEXT;
    el.hidden = !on;
  }
  $('save-hint-close').addEventListener('click', () => {
    localStorage.removeItem(C.SAVE_NOTICE_KEY);
    showSaveHint(false);
  });
  if (saveBroken) showSaveHint(true);


  // —— 城市層：拖移（t1063u） ——
  const viewport = $('city-viewport');
  const layer = $('city-layer');
  const PAD = C.MAP_PAD, LAYER_W = C.MAP_W + PAD.left + PAD.right, LAYER_H = C.MAP_H + PAD.top + PAD.bottom;
  layer.style.width = LAYER_W + 'px';
  layer.style.height = LAYER_H + 'px';
  Object.assign($('map-content').style, { left: PAD.left + 'px', top: PAD.top + 'px', width: C.MAP_W + 'px', height: C.MAP_H + 'px' });
  $('path-svg').setAttribute('viewBox', '0 0 ' + C.MAP_W + ' ' + C.MAP_H);
  let off = { x: 0, y: 0 };
  function clampOff(o) {
    const minX = Math.min(0, viewport.clientWidth - LAYER_W);
    const minY = Math.min(0, viewport.clientHeight - LAYER_H);
    return { x: Math.min(0, Math.max(minX, o.x)), y: Math.min(0, Math.max(minY, o.y)) };
  }
  // 名牌與建築上方的倒數膠囊不超出畫面：只在水平方向平移，最多移半個寬度，仍連著建築圖。
  function clampTags() {
    const vr = viewport.getBoundingClientRect();
    const shift = (el, holder) => {
      holder.style.removeProperty('--dx');
      const r = el.getBoundingClientRect();
      let d = 0;
      if (r.right > vr.right - 4) d = vr.right - 4 - r.right;
      else if (r.left < vr.left + 4) d = vr.left + 4 - r.left;
      d = Math.max(-r.width / 2, Math.min(r.width / 2, d));
      if (d) holder.style.setProperty('--dx', d + 'px');
    };
    document.querySelectorAll('.slot').forEach((sl) => {
      const tag = sl.querySelector('.tag'), pill = sl.querySelector('.pill');
      shift(tag, tag);
      if (pill) shift(pill, pill.parentElement);
    });
  }
  function applyOff() { layer.style.transform = 'translate3d(' + off.x + 'px,' + off.y + 'px,0)'; clampTags(); }
  const qRight = $('q-toggle').getBoundingClientRect().right;
  off = clampOff({ x: -(PAD.left + SLOT_POS.quarry.cx - qRight - C.MAP_START_GAP), y: -PAD.top });
  applyOff();
  window.addEventListener('resize', () => { off = clampOff(off); applyOff(); });

  let drag = null;
  viewport.addEventListener('pointerdown', (e) => {
    if (openId) return;
    viewport.setPointerCapture(e.pointerId);
    const slot = e.target.closest('.slot');
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: off.x, oy: off.y, moved: false, slot: slot && slot.dataset.id };
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < C.DRAG_THRESHOLD) return;
    drag.moved = true;
    off = clampOff({ x: drag.ox + dx, y: drag.oy + dy });
    applyOff();
  });
  // 觸控在 pointerup 之後會補發 click。若此時選單已開，click 會落到關閉鈕或「建造」。
  // 打開後先吞掉下一次 click；若瀏覽器沒補發（例如部分 WebKit），下一次 pointerdown 就取消。
  let swallowClick = false;
  document.addEventListener('click', (e) => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('pointerdown', () => { swallowClick = false; }, true);
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!cancelled && !d.moved && d.slot) {
      swallowClick = true;
      openPopup(d.slot);
    }
  }
  viewport.addEventListener('pointerup', (e) => endDrag(e, false));
  viewport.addEventListener('pointercancel', (e) => endDrag(e, true));

  // —— 主畫面 ——
  function bldStage(lv) { return lv <= 0 ? 0 : lv <= 3 ? 1 : lv <= 6 ? 2 : 3; }
  // Lv0 五棟共用待建地基 bld_plot_s0，大小照各自 BLD_SCALE；升到 Lv1 換成各自的 s1。
  function bldSrc(id, lv) {
    const st = bldStage(lv);
    return st ? 'art/buildings/bld_' + C.BLD_FILE[id] + '_s' + st + '.webp' : 'art/buildings/bld_plot_s0.webp';
  }
  // 建築選單插圖：Lv0 用 _lv0（主城沒有 Lv0），其餘用階段 1 成品。
  const illustSrc = (id, lv) => 'art/ui/illust_bld_' + C.BLD_FILE[id] + (lv === 0 && id !== 'town' ? '_lv0' : '') + '.webp';

  $('slots').innerHTML = IDS.map((id) =>
    '<div class="slot" data-id="' + id + '" style="left:' + SLOT_POS[id].cx + 'px;top:' + SLOT_POS[id].top + 'px">' +
    '<div class="float-timer"></div><div class="shape is-' + id + '"><img class="bld" alt=""></div>' +
    '<div class="tag"><span class="name"></span><span class="sub"></span></div></div>').join('');

  function renderMain(t) {
    const r = rates(state), cap = capOf(state.lv.storage);
    for (const k of RES) {
      const el = $('res-' + k);
      const v = show(state.res[k]);
      const full = state.res[k] >= cap - 1e-6;
      el.innerHTML = '<span class="res-name">' + RES_NAME[k] + '</span> ' + compactRes(v);
      el.classList.toggle('is-full', full);
      el.classList.toggle('is-warn', !full && state.res[k] >= cap * 0.9);
      $('res-line-' + k).textContent = RES_NAME[k] + ' ' + commaRes(v) + ' / ' + commaRes(cap) + ' / +' + commaRes(fl(r[k])) + '/時';
    }
    for (const id of IDS) {
      const slot = document.querySelector('.slot[data-id="' + id + '"]');
      const lv = state.lv[id];
      const b = state.build.find((x) => x.id === id);
      slot.querySelector('.name').textContent = NAME[id] + ' Lv' + lv;
      const st = bldStage(lv);
      slot.classList.toggle('is-built', st > 0);
      slot.classList.toggle('is-plot', st === 0);
      const img = slot.querySelector('.bld');
      const src = bldSrc(id, lv);
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      slot.style.setProperty('--sw', (C.BLD_SCALE[id] * C.BLD_BASE) + 'px');
      const sub = (!b && lv === 0) ? '可建設' : '';
      const subEl = slot.querySelector('.sub');
      subEl.textContent = sub; subEl.hidden = !sub;
      slot.querySelector('.float-timer').innerHTML = b ? '<span class="pill">' + HAMMER + fmtLeft(b.endTs - t) + '</span>' : '';
    }
    // F2：每個建造位一列（建築名、等級、倒數），空位留空白列。
    const rows = [];
    for (let k = 0; k < C.SLOTS; k++) {
      const b = state.build[k];
      rows.push(b
        ? '<div class="q-row"><div class="q-name">' + NAME[b.id] + ' ' + state.lv[b.id] + '→' + (state.lv[b.id] + 1) + '</div><div class="q-time">' + Q_HAMMER + fmtLeft(b.endTs - t) + '</div></div>'
        : '<div class="q-row is-empty"></div>');
    }
    $('q-rows').innerHTML = rows.join('');
    const qLabel = '建造 ' + state.build.length + '/' + C.SLOTS;
    $('q-head').textContent = qLabel;
    $('q-badge').textContent = qLabel;
    clampTags();
  }

  // —— 彈窗 ——
  const popup = $('popup');
  const overlay = $('overlay');
  let openId = null;
  let tab = 'upgrade';
  let lastScrollHtml = '', lastFooterKey = '';
  const labor = {}; // 每棟人力滑桿值（示意，本週不存檔、不影響產出）

  function row(label, value, alt, cls) {
    return '<div class="data-row' + (alt ? ' is-alt' : '') + '"><span class="row-label">' + label + '</span><span class="row-value' + (cls ? ' ' + cls : '') + '">' + value + '</span></div>';
  }
  const unit = (id) => RES_NAME[C.PROD[id].res] + '／時';

  // 捲動區：插圖、等級、效果、條件。兩個建造位都占用時加上兩個倒數（§6）。
  function scrollHtml(id) {
    const s = state, lv = s.lv[id], max = lv >= C.MAX_LV;
    const illust = '<div class="illust"><img src="' + illustSrc(id, lv) + '" alt=""></div>';
    const level = '<div class="level-line">' + (max ? 'Lv' + lv + '（第一版上限）' : (lv === 0 ? 'Lv0（未建）' : 'Lv' + lv) + ' → Lv' + (lv + 1)) + '</div>';
    const rows = [];
    if (id === 'town') {
      rows.push(['本級效果', '其他建築上限 Lv' + lv]);
      if (!max) rows.push(['下一級效果', '其他建築上限 Lv' + (lv + 1)]);
    } else if (C.PROD[id]) {
      rows.push(['產量', max ? fl(rateOf(id, lv)) + ' ' + unit(id) : fl(rateOf(id, lv)) + ' → ' + fl(rateOf(id, lv + 1)) + ' ' + unit(id)]);
    } else if (id === 'storage') {
      rows.push(['容量', max ? String(capOf(lv)) : capOf(lv) + ' → ' + capOf(lv + 1)]);
    } else {
      rows.push(['效果', '<span class="pending">待定</span>']);
    }
    let effects = '<div class="info-table">' + rows.map((r, i) => row(r[0], r[1], i % 2)).join('');
    if (id === 'storage') effects += '<div class="note-row">三種資源各自適用</div>';
    if (id === 'house') effects += '<div class="note-row">人口系統上線後生效</div>';
    let cond = '';
    if (!max) {
      if (id === 'town') {
        cond += '<div class="section-header">升級條件</div>';
        TOWN_PREREQ.forEach((p, i) => {
          const okp = s.lv[p] >= lv;
          cond += row(NAME[p], 'Lv' + s.lv[p] + ' ≥ ' + lv + (okp ? '（已達）' : '（未達）'), i % 2, okp ? '' : 'is-short');
        });
        cond += '<div class="note-row">房屋不列入條件</div>';
      } else {
        const okc = lv + 1 <= s.lv.town;
        cond += row(lv === 0 ? '建設條件' : '升級條件', '需主城 Lv' + (lv + 1) + (okc ? '（已達）' : '（未達）'), rows.length % 2, okc ? '' : 'is-short');
      }
    }
    // 畫面高度 ≤640：主城的 4 條前置移到等級下面、插圖和說明上面，一打開就看得到。更高的畫面維持原排法。
    if (id === 'town' && cond && stage.clientHeight <= 640) {
      return level + '<div class="info-table">' + cond + '</div>' + illust + effects + '</div>';
    }
    return illust + level + effects + cond + '</div>';
  }

  // 底部固定：成本（含持有，不足標紅並顯示缺多少）、建造時間、主按鈕。
  function footerHtml(id, t) {
    const s = state, lv = s.lv[id], st = buttonState(s, id, t);
    let h = '<div class="cost-block"><div class="info-table">';
    if (lv < C.MAX_LV) {
      const c = costOf(id, lv), short = shortOf(s, id);
      h += '<div class="section-header">' + (lv === 0 ? '建設' : '升級') + '成本（暫定）</div>';
      RES.forEach((k, i) => {
        h += '<div class="data-row cost-row' + (i % 2 ? ' is-alt' : '') + (short[k] ? ' is-short' : '') + '"><span class="row-label">' + RES_NAME[k] +
          '</span><span class="row-value">' + c[k] + ' <span class="holding">(持有 ' + show(s.res[k]) + ')</span>' +
          (short[k] ? '<span class="short-by">缺 ' + short[k] + '</span>' : '') + '</span></div>';
      });
      h += row('建造時間', fmtDur(timeOf(id, lv)), false);
    }
    h += '</div></div><div class="btn-bar"><button class="main-btn' + (st.ok ? '' : ' is-disabled') + '" type="button" data-act="upgrade"' + (st.ok ? '' : ' aria-disabled="true"') + '>' +
      st.label + '</button></div>';
    return h;
  }

  function laborHtml(id) {
    return '<div class="labor-body"><div class="labor-banner">人口系統上線後生效</div>' +
      '<div class="level-line" id="labor-level"></div>' +
      '<div class="info-table">' + row('滿額', C.LABOR_FULL + ' 人<span class="holding">（示意，依等級而定）</span>', false) +
      row('閒置人口', C.LABOR_IDLE + ' 人<span class="holding">（示意）</span>', true) + '</div>' +
      '<div><div class="labor-readout"><div class="labor-assign" id="labor-assign"></div><div class="labor-live-output" id="labor-live"></div></div>' +
      '<div class="slider" id="labor-slider" role="slider" aria-label="分配人力" aria-valuemin="0" aria-valuemax="' + C.LABOR_FULL + '" tabindex="0">' +
      '<div class="slider-track" id="slider-track"><div class="slider-fill" id="slider-fill"></div><div class="slider-thumb" id="slider-thumb"></div></div>' +
      '<div class="slider-ends"><span>0</span><span>' + C.LABOR_FULL + '</span></div></div></div>' +
      '<div class="info-table">' + row('產出效率', '<span id="labor-eff"></span>', false) + row('目前產出', '<span id="labor-out"></span>', true) + '</div>' +
      '<p class="labor-hint">拖曳分配人數。產出效率＝已分配／滿額，自動計算、只讀。畫面產量無條件捨去，內部累計用精確值。不可超過滿額或閒置人口。本週人口系統未上線，實際產出仍照 100% 計算。</p></div>';
  }

  const scrollWrap = (sid, inner) =>
    '<div class="popup-scroll-wrap"><div class="popup-scroll" id="' + sid + '">' + inner + '</div>' +
    '<div class="scroll-fade is-hidden"></div><div class="scrollbar-hint is-hidden"><div class="scrollbar-thumb"></div></div></div>';

  function openPopup(id) {
    setResSheet(false);
    openId = id; tab = 'upgrade'; lastScrollHtml = ''; lastFooterKey = '';
    const title = id === 'settings' ? '設定' : NAME[id];
    let h = '<header class="popup-title">' + title + '<button class="popup-close" type="button" aria-label="關閉" data-act="close"><svg viewBox="0 0 14 14"><path d="M2 2l10 10M12 2L2 12"/></svg></button></header>';
    if (id === 'settings') {
      h += '<div class="tab-panel is-active">' + scrollWrap('set-scroll', settingsHtml()) + '</div>';
    } else {
      if (C.PROD[id]) {
        h += '<div class="tab-bar" role="tablist"><button class="tab is-active" type="button" role="tab" data-tab="upgrade">升級</button>' +
          '<button class="tab" type="button" role="tab" data-tab="labor">人力</button></div>';
      }
      h += '<div class="tab-panel is-active" data-panel="upgrade">' + scrollWrap('up-scroll', '') + '<footer class="popup-footer" id="popup-footer"></footer></div>';
      if (C.PROD[id]) h += '<div class="tab-panel" data-panel="labor">' + scrollWrap('labor-scroll', laborHtml(id)) + '</div>';
    }
    popup.innerHTML = h;
    popup.setAttribute('aria-label', title);
    popup.hidden = false; overlay.hidden = false;
    stage.classList.add('modal-open');
    popup.querySelectorAll('.popup-scroll').forEach((sc) => sc.addEventListener('scroll', () => updateChrome(sc), { passive: true }));
    if (id === 'settings') bindSettings(); else if (C.PROD[id]) bindSlider(id);
    refreshPopup(now());
  }
  function closePopup() {
    openId = null; popup.hidden = true; overlay.hidden = true; popup.innerHTML = '';
    stage.classList.remove('modal-open');
  }
  function setTab(name) {
    if (name === 'labor' && state.lv[openId] === 0) return;
    tab = name;
    popup.querySelectorAll('.tab').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === name));
    popup.querySelectorAll('.tab-panel[data-panel]').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === name));
    popup.querySelectorAll('.popup-scroll').forEach(updateChrome);
  }
  // 底部淡出＋細捲軸（t1071u）
  function updateChrome(sc) {
    const wrap = sc.parentElement;
    const fade = wrap.querySelector('.scroll-fade'), hint = wrap.querySelector('.scrollbar-hint'), thumb = wrap.querySelector('.scrollbar-thumb');
    const overflow = sc.scrollHeight - sc.clientHeight;
    fade.classList.toggle('is-hidden', !(sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1));
    hint.classList.toggle('is-hidden', overflow <= 1);
    if (overflow > 1) {
      const thumbH = 36, maxTop = Math.max(0, hint.clientHeight - thumbH);
      thumb.style.height = thumbH + 'px';
      thumb.style.top = Math.round((sc.scrollTop / overflow) * maxTop) + 'px';
    }
  }
  function refreshPopup(t) {
    if (!openId || openId === 'settings') return;
    const id = openId;
    const sc = $('up-scroll');
    const html = scrollHtml(id);
    const skey = html.replace(/data-end="\d+">[^<]*/g, '');
    const fh = footerHtml(id, t), fkey = fh.replace(/data-end="\d+">[^<]*/g, '');
    if (skey !== lastScrollHtml) { const top = sc.scrollTop; sc.innerHTML = html; sc.scrollTop = top; lastScrollHtml = skey; }
    if (fkey !== lastFooterKey) { $('popup-footer').innerHTML = fh; lastFooterKey = fkey; }
    updateChrome(sc);
    if (C.PROD[id]) {
      const lt = popup.querySelector('.tab[data-tab="labor"]');
      const off0 = state.lv[id] === 0;
      lt.classList.toggle('is-disabled', off0);
      lt.setAttribute('aria-disabled', String(off0));
      renderLabor(id);
    }
  }

  // —— 人力滑桿（t1080u–t1084u） ——
  const laborMax = () => Math.min(C.LABOR_FULL, C.LABOR_IDLE);
  function renderLabor(id) {
    const n = labor[id] ?? laborMax();
    const exact = rateOf(id, state.lv[id]) * n / C.LABOR_FULL;
    $('labor-level').textContent = NAME[id] + ' Lv' + state.lv[id];
    $('labor-assign').textContent = '分配 ' + n + ' / ' + C.LABOR_FULL + ' 人';
    $('labor-live').textContent = fl(exact) + ' ' + unit(id);
    $('labor-eff').textContent = Math.round(n / C.LABOR_FULL * 100) + '%';
    $('labor-out').textContent = fl(exact) + ' ' + unit(id);
    const pct = (n / C.LABOR_FULL) * 100;
    $('slider-fill').style.width = pct + '%';
    $('slider-thumb').style.left = pct + '%';
    $('labor-slider').setAttribute('aria-valuenow', String(n));
  }
  function bindSlider(id) {
    const sl = $('labor-slider');
    const setFromX = (x) => {
      const r = $('slider-track').getBoundingClientRect();
      const v = Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * C.LABOR_FULL);
      labor[id] = Math.min(v, laborMax());
      renderLabor(id);
    };
    let pid = null;
    sl.addEventListener('pointerdown', (e) => { pid = e.pointerId; sl.setPointerCapture(pid); setFromX(e.clientX); e.preventDefault(); });
    sl.addEventListener('pointermove', (e) => { if (e.pointerId === pid) setFromX(e.clientX); });
    const up = (e) => { if (e.pointerId === pid) pid = null; };
    sl.addEventListener('pointerup', up);
    sl.addEventListener('pointercancel', up);
    sl.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      labor[id] = Math.min(laborMax(), Math.max(0, (labor[id] ?? laborMax()) + d));
      renderLabor(id); e.preventDefault();
    });
  }

  // —— 設定（§6、§7-9） ——
  function settingsHtml() {
    return '<div class="set-body">' +
      '<h3>匯出存檔</h3><textarea id="export-text" readonly></textarea>' +
      '<button class="set-btn" type="button" id="export-copy">複製</button><div class="set-msg" id="export-msg"></div>' +
      '<h3>匯入存檔</h3><textarea id="import-text" placeholder="貼上存檔字串"></textarea>' +
      '<button class="set-btn" type="button" id="import-ok">確認</button><div class="set-msg" id="import-msg"></div>' +
      (DEV ? '<h3>開發版</h3><div class="set-msg">時鐘倍率在畫面右上角切換（正式版移除）。</div>' : '') +
      '<div class="set-ver" id="app-version">' + esc(C.VERSION) + '</div></div>';
  }
  function bindSettings() {
    settle(state, now()); save();
    $('export-text').value = exportStr();
    $('export-copy').addEventListener('click', async () => {
      const ta = $('export-text');
      let ok = false;
      try { await navigator.clipboard.writeText(ta.value); ok = true; } catch (e) {
        ta.select(); try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      }
      $('export-msg').className = 'set-msg ' + (ok ? 'is-ok' : 'is-error');
      $('export-msg').textContent = ok ? '已複製到剪貼簿' : '無法自動複製，請長按文字框手動複製';
    });
    $('import-ok').addEventListener('click', () => {
      const ok = importStr($('import-text').value);
      $('import-msg').className = 'set-msg ' + (ok ? 'is-ok' : 'is-error');
      $('import-msg').textContent = ok ? '匯入成功' : '存檔字串無效（格式錯誤或等級超出 1～8），原本的存檔沒有改變';
      if (ok) { $('export-text').value = exportStr(); renderMain(now()); }
    });
  }

  popup.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act], [data-tab]');
    if (!a) return;
    if (a.dataset.tab) return setTab(a.dataset.tab);
    if (a.dataset.act === 'close') return closePopup();
    if (a.dataset.act === 'upgrade' && openId && openId !== 'settings') {
      const t = now();
      if (startUpgrade(state, openId, t)) { save(); renderMain(t); refreshPopup(t); }
    }
  });
  $('avatar').addEventListener('click', () => openPopup('settings'));

  // F2：佇列欄收合，狀態存本機。
  const queueEl = $('queue');
  function setQueueCollapsed(c, persist) {
    queueEl.classList.toggle('is-collapsed', c);
    $('q-toggle').setAttribute('aria-expanded', String(!c));
    if (persist) localStorage.setItem(C.QUEUE_COLLAPSE_KEY, c ? '1' : '0');
    clampTags();
  }
  setQueueCollapsed(localStorage.getItem(C.QUEUE_COLLAPSE_KEY) === '1', false);
  $('q-toggle').addEventListener('click', () => setQueueCollapsed(!queueEl.classList.contains('is-collapsed'), true));

  // F8：點頂欄開／關資源面板；× 或點面板外關閉。
  function setResSheet(open) {
    $('res-sheet').hidden = !open;
    $('res-bar').setAttribute('aria-expanded', String(!!open));
  }
  $('res-bar').addEventListener('click', (e) => {
    e.stopPropagation();
    setResSheet($('res-sheet').hidden);
  });
  $('res-bar').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    setResSheet($('res-sheet').hidden);
  });
  $('res-sheet').addEventListener('click', (e) => e.stopPropagation());
  $('res-sheet-close').addEventListener('click', (e) => { e.stopPropagation(); setResSheet(false); $('res-bar').focus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('res-sheet').hidden) return;
    e.preventDefault();
    setResSheet(false);
    $('res-bar').focus();
  });
  document.addEventListener('pointerdown', (e) => {
    if ($('res-sheet').hidden) return;
    if (e.target.closest('#res-sheet, #res-bar')) return;
    setResSheet(false);
  });

  // F4：地圖按鈕鎖住，點了只跳一行提示。
  let toastTimer = 0;
  document.querySelector('.nav-tab.is-locked').addEventListener('click', () => {
    const el = $('toast');
    el.textContent = '世界地圖尚未開放';
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, C.TOAST_MS);
  });

  // —— 每秒刷新 ——
  function tick() {
    const t = now();
    if (settle(state, t)) save();
    renderMain(t);
    refreshPopup(t);
    document.querySelectorAll('[data-end]').forEach((el) => { el.textContent = fmtLeft(Number(el.dataset.end) - t); });
    if (DEV && devSpeed !== 1) { devOffset = t - Date.now(); localStorage.setItem(DEV_KEY, String(devOffset)); }
  }
  tick();
  // 預設視角：若最右建築圖／佔位被裁切，只把相機往左推，不改 SLOT_POS。
  (function nudgeDefaultView() {
    const vr = viewport.getBoundingClientRect();
    let overflow = 0;
    document.querySelectorAll('.slot').forEach((sl) => {
      const img = sl.querySelector('img.bld');
      const el = (img && img.offsetWidth) ? img : sl.querySelector('.shape');
      if (!el) return;
      overflow = Math.max(overflow, el.getBoundingClientRect().right - (vr.right - 4));
    });
    if (overflow > 0) { off = clampOff({ x: off.x - overflow, y: off.y }); applyOff(); }
  })();
  setInterval(tick, 1000);
  setInterval(save, 10000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { settle(state, now()); save(); } });
  window.addEventListener('pagehide', () => { settle(state, now()); save(); });

  // —— 開發版：時鐘倍率開關（正式版移除） ——
  if (DEV) {
    const bar = $('dev-bar');
    bar.hidden = false;
    const draw = () => { bar.innerHTML = '<button type="button" id="dev-speed">時鐘 ×' + devSpeed + '</button>'; };
    draw();
    bar.addEventListener('click', () => { setDevSpeed(devSpeed === 1 ? C.DEV_SPEED : 1); draw(); tick(); });
    window.__game = {
      get state() { return state; }, now, settle, startUpgrade, buttonState, rates, capOf, rateOf, costOf, timeOf,
      setDevSpeed, setOffset(o) { devOffset = o; localStorage.setItem(DEV_KEY, String(o)); }, tick, save,
    };
  }
})();
