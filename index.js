/**
 * 快速回复 · 咕咕宇宙 / 斗罗宇宙 独立版拓展
 * 在输入框上方加一条可自定义的快捷回复栏：点一下填入/发送，长按编辑。
 * 数据存在 localStorage，可导出/导入 JSON。
 * 作者：lzlrt · https://github.com/lzlrt/gugu-quick-reply
 */
(function () {
  'use strict';
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var KEY = 'dl_quick_reply_ext_v1';
  var VERSION = '2.4.0';

  function uid(p) { return (p || 'i') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var DEFAULT_THEME = { accent: '#e8c25a', text: '#e6e2d8', bg: '#1a1d26', panel: '#1b1f2a' };
  var THEME_PRESETS = [
    { name: '暗金', theme: { accent: '#e8c25a', text: '#e6e2d8', bg: '#1a1d26', panel: '#1b1f2a' } },
    { name: '暗紫', theme: { accent: '#b78cff', text: '#e6dcff', bg: '#191423', panel: '#1e1830' } },
    { name: '墨绿', theme: { accent: '#6fd6a3', text: '#d6ecdf', bg: '#101a16', panel: '#152019' } },
    { name: '冷蓝', theme: { accent: '#6cb6ff', text: '#d9e7ff', bg: '#101824', panel: '#16202e' } },
    { name: '象牙', theme: { accent: '#a8732a', text: '#2a2620', bg: '#f3ecdd', panel: '#fffaf0' } }
  ];

  function isHex(v) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')); }

  function hexRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [232, 194, 90];
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixHex(a, b, t) {
    var A = hexRgb(a), B = hexRgb(b);
    function c(i) { return Math.round(A[i] * (1 - t) + B[i] * t); }
    return '#' + [c(0), c(1), c(2)].map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  function applyTheme() {
    var t = (state && state.theme) ? state.theme : DEFAULT_THEME;
    var accent = isHex(t.accent) ? t.accent : DEFAULT_THEME.accent;
    var text = isHex(t.text) ? t.text : DEFAULT_THEME.text;
    var bg = isHex(t.bg) ? t.bg : DEFAULT_THEME.bg;
    var panel = isHex(t.panel) ? t.panel : DEFAULT_THEME.panel;
    var d = document.documentElement;
    d.style.setProperty('--qr-accent', accent);
    d.style.setProperty('--qr-accent-rgb', hexRgb(accent).join(','));
    d.style.setProperty('--qr-text', text);
    d.style.setProperty('--qr-text-rgb', hexRgb(text).join(','));
    d.style.setProperty('--qr-bg', bg);
    d.style.setProperty('--qr-panel', panel);
    d.style.setProperty('--qr-field', mixHex(panel, text, 0.10));
    d.style.setProperty('--qr-chip', 'rgba(' + hexRgb(accent).join(',') + ',0.10)');
  }

  function defaultState() {
    return {
      v: 1,
      active: 'default',
      collapsed: false,
      theme: clone(DEFAULT_THEME),
      sets: [
        {
          id: 'default', name: '常用', group: '常用', root: true, items: [
            { id: uid(), label: '继续', content: '继续', action: 'send' },
            { id: uid(), label: '展开描写', content: '（把这一段展开写细一些，放慢节奏）', action: 'insert' },
            { id: uid(), label: '换角度', content: '（换一个角度推进，别重复上一段）', action: 'insert' },
            { id: uid(), label: '看面板', content: '查看我的面板和属性', action: 'insert' }
          ]
        },
        {
          id: uid('s'), name: '斗罗', group: '斗罗', root: true, items: [
            { id: uid(), label: '修炼一周', content: '（我在学院修炼一周，期间……）', action: 'insert' },
            { id: uid(), label: '猎杀魂兽', content: '（我去猎杀魂兽，目标是……）', action: 'insert' },
            { id: uid(), label: '吸收魂环', content: '（我吸收这枚魂环）', action: 'insert' },
            { id: uid(), label: '回学院', content: '（我回到学院）', action: 'insert' }
          ]
        }
      ]
    };
  }

  /* ---------- 酒馆 QR 套装（[QR...].json）导入 ---------- */

  function stParseButtons(msg) {
    var m = String(msg).match(/\/buttons\s+labels\s*=\s*(\[[\s\S]*?\])/);
    if (!m) return null;
    try {
      var arr = JSON.parse(m[1]);
      return Array.isArray(arr) ? arr.map(function (x) { return String(x); }) : null;
    } catch (e) { return null; }
  }

  function stParseBranches(msg) {
    var out = [], re = /\/if\s+left=[^\s]+\s+rule=(\w+)\s+right="([^"]*)"\s*\{:([\s\S]*?):\}/g, m;
    while ((m = re.exec(String(msg)))) out.push({ rule: m[1], right: m[2], body: m[3] });
    return out;
  }

  function stSliceIfBlocks(msg) {
    var s = String(msg), blocks = [], i = 0;
    while (i < s.length) {
      var at = s.indexOf('/if', i);
      if (at < 0) break;
      var hm = s.slice(at).match(/^\/if\s+left=(\S+)\s+rule=(\w+)\s+right="([^"]*)"\s*\{:/);
      if (!hm) { i = at + 3; continue; }
      var bodyStart = at + hm[0].length;
      var depth = 1, j = bodyStart;
      while (j < s.length && depth > 0) {
        var open = s.indexOf('{:', j), close = s.indexOf(':}', j);
        if (close < 0) break;
        if (open >= 0 && open < close) { depth++; j = open + 2; }
        else { depth--; j = close + 2; }
      }
      blocks.push({ start: at, end: j, left: hm[1], rule: hm[2], right: hm[3], body: s.slice(bodyStart, j - 2) });
      i = j;
    }
    return blocks;
  }

  function stSplitCmds(text) {
    var out = [];
    String(text || '').split(/\s*\|\|\s*/).forEach(function (c) {
      c.split(/\s+\|(?=\s*\/)|\n(?=\s*\/)/).forEach(function (one) {
        if (/\S/.test(one)) out.push(one);
      });
    });
    return out;
  }

  function stProgram(msg) {
    var s = String(msg), blocks = stSliceIfBlocks(s), out = [], pos = 0;
    blocks.forEach(function (b) {
      stSplitCmds(s.slice(pos, b.start)).forEach(function (c) { var st2 = stepFromCmd(c); if (st2) out.push(st2); });
      out.push({ t: 'if', left: b.left, rule: b.rule, right: b.right, body: stProgram(b.body) });
      pos = b.end;
    });
    stSplitCmds(s.slice(pos)).forEach(function (c) { var st2 = stepFromCmd(c); if (st2) out.push(st2); });
    return out;
  }

  function stTopText(msg) {
    var cleaned = String(msg).replace(/\/if\s+left=[^\s]+\s+rule=\w+\s+right="[^"]*"\s*\{:([\s\S]*?):\}/g, '');
    var parts = cleaned.split('|');
    for (var i = 0; i < parts.length; i++) {
      var c = parts[i].trim();
      if (/^\/setinput\s+/.test(c)) return { action: 'insert', text: c.replace(/^\/setinput\s+/, '') };
      if (/^\/send\s+/.test(c)) return { action: 'send', text: c.replace(/^\/send\s+/, '') };
    }
    return null;
  }

  function stSub(text, label) {
    return String(text)
      .replace(/\{\{\s*var::[^}]+\}\}/g, label)
      .replace(/\{\{\s*pipe\s*\}\}/g, label)
      .replace(/\{\{\s*getvar::[^}]+\}\}/g, label);
  }

  function stepFromCmd(c) {
    var t = c.trim();
    if (!t) return null;
    var m;
    if ((m = t.match(/^\/setinput\s*([\s\S]*)$/i))) return { t: 'input', v: m[1].trim() };
    if ((m = t.match(/^\/append\s*([\s\S]*)$/i))) return { t: 'append', v: m[1].trim() };
    if ((m = t.match(/^\/send\s*([\s\S]*)$/i))) return { t: 'send', v: m[1].trim() };
    if ((m = t.match(/^\/run\s+([\s\S]+)$/i))) return { t: 'run', v: m[1].trim() };
    if (/^\/abort\b/i.test(t)) return { t: 'abort' };
    if (/^\/buttons\b/i.test(t)) return null;
    if ((m = t.match(/^\/input\b\s*([\s\S]*)$/i))) return { t: 'input', v: m[1].trim() };
    if (/^\/trigger\b/i.test(t)) return { t: 'trigger' };
    if (/^\/inject\b/i.test(t)) return { t: 'inject', v: t.replace(/^\/inject\b/i, '').trim() };
    if ((m = t.match(/^\/setvar\s+key=([\w-]+)\s*([\s\S]*)$/i))) return { t: 'setvar', k: m[1], v: m[2].trim() };
    if (/^\/setvar\b/i.test(t)) return null;
    if ((m = t.match(/^\/flushvar\b\s*([\s\S]*)$/i))) return { t: 'flushvar', k: m[1].trim() };
    if ((m = t.match(/^\/echo\b([\s\S]*)$/i))) {
      var txt = m[1].replace(/\w+=\S+\s*/g, '').replace(/^\s+/, '').trim();
      return { t: 'toast', v: txt || '已执行' };
    }
    if (/^\//.test(t)) return { t: 'unsupported', v: t.split(/\s+/)[0] };
    return { t: 'input', v: t };
  }

  function parseSteps(body) {
    var out = [];
    String(body || '').split(/\s*\|\|\s*/).forEach(function (c) {
      c.split(/\s+\|(?=\s*\/)/).forEach(function (one) {
        if (!/\S/.test(one)) return;
        var st = stepFromCmd(one);
        if (st) out.push(st);
      });
    });
    var abortAt = out.findIndex(function (x) { return x.t === 'abort'; });
    if (abortAt >= 0) out = out.slice(0, abortAt + 1);
    return out;
  }

  function stepsToText(steps) {
    return (steps || []).map(function (st) {
      if (st.t === 'input') return '/setinput ' + (st.v || '');
      if (st.t === 'append') return '/append ' + (st.v || '');
      if (st.t === 'send') return '/send ' + (st.v || '');
      if (st.t === 'run') return '/run ' + (st.v || '');
      if (st.t === 'trigger') return '/trigger';
      if (st.t === 'abort') return '/abort';
      if (st.t === 'toast') return '/echo ' + (st.v || '');
      if (st.t === 'inject') return '/inject' + (st.v ? ' ' + st.v : '');
      if (st.t === 'setvar') return '/setvar key=' + (st.k || '') + (st.v ? ' ' + st.v : '');
      if (st.t === 'flushvar') return '/flushvar';
      return String(st.v || '');
    }).join('\n');
  }

  function textToSteps(text) {
    var out = [], buf = null;
    String(text || '').split(/\n/).forEach(function (line) {
      if (!buf || /^\s*\//.test(line)) {
        if (buf) { var a = stepFromCmd(buf); if (a) out.push(a); }
        buf = line;
      } else {
        buf += '\n' + line;
      }
    });
    if (buf) { var b = stepFromCmd(buf); if (b) out.push(b); }
    return out;
  }

  function actionOfSteps(steps) {
    if (!steps || !steps.length) return 'insert';
    if (steps.length === 1) {
      var t = steps[0].t;
      if (t === 'run') return 'run';
      if (t === 'send') return 'send';
      if (t === 'input' || t === 'append') return 'insert';
      if (t === 'unsupported' || t === 'inject') return 'cmd';
    }
    return 'steps';
  }

  function stSetToSets(obj) {
    var qrs = Array.isArray(obj.qrList) ? obj.qrList : [];
    var sets = [];
    qrs.forEach(function (qr) {
      var label = String(qr.label == null ? '' : qr.label).trim() || ('QR' + (qr.id == null ? '' : qr.id));
      var msg = String(qr.message == null ? '' : qr.message);
      var btns = stParseButtons(msg);
      var branches = stParseBranches(msg);
      var top = stTopText(msg);
      var items = [];
      if (btns && btns.length) {
        btns.forEach(function (lb) {
          if (/^[-—–\s]{3,}$/.test(lb)) return;
          var br = null;
          for (var i = 0; i < branches.length; i++) {
            if (branches[i].right === lb) { br = branches[i]; break; }
          }
          var steps = br ? parseSteps(br.body) : (top ? [{ t: top.action === 'send' ? 'send' : 'input', v: top.text }] : []);
          var firstText = '';
          steps.forEach(function (st) {
            if (!firstText && (st.t === 'input' || st.t === 'append' || st.t === 'send')) firstText = st.v || '';
          });
          steps.forEach(function (st) { if (st.t === 'input' || st.t === 'append' || st.t === 'send' || (st.t === 'toast' && st.v)) st.v = stSub(st.v || '', lb); });
          items.push({ id: uid(), label: lb.slice(0, 24), content: firstText, action: actionOfSteps(steps), steps: steps.length ? steps : null, dyn: true, raw: msg });
        });
      } else if (msg.trim()) {
        var isScript = /(^|[\s|])\/(run|setvar|setinput|send|abort|input|inject|flushvar|trigger)\b/i.test(msg);
        items.push({ id: uid(), label: label.slice(0, 24), content: msg, action: isScript ? 'steps' : 'insert', dyn: isScript, raw: isScript ? msg : null });
      }
      var setName = (qrs.length === 1 && !btns && obj && obj.name) ? String(obj.name) : label;
      var gName = String((obj && obj.name) || '').trim().slice(0, 20) || setName.slice(0, 20);
      if (items.length) sets.push({ id: uid('s'), name: setName.slice(0, 20) || label.slice(0, 20), group: gName, root: false, items: items });
    });
    if (sets.length) {
      var wanted = String((obj && obj.name) || '').trim().slice(0, 20);
      var root = null;
      for (var ri = 0; ri < sets.length; ri++) if (sets[ri].name === wanted) { root = sets[ri]; break; }
      var rt = root || sets[0];
      rt.root = true;
      if (wanted) rt.name = wanted;
    }
    return sets;
  }

  function stToState(sets) {
    var out = defaultState();
    if (sets && sets.length) {
      out.sets = sets;
      out.active = sets[0].id;
    }
    return out;
  }

  function switchSet(name) {
    var target = null;
    for (var i = 0; i < state.sets.length; i++) {
      if (state.sets[i].name === name) { target = state.sets[i]; break; }
    }
    if (!target) { toast('找不到套：' + name); return; }
    var wasOpen = !!(panel && panel.classList.contains('qr-ext-open'));
    var from = panelPath.length ? panelPath[panelPath.length - 1] : state.active;
    if (from !== target.id) target.__parent = from;
    state.active = target.id;
    showGroups = false;
    save();
    if (wasOpen) {
      if (!panelPath.length) panelPath = [target.id];
      else if (panelPath[panelPath.length - 1] !== target.id) panelPath.push(target.id);
      renderPanel();
    } else {
      panelPath = [target.id];
      toast('→ ' + target.name);
    }
  }

  function normalize(d) {
    var out = defaultState();
    if (!d || typeof d !== 'object') return out;
    if (Array.isArray(d) && d.length && d[0] && Array.isArray(d[0].qrList)) {
      var conv = [];
      d.forEach(function (x) { conv = conv.concat(stSetToSets(x)); });
      return stToState(conv);
    }
    if (!Array.isArray(d) && Array.isArray(d.qrList)) return stToState(stSetToSets(d));
    if (typeof d.active === 'string') out.active = d.active;
    out.collapsed = !!d.collapsed;
    if (d.theme && typeof d.theme === 'object') {
      ['accent', 'text', 'bg', 'panel'].forEach(function (k) {
        if (isHex(d.theme[k])) out.theme[k] = d.theme[k];
      });
    }
    if (Array.isArray(d.sets)) {
      var sets = d.sets.filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
        return {
          id: String(s.id || uid('s')),
          name: (String(s.name == null ? '' : s.name).slice(0, 20) || '未命名'),
          group: String(s.group == null ? '' : s.group).trim().slice(0, 20) || null,
          root: !!s.root,
          items: Array.isArray(s.items) ? s.items.filter(function (i) { return i && typeof i === 'object'; }).map(function (i) {
            var stps = Array.isArray(i.steps) ? i.steps.filter(function (x) {
              return x && ['input', 'append', 'send', 'run', 'trigger', 'abort', 'toast', 'inject', 'unsupported', 'setvar', 'flushvar'].indexOf(x.t) >= 0;
            }).map(function (x) { var o = { t: x.t, v: String(x.v == null ? '' : x.v) }; if (x.k != null) o.k = String(x.k); return o; }) : null;
            return {
              id: String(i.id || uid()),
              label: String(i.label == null ? '' : i.label).slice(0, 24),
              content: String(i.content == null ? '' : i.content),
              action: ['insert', 'append', 'send', 'cmd', 'run', 'steps'].indexOf(i.action) >= 0 ? i.action : 'insert',
              steps: stps && stps.length ? stps : null
            };
          }) : []
        };
      });
      if (sets.length) out.sets = sets;
      var seenG = {};
      out.sets.forEach(function (s) {
        if (!s.group) s.group = s.name;
        if (!seenG[s.group]) { seenG[s.group] = true; s.root = true; }
        else s.root = false;
      });
    }
    if (!out.sets.some(function (s) { return s.id === out.active; })) out.active = out.sets[0].id;
    return out;
  }

  function stripItem(i) { return { label: i.label, content: i.content, action: i.action }; }

  function setSig(set) {
    return set.name + '|' + JSON.stringify((set.items || []).map(stripItem));
  }

  function uniqueName(name) {
    var exists = function (n) { return state.sets.some(function (s) { return s.name === n; }); };
    if (!exists(name)) return name;
    var i = 2;
    while (exists(name + ' (' + i + ')')) i++;
    var suffix = ' (' + i + ')';
    return name.slice(0, Math.max(1, 20 - suffix.length)) + suffix;
  }

  /* 追加导入：同一份内容跳过，同名不同内容自动加序号 */
  function mergeImport(data) {
    var incoming = normalize(data);
    var sigs = {};
    state.sets.forEach(function (s) { sigs[setSig(s)] = true; });
    var added = 0, adds = [];
    incoming.sets.forEach(function (set) {
      var sig = setSig(set);
      if (sigs[sig]) return;
      set.id = uid('s');
      var g0 = set.group || set.name;
      var renamed = null;
      for (var gi = 0; gi < adds.length; gi++) if (adds[gi].from === g0) { renamed = adds[gi].to; break; }
      if (!renamed) {
        var target = g0;
        if (groupExists(target)) target = uniqueGroup(target);
        renamed = target;
        adds.push({ from: g0, to: renamed });
      }
      set.group = renamed;
      if (set.root) set.name = renamed;
      state.sets.push(set);
      sigs[setSig(set)] = true;
      added++;
    });
    if (added) {
      state.active = state.sets[state.sets.length - added].id;
      if (panel && panel.classList.contains('qr-ext-open')) panelPath = [state.active];
      save();
      refreshPanel();
    }
    return added;
  }

  function groupName(s) { return s.group || s.name; }

  function groupExists(n) {
    return state.sets.some(function (s) { return groupName(s) === n; });
  }

  function uniqueGroup(n) {
    if (!groupExists(n)) return n;
    var i = 2;
    while (groupExists(n + ' (' + i + ')')) i++;
    var suffix = ' (' + i + ')';
    return n.slice(0, Math.max(1, 20 - suffix.length)) + suffix;
  }

  function groups() {
    var out = [], map = {};
    state.sets.forEach(function (s) {
      var g = groupName(s);
      if (!map[g]) { map[g] = { name: g, sets: [] }; out.push(map[g]); }
      map[g].sets.push(s);
    });
    out.forEach(function (g) {
      var root = g.sets[0];
      for (var i = 0; i < g.sets.length; i++) if (g.sets[i].root) { root = g.sets[i]; break; }
      g.root = root;
      g.sets.forEach(function (s) { s.root = (s === root); });
    });
    return out;
  }

  function currentGroup() {
    var gs = groups(), cur = activeSet();
    for (var i = 0; i < gs.length; i++) if (gs[i].sets.indexOf(cur) >= 0) return gs[i];
    return gs[0];
  }

  function isQRFile(d) {
    if (Array.isArray(d)) return !!(d.length && d[0] && Array.isArray(d[0].qrList));
    return !!(d && Array.isArray(d.qrList));
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      return normalize(JSON.parse(raw));
    } catch (e) {
      return defaultState();
    }
  }

  var state = load();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 存储满/隐私模式 */ }
    applyTheme();
  }

  function activeSet() {
    for (var i = 0; i < state.sets.length; i++) if (state.sets[i].id === state.active) return state.sets[i];
    state.active = state.sets[0].id;
    return state.sets[0];
  }

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ---------- 输入框 ---------- */

  function getTA() { return document.getElementById('send_textarea'); }

  function notifyInput(ta) {
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* 忽略 */ }
  }

  function resizeTA(ta) {
    try {
      ta.style.height = 'auto';
      ta.style.height = Math.min(140, Math.max(34, ta.scrollHeight)) + 'px';
    } catch (e) { /* 忽略 */ }
  }

  function insertText(text) {
    var ta = getTA();
    if (!ta) return toast('找不到输入框');
    var s = ta.selectionStart, e = ta.selectionEnd;
    if (s == null) { s = e = ta.value.length; }
    ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
    var pos = s + text.length;
    try { ta.setSelectionRange(pos, pos); } catch (err) { /* 忽略 */ }
    notifyInput(ta);
    try { ta.focus(); } catch (err) { /* 忽略 */ }
    resizeTA(ta);
  }

  function appendText(text) {
    var ta = getTA();
    if (!ta) return toast('找不到输入框');
    var sep = !ta.value ? '' : (/\s$/.test(ta.value) ? '' : '\n');
    ta.value = ta.value + sep + text;
    notifyInput(ta);
    try { ta.focus(); } catch (err) { /* 忽略 */ }
    resizeTA(ta);
  }

  function sendText(text) {
    var ta = getTA();
    if (!ta) return toast('找不到输入框');
    ta.value = text;
    notifyInput(ta);
    resizeTA(ta);
    setTimeout(clickSend, 40);
  }

  function clickSend() {
    var btn = document.getElementById('send_but');
    if (btn && !btn.disabled) { btn.click(); return; }
    var form = document.getElementById('send_form');
    if (form) {
      try {
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      } catch (e) { /* 忽略 */ }
    }
  }

  function setInput(text) {
    var ta = getTA();
    if (!ta) return;
    ta.value = String(text == null ? '' : text);
    notifyInput(ta);
    resizeTA(ta);
  }

  var runVars = {};

  function expandTpl(v) {
    var ta = getTA();
    var cur = ta ? ta.value : '';
    return String(v == null ? '' : v)
      .replace(/\{\{\s*input\s*\}\}/gi, cur)
      .replace(/\{\{\s*(?:var|getvar)::([^}]*)\}\}/gi, function (_, k) {
        var key = String(k).trim();
        return runVars[key] == null ? '' : runVars[key];
      })
      .replace(/\{\{\s*pipe\s*\}\}/gi, '');
  }

  function doInject(raw) {
    raw = String(raw || '');
    var mText = raw.match(/<([\s\S]*)>\s*$/);
    var text = mText ? mText[1] : raw.replace(/\w+=\S+/g, '').trim();
    var pick = function (k, dft) { var m = raw.match(new RegExp(k + '=\\s*("([^"]*)"|(\\S+))')); return m ? (m[2] != null ? m[2] : m[3]) : dft; };
    var pos = pick('position', 'before');
    var depth = parseInt(pick('depth', '4'), 10);
    var role = pick('role', 'system');
    var id = pick('id', '') || ('dlqr_' + Date.now().toString(36));
    var POS = { before: 2, in_prompt: 0, inprompt: 0, in_chat: 1, chat: 1, at_depth: 1, none: -1 };
    var ROLE = { system: 0, user: 1, assistant: 2 };
    var ctx = (window.SillyTavern && window.SillyTavern.getContext) ? window.SillyTavern.getContext() : null;
    var fn = window.setExtensionPrompt || (ctx && ctx.setExtensionPrompt);
    if (typeof fn !== 'function') { toast('这个 App 没提供注入接口，注入失败'); return; }
    try {
      if (ctx && typeof ctx.setExtensionPrompt === 'function') ctx.setExtensionPrompt(id, text, POS[pos] == null ? 2 : POS[pos], isNaN(depth) ? 4 : depth, false, ROLE[role] == null ? 0 : ROLE[role]);
      else fn(id, text, POS[pos] == null ? 2 : POS[pos], isNaN(depth) ? 4 : depth, false, ROLE[role] == null ? 0 : ROLE[role]);
      toast(text ? ('已注入：' + text.replace(/\s+/g, ' ').slice(0, 18) + '…') : '已注入');
    } catch (e) { toast('注入失败：' + e); }
  }

  function runSteps(item) {
    execSteps(item.steps || [], function (nav) { if (!nav) closePanel(); });
  }

  var pipeVar = null;

  function evalCond(st) {
    var left = runVars[st.left];
    left = (left == null ? '' : String(left)).trim();
    var right = String(expandTpl(st.right == null ? '' : st.right));
    var r = st.rule || 'eq';
    if (r === 'eq') return left === right;
    if (r === 'neq' || r === 'not') return left !== right;
    if (r === 'includes') return left.indexOf(right) >= 0;
    if (r === 'notincludes') return left.indexOf(right) < 0;
    if (r === 'null') return left === '';
    if (r === 'notnull') return left !== '';
    if (r === 'gt' || r === 'gte' || r === 'lt' || r === 'lte') {
      var a = parseFloat(left), b = parseFloat(right);
      if (isNaN(a) || isNaN(b)) return false;
      if (r === 'gt') return a > b;
      if (r === 'gte') return a >= b;
      if (r === 'lt') return a < b;
      return a <= b;
    }
    return false;
  }

  function execSteps(steps, done) {
    var i = 0, navigated = false, ended = false;
    function next() {
      if (ended) return;
      if (i >= steps.length) { ended = true; return done(navigated); }
      var st = steps[i++];
      if (st.t === 'if') {
        if (evalCond(st)) {
          execSteps(st.body, function (nav) {
            if (nav) { if (!ended) { ended = true; done(true); } }
            else next();
          });
        } else next();
        return;
      }
      if (st.t === 'input') { var a = expandTpl(st.v); if (a) setInput(a); next(); }
      else if (st.t === 'append') { appendText(expandTpl(st.v)); next(); }
      else if (st.t === 'send') { var b2 = expandTpl(st.v); if (b2) sendText(b2); else clickSend(); next(); }
      else if (st.t === 'run') { ended = true; switchSet(st.v); done(true); }
      else if (st.t === 'trigger') { next(); }
      else if (st.t === 'toast') { toast(st.v || '已执行'); next(); }
      else if (st.t === 'abort') { closePanel(); ended = true; done(true); }
      else if (st.t === 'inject') { doInject(st.v); next(); }
      else if (st.t === 'setvar') {
        if (st.v) runVars[st.k] = expandTpl(st.v);
        else if (pipeVar != null) runVars[st.k] = pipeVar;
        else delete runVars[st.k];
        next();
      }
      else if (st.t === 'flushvar') { if (st.k) delete runVars[st.k]; else runVars = {}; next(); }
      else { next(); }
    }
    next();
  }

  function runCommand(cmd) {
    var ctx = (window.SillyTavern && window.SillyTavern.getContext) ? window.SillyTavern.getContext() : null;
    var fn = (ctx && (ctx.executeSlashCommandsWithOptions || ctx.executeSlashCommands)) ||
      window.executeSlashCommandsWithOptions || window.executeSlashCommands;
    if (typeof fn === 'function') {
      try {
        var r = fn(cmd);
        if (r && typeof r.catch === 'function') r.catch(function (e) { toast('命令失败：' + e); });
        return;
      } catch (e) { toast('命令失败：' + e); return; }
    }
    toast('当前版本不支持斜杠命令，已填入输入框');
    insertText(cmd);
  }

  function fire(item) {
    if (!item) return;
    if (item.dyn && item.raw != null) { pipeVar = item.label; return execSteps(stProgram(item.raw), function (nav) { if (!nav) closePanel(); }); }
    if (item.steps && item.steps.length) return runSteps(item);
    var act = item.action || 'insert';
    if (act === 'run') return switchSet(item.content);
    if (panel && panel.classList.contains('qr-ext-open')) closePanel();
    if (act === 'cmd') return runCommand(item.content);
    if (act === 'send') return sendText(item.content);
    if (act === 'append') return appendText(item.content);
    return insertText(item.content);
  }

  function toast(msg) {
    var t = h('div', 'qr-ext-toast', msg);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('qr-ext-toast-out'); }, 1600);
    setTimeout(function () { t.remove(); }, 2100);
  }

  /* ---------- 发送键旁的按钮 + 弹出面板 ---------- */

  var fab = null, panel = null, backdrop = null, panelCols = null, panelTitle = null;
  var panelPath = [], fixedHost = null, showGroups = false;

  function hold(el, fn) {
    var tm = null, sx = 0, sy = 0, fired = false;
    el.addEventListener('pointerdown', function (e) {
      if (e.button && e.button !== 0) return;
      fired = false; sx = e.clientX; sy = e.clientY;
      if (tm) clearTimeout(tm);
      tm = setTimeout(function () { tm = null; fired = true; fn(e); }, 550);
    });
    el.addEventListener('pointerup', function (e) {
      if (tm) { clearTimeout(tm); tm = null; }
      if (fired) {
        fired = false;
        el.__holdAt = Date.now();
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      }
    });
    el.addEventListener('pointermove', function (e) {
      if (!tm) return;
      if (Math.abs(e.clientX - sx) > 12 || Math.abs(e.clientY - sy) > 12) { clearTimeout(tm); tm = null; }
    });
  }

  function holdBlocked(el) {
    return !!(el && el.__holdAt && Date.now() - el.__holdAt < 700);
  }

  function ensureFab() {
    if (!fab) {
      fab = h('button', 'qr-ext-fab', '⚡');
      fab.type = 'button';
      fab.id = 'qr-ext-fab';
      fab.title = '快速回复';
      fab.addEventListener('click', function (e) {
        e.preventDefault();
        if (holdBlocked(fab)) return;
        togglePanel();
      });
      hold(fab, function () { openManager(); });
    }
    var form = document.getElementById('send_form');
    var sendBtn = document.getElementById('send_but');
    var box = sendBtn && form && form.contains(sendBtn) ? (sendBtn.parentElement === form ? sendBtn : sendBtn.parentElement) : null;
    if (form && box && form.contains(box)) {
      if (fab.parentNode !== form) form.insertBefore(fab, box);
      return fab;
    }
    if (!fixedHost || !fixedHost.isConnected) {
      fixedHost = h('div', 'qr-ext-fixed');
      fixedHost.id = 'qr-ext-fixed';
      document.body.appendChild(fixedHost);
    }
    if (fab.parentNode !== fixedHost) fixedHost.appendChild(fab);
    return fab;
  }

  function ensureBar() { return ensureFab(); }

  function currentSet() {
    var id = panelPath.length ? panelPath[panelPath.length - 1] : state.active;
    for (var i = 0; i < state.sets.length; i++) if (state.sets[i].id === id) return state.sets[i];
    return activeSet();
  }

  function togglePanel() {
    if (panel && panel.classList.contains('qr-ext-open')) closePanel();
    else openPanel();
  }

  function buildPath(id) {
    var map = {}, i, path = [], cur = id, guard = 0;
    for (i = 0; i < state.sets.length; i++) map[state.sets[i].id] = state.sets[i];
    while (cur && map[cur] && guard++ < 12) {
      path.unshift(cur);
      cur = map[cur].__parent || null;
    }
    return path.length ? path : [id];
  }

  function openPanel() {
    buildPanel();
    showGroups = true;
    panelPath = [];
    renderPanel();
    panel.classList.add('qr-ext-open');
    backdrop.classList.add('qr-ext-open');
  }

  function closePanel() {
    if (!panel) return;
    panel.classList.remove('qr-ext-open');
    backdrop.classList.remove('qr-ext-open');
    panelPath = [];
    showGroups = false;
  }

  function buildPanel() {
    if (panel) return;
    backdrop = h('div', 'qr-ext-backdrop');
    backdrop.id = 'qr-ext-backdrop';
    backdrop.addEventListener('click', closePanel);
    document.body.appendChild(backdrop);

    panel = h('div', 'qr-ext-panel');
    panel.id = 'qr-ext-panel';
    var head = h('div', 'qr-ext-panel-head');

    var back = h('button', 'qr-ext-panel-ico qr-ext-panel-back', '‹');
    back.type = 'button';
    back.title = '返回';
    back.addEventListener('click', function () {
      if (showGroups) { closePanel(); return; }
      if (panelPath.length > 1) { panelPath.pop(); renderPanel(); }
      else { showGroups = true; panelPath = []; renderPanel(); }
    });
    head.appendChild(back);

    panelTitle = h('button', 'qr-ext-panel-title', '');
    panelTitle.type = 'button';
    panelTitle.title = '点按管理快速回复';
    panelTitle.addEventListener('click', function () { openManager(); });
    head.appendChild(panelTitle);

    var tools = h('div', 'qr-ext-panel-tools');
    var swap = h('button', 'qr-ext-panel-ico qr-ext-panel-swap', '⇄');
    swap.type = 'button';
    swap.title = '切换回复套';
    swap.addEventListener('click', function () { cycleSet(1); });
    tools.appendChild(swap);

    var gear = h('button', 'qr-ext-panel-ico', '⚙');
    gear.type = 'button';
    gear.title = '管理快速回复';
    gear.addEventListener('click', function () { openManager(); });
    tools.appendChild(gear);

    var x = h('button', 'qr-ext-panel-ico', '✕');
    x.type = 'button';
    x.title = '关闭';
    x.addEventListener('click', closePanel);
    tools.appendChild(x);
    head.appendChild(tools);

    panelCols = h('div', 'qr-ext-cols');
    panel.appendChild(head);
    panel.appendChild(panelCols);
    document.body.appendChild(panel);
  }

  function stepHas(item, k) {
    for (var i = 0; i < (item.steps || []).length; i++) if (item.steps[i].t === k) return true;
    return false;
  }

  function renderGroupList() {
    panelTitle.textContent = '全部套 · ' + groups().length;
    panelCols.innerHTML = '';
    var gl = h('div', 'qr-ext-col'), gr = h('div', 'qr-ext-col');
    panelCols.appendChild(gl); panelCols.appendChild(gr);
    var gs = groups(), gmid = Math.ceil(gs.length / 2);
    gs.forEach(function (g, idx) {
      var cnt = g.sets.length;
      var b = h('button', 'qr-ext-cell qr-ext-cell-group', (g.name || '未命名') + (cnt > 1 ? ' · ' + cnt + '套' : ''));
      b.type = 'button';
      b.addEventListener('click', function () {
        showGroups = false;
        panelPath = [g.root.id];
        state.active = g.root.id;
        save();
        renderPanel();
      });
      (idx < gmid ? gl : gr).appendChild(b);
    });
  }

  function renderPanel() {
    if (!panel || !panelCols) return;
    if (showGroups) { renderGroupList(); return; }
    var set = currentSet();
    panelTitle.textContent = set.name;
    panelCols.innerHTML = '';
    var left = h('div', 'qr-ext-col'), right = h('div', 'qr-ext-col');
    panelCols.appendChild(left);
    panelCols.appendChild(right);
    var items = set.items || [];
    if (!items.length) {
      left.appendChild(h('div', 'qr-ext-empty', '这还是个空套'));
      return;
    }
    var mid = Math.ceil(items.length / 2);
    items.forEach(function (item, idx) {
      var runLike = item.action === 'run' || (item.steps && item.steps.length === 1 && item.steps[0].t === 'run');
      var b = h('button', 'qr-ext-cell' + (runLike ? ' qr-ext-cell-run' : '') + (item.steps && stepHas(item, 'inject') ? ' qr-ext-cell-warn' : ''), item.label || '未命名');
      b.type = 'button';
      b.dataset.id = item.id;
      b.addEventListener('click', function () {
        if (holdBlocked(b)) return;
        fire(item);
      });
      hold(b, function () { openManager(item.id); });
      (idx < mid ? left : right).appendChild(b);
    });
  }

  function refreshPanel() {
    if (panel && panel.classList.contains('qr-ext-open')) renderPanel();
  }

  /* 旧名字保留：管理器等旧代码仍在调用 */
  function renderBar() { refreshPanel(); }

  function cycleSet(dir) {
    var gs = groups(), cur = currentGroup();
    var list, idx;
    if (gs.length > 1) {
      list = gs.map(function (g) { return g.root; });
      idx = gs.indexOf(cur);
    } else {
      list = cur ? cur.sets : [];
      idx = list.indexOf(activeSet());
    }
    if (list.length < 2) { openManager(); return; }
    if (idx < 0) idx = 0;
    var n = (idx + dir + list.length) % list.length;
    state.active = list[n].id;
    list[n].__parent = null;
    showGroups = false;
    panelPath = [state.active];
    save();
    refreshPanel();
  }

  /* ---------- 管理面板 ---------- */

  var modal = null, sheet = null, selEl = null, subEl = null, editorEl = null, fileEl = null, themeEl = null;

  function buildModal() {
    modal = h('div', 'qr-ext-mask qr-ext-hidden');
    modal.id = 'qr-ext-mask';
    modal.style.position = 'fixed'; modal.style.inset = '0'; modal.style.zIndex = '2147482610';
    sheet = h('div', 'qr-ext-sheet');
    sheet.style.position = 'relative'; sheet.style.zIndex = '2147482611';

    var head = h('div', 'qr-ext-head');
    head.appendChild(h('b', null, '快速回复'));
    head.appendChild(h('span', 'qr-ext-sub', '点条目编辑 · 长按快捷键也能进来'));
    var x = h('button', 'qr-ext-x', '✕');
    x.type = 'button';
    x.setAttribute('data-a', 'close');
    head.appendChild(x);

    var tools = h('div', 'qr-ext-tools');
    selEl = h('select', 'qr-ext-sel');
    tools.appendChild(selEl);
    [['newset', '＋套'], ['rname', '改名'], ['delset', '删套']].forEach(function (p) {
      var b = h('button', 'qr-ext-mini', p[1]);
      b.type = 'button'; b.dataset.a = p[0];
      tools.appendChild(b);
    });

    themeEl = h('div', 'qr-ext-theme');
    var prow = h('div', 'qr-ext-theme-row');
    prow.appendChild(h('span', 'qr-ext-hex', '主题'));
    THEME_PRESETS.forEach(function (p) {
      var sw = h('button', 'qr-ext-sw');
      sw.type = 'button';
      sw.dataset.preset = p.name;
      sw.title = p.name;
      sw.style.background = 'linear-gradient(135deg,' + p.theme.accent + ' 50%,' + p.theme.bg + ' 50%)';
      prow.appendChild(sw);
    });
    themeEl.appendChild(prow);

    var crow = h('div', 'qr-ext-theme-row');
    [['accent', '强调'], ['text', '文字'], ['bg', '底板'], ['panel', '面板']].forEach(function (p) {
      var wrap = h('label', 'qr-ext-colorwrap');
      var inp = h('input', 'qr-ext-color');
      inp.type = 'color';
      inp.dataset.k = p[0];
      wrap.appendChild(inp);
      wrap.appendChild(document.createTextNode(p[1]));
      crow.appendChild(wrap);
    });
    var trBtn = h('button', 'qr-ext-mini', '恢复外观');
    trBtn.type = 'button';
    trBtn.dataset.a = 'theme-reset';
    crow.appendChild(trBtn);
    themeEl.appendChild(crow);

    themeEl.addEventListener('input', function (e) {
      if (!e.target.classList.contains('qr-ext-color')) return;
      var k = e.target.dataset.k;
      if (!isHex(e.target.value)) return;
      state.theme[k] = e.target.value;
      save();
      renderTheme();
    });
    themeEl.addEventListener('click', function (e) {
      var sw = e.target.closest('[data-preset]');
      if (!sw) return;
      var p = null;
      for (var i = 0; i < THEME_PRESETS.length; i++) if (THEME_PRESETS[i].name === sw.dataset.preset) { p = THEME_PRESETS[i]; break; }
      if (!p) return;
      state.theme = clone(p.theme);
      save();
      renderTheme();
      toast('主题：' + p.name);
    });

    editorEl = h('div', 'qr-ext-editor');
    editorEl.id = 'qr-ext-editor';

    var foot = h('div', 'qr-ext-foot');
    [['add', '＋ 条目'], ['import', '导入'], ['export', '导出'], ['reset', '恢复默认']].forEach(function (p) {
      var b = h('button', 'qr-ext-mini', p[1]);
      b.type = 'button'; b.dataset.a = p[0];
      foot.appendChild(b);
    });

    fileEl = h('input', 'qr-ext-file');
    fileEl.type = 'file';
    fileEl.accept = 'application/json,.json';
    fileEl.hidden = true;

    sheet.appendChild(head);
    sheet.appendChild(tools);
    subEl = h('div', 'qr-ext-subs');
    sheet.appendChild(subEl);
    sheet.appendChild(themeEl);
    sheet.appendChild(editorEl);
    sheet.appendChild(foot);
    sheet.appendChild(fileEl);
    modal.appendChild(sheet);
    document.body.appendChild(modal);

    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeManager();
      var t = e.target.closest('[data-a]');
      if (!t) return;
      var a = t.dataset.a;
      if (a === 'close') closeManager();
      else if (a === 'add') addItem();
      else if (a === 'newset') newSet();
      else if (a === 'rname') renameSet();
      else if (a === 'delset') delSet();
      else if (a === 'export') exportJSON();
      else if (a === 'import') fileEl.click();
      else if (a === 'reset') resetAll();
      else if (a === 'theme-reset') { state.theme = clone(DEFAULT_THEME); save(); renderTheme(); toast('已恢复默认外观'); }
      else if (a === 'up' || a === 'down') moveItem(t);
      else if (a === 'del') delItem(t);
    });

    editorEl.addEventListener('input', function (e) {
      var row = e.target.closest('.qr-ext-item');
      if (!row) return;
      var item = findItem(row.dataset.id);
      if (!item) return;
      if (e.target.classList.contains('qr-ext-label')) {
        item.label = e.target.value.slice(0, 24);
        var barBtn = bar && bar.querySelector('.qr-ext-btn[data-id="' + item.id + '"]');
        if (barBtn) barBtn.textContent = item.label || '未命名';
      } else if (e.target.classList.contains('qr-ext-content')) {
        item.content = e.target.value;
        if (item.steps) {
          item.steps = textToSteps(e.target.value);
          item.action = item.steps.length ? actionOfSteps(item.steps) : 'insert';
        }
      }
      save();
    });

    editorEl.addEventListener('change', function (e) {
      var row = e.target.closest('.qr-ext-item');
      if (!row) return;
      var item = findItem(row.dataset.id);
      if (!item) return;
      if (e.target.classList.contains('qr-ext-action')) {
        item.action = e.target.value;
        if (item.action === 'steps' && !item.steps) item.steps = textToSteps(item.content);
        if (item.action !== 'steps') item.steps = null;
        save(); renderBar(); renderList(item.id);
      }
      if (e.target.classList.contains('qr-ext-label')) renderBar();
    });

    selEl.addEventListener('change', function () {
      state.active = selEl.value;
      save();
      renderList();
      renderSubs();
      renderBar();
    });

    subEl.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-set]');
      if (!chip) return;
      state.active = chip.dataset.set;
      save();
      renderList();
      renderSubs();
      renderBar();
    });

    fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var raw = JSON.parse(String(reader.result));
          if (isQRFile(raw)) {
            var added = mergeImport(raw);
            openManager();
            var total = 0;
            state.sets.forEach(function (x) { total += x.items.length; });
            toast(added
              ? '已追加 ' + added + ' 套，共 ' + state.sets.length + ' 套 / ' + total + ' 键'
              : '这套已经导入过了');
            return;
          }
          if (!window.confirm('这是整套备份，导入会覆盖当前全部快捷套，继续？')) return;
          state = normalize(raw);
          save();
          renderBar();
          openManager();
          var n = 0;
          state.sets.forEach(function (x) { n += x.items.length; });
          toast('已还原 ' + state.sets.length + ' 套 / ' + n + ' 键');
        } catch (err) { toast('导入失败：文件不是有效 JSON'); }
      };
      reader.readAsText(f);
      fileEl.value = '';
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && !modal.classList.contains('qr-ext-hidden')) closeManager();
    });
  }

  function findItem(id) {
    var set = activeSet();
    for (var i = 0; i < set.items.length; i++) if (set.items[i].id === id) return set.items[i];
    return null;
  }

  function moveItem(btn) {
    var row = btn.closest('.qr-ext-item');
    var set = activeSet();
    var i = set.items.findIndex(function (x) { return x.id === row.dataset.id; });
    if (i < 0) return;
    var j = btn.dataset.a === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= set.items.length) return;
    var tmp = set.items[i]; set.items[i] = set.items[j]; set.items[j] = tmp;
    save();
    renderList(row.dataset.id);
    renderBar();
  }

  function delItem(btn) {
    var row = btn.closest('.qr-ext-item');
    var set = activeSet();
    set.items = set.items.filter(function (x) { return x.id !== row.dataset.id; });
    save();
    renderList();
    renderBar();
  }

  function addItem() {
    var set = activeSet();
    var item = { id: uid(), label: '新回复', content: '', action: 'insert' };
    set.items.push(item);
    save();
    renderList(item.id);
    renderBar();
  }

  function newSet() {
    var name = window.prompt('新回复套的名字（最多 20 字）', '新套');
    if (name == null) return;
    name = String(name).trim().slice(0, 20);
    if (!name) return;
    var s = { id: uid('s'), name: name, group: name, root: true, items: [] };
    state.sets.push(s);
    state.active = s.id;
    save();
    openManager();
    renderBar();
  }

  function renameSet() {
    var g = currentGroup();
    var old = g ? g.name : activeSet().name;
    var name = window.prompt('整套的名字（最多 20 字）', old);
    if (name == null) return;
    name = String(name).trim().slice(0, 20);
    if (!name) return;
    state.sets.forEach(function (s) {
      if (groupName(s) !== old) return;
      s.group = name;
      if (s.root || s.name === old) s.name = name;
    });
    save();
    openManager();
    renderBar();
  }

  function delSet() {
    var g = currentGroup();
    if (!g) return;
    if (groups().length < 2 && g.sets.length < 2) { toast('至少保留一个套'); return; }
    var what = g.sets.length > 1 ? '整个套「' + g.name + '」（含 ' + g.sets.length + ' 个菜单）' : '「' + g.name + '」';
    if (!window.confirm('删除' + what + '？里面的条目一起删掉。')) return;
    state.sets = state.sets.filter(function (s) { return groupName(s) !== g.name; });
    if (!state.sets.length) state.sets = defaultState().sets;
    state.active = groups()[0].root.id;
    save();
    openManager();
    renderBar();
  }

  function exportJSON() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '快速回复-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }

  function resetAll() {
    if (!window.confirm('恢复默认的两套快捷回复？当前编辑会丢失。')) return;
    state = defaultState();
    save();
    openManager();
    renderBar();
  }

  function renderTheme() {
    if (!themeEl) return;
    var t = state.theme || DEFAULT_THEME;
    themeEl.querySelectorAll('.qr-ext-color').forEach(function (inp) {
      if (isHex(t[inp.dataset.k])) inp.value = t[inp.dataset.k];
    });
    themeEl.querySelectorAll('[data-preset]').forEach(function (b) {
      var on = false;
      for (var i = 0; i < THEME_PRESETS.length; i++) {
        var p = THEME_PRESETS[i];
        if (p.name === b.dataset.preset) {
          on = p.theme.accent === t.accent && p.theme.text === t.text && p.theme.bg === t.bg && p.theme.panel === t.panel;
          break;
        }
      }
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderSubs() {
    if (!subEl) return;
    subEl.innerHTML = '';
    var g = currentGroup();
    if (!g || g.sets.length < 2) { subEl.classList.add('qr-ext-hidden'); return; }
    subEl.classList.remove('qr-ext-hidden');
    subEl.appendChild(h('span', 'qr-ext-subslabel', '菜单'));
    g.sets.forEach(function (s) {
      var b = h('button', 'qr-ext-subchip' + (s.id === state.active ? ' qr-ext-on' : '') + (s.root ? ' qr-ext-subroot' : ''), s.name);
      b.type = 'button';
      b.dataset.set = s.id;
      b.title = s.root ? '首菜单' : '子菜单';
      subEl.appendChild(b);
    });
  }

  function renderList(focusId) {
    editorEl.innerHTML = '';
    var set = activeSet();

    set.items.forEach(function (item) {
      var row = h('div', 'qr-ext-item');
      row.dataset.id = item.id;

      var top = h('div', 'qr-ext-row');
      var label = h('input', 'qr-ext-label');
      label.value = item.label;
      label.placeholder = '按钮文字';
      label.maxLength = 24;

      var act = h('select', 'qr-ext-action');
      [['insert', '填入'], ['append', '追加'], ['send', '发送'], ['cmd', '命令'], ['run', '切换到套'], ['steps', '多步']].forEach(function (p) {
        var o = h('option', null, p[1]);
        o.value = p[0];
        if (item.action === p[0]) o.selected = true;
        act.appendChild(o);
      });

      top.appendChild(label);
      top.appendChild(act);
      [['up', '↑'], ['down', '↓'], ['del', '✕']].forEach(function (p) {
        var b = h('button', 'qr-ext-mini qr-ext-icon', p[1]);
        b.type = 'button';
        b.dataset.a = p[0];
        top.appendChild(b);
      });

      var content = h('textarea', 'qr-ext-content');
      content.rows = item.steps ? 3 : 2;
      content.value = item.steps ? stepsToText(item.steps) : item.content;
      content.placeholder = item.steps ? '每行一步：/setinput 文字 / run 套名' : '内容（命令模式写 /命令）';

      row.appendChild(top);
      row.appendChild(content);
      editorEl.appendChild(row);
    });

    if (!set.items.length) editorEl.appendChild(h('div', 'qr-ext-empty', '这套还没有条目，点下面「＋ 条目」'));
  }

  function openManager(focusId) {
    if (panel && panel.classList.contains('qr-ext-open')) closePanel();
    if (panel) panel.style.display = 'none';
    if (backdrop) backdrop.style.display = 'none';
    if (!modal) buildModal();
    selEl.innerHTML = '';
    var gs = groups();
    gs.forEach(function (g) {
      var o = h('option', null, g.name + (g.sets.length > 1 ? ' · ' + g.sets.length : ''));
      o.value = g.root.id;
      selEl.appendChild(o);
    });
    var cg = currentGroup();
    selEl.value = cg ? cg.root.id : (state.sets[0] ? state.sets[0].id : '');
    renderTheme();
    renderList(focusId);
    renderSubs();
    modal.classList.remove('qr-ext-hidden');
    if (focusId) {
      var row = editorEl.querySelector('.qr-ext-item[data-id="' + focusId + '"]');
      if (row) {
        row.scrollIntoView({ block: 'center' });
        var inp = row.querySelector('.qr-ext-label');
        if (inp) setTimeout(function () { try { inp.focus(); } catch (e) { /* 忽略 */ } }, 50);
      }
    }
  }

  function closeManager() {
    if (!modal) return;
    modal.classList.add('qr-ext-hidden');
    if (panel) panel.style.display = '';
    if (backdrop) backdrop.style.display = '';
  }

  /* ---------- 启动 ---------- */

  function boot() {
    applyTheme();
    ensureFab();
    var tries = 0;
    var timer = setInterval(function () {
      ensureFab();
      var form = document.getElementById('send_form');
      if (form && fab && fab.parentNode === form) { clearInterval(timer); return; }
      if (++tries > 40) clearInterval(timer);
    }, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.DLQuickReply = {
    version: VERSION,
    getState: function () { return clone(state); },
    importData: function (data, opts) {
      var mode = (opts && opts.mode) || 'auto';
      if (mode === 'auto') mode = isQRFile(data) ? 'merge' : 'replace';
      var added = 0;
      if (mode === 'merge') added = mergeImport(data);
      else { state = normalize(data); save(); refreshPanel(); }
      return {
        sets: state.sets.length,
        items: state.sets.reduce(function (n, x) { return n + x.items.length; }, 0),
        added: added
      };
    },
    open: function () { openManager(); },
    toggle: function () { togglePanel(); },
    status: function () { return { panel: !!panel, open: !!(panel && panel.classList.contains('qr-ext-open')) }; },
    render: renderBar
  };
})();
