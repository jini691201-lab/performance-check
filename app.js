// 수행평가 체크 도우미. 자료는 이 화면의 메모리에만 있고, 「파일로 저장」으로만 밖에 나간다.
var FORMAT = '수행평가체크';
var VERSION = 1;
var MAX_STUDENTS = 50;
var MAX_TASKS = 10;
var MAX_NAME = 20;
var MAX_TITLE = 40;
var MAX_FILE_BYTES = 500 * 1024;
var MAX_CRITERIA = 6;
var MAX_CRIT_NAME = 20;
var MAX_CRIT_SCORE = 100;

// students: [{no, name}], tasks: [{id, title, due, criteria:[{id, name, max}]}]
// sub: { 과제id: { 번호: 'YYYY-MM-DD' } }, score: { 과제id: { 번호: { 기준id: 점수 } } }
var state = { className: '', students: [], tasks: [], sub: {}, score: {} };
var nextTaskNo = 1;
var nextCritNo = 1;
var dirty = false;

function el(tag, props, kids) {
  var n = document.createElement(tag);
  Object.keys(props || {}).forEach(function (k) {
    if (k === 'className') n.className = props[k];
    else if (k === 'text') n.textContent = props[k];
    else n.setAttribute(k, props[k]);
  });
  (kids || []).forEach(function (c) { n.appendChild(c); });
  return n;
}
function $(id) { return document.getElementById(id); }
function setMsg(id, text, bad) { var m = $(id); m.textContent = text; m.className = 'msg' + (bad ? ' over' : ''); }
function markDirty() { dirty = true; }

// ---- 날짜 ----
function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  // 시간대 영향을 받지 않게 UTC로 만들고 UTC로 되돌려 비교한다.
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function today() {
  var d = new Date();
  var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
  var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
  return d.getFullYear() + '-' + m + '-' + day;
}

// ---- 기한 ----
function dayDiff(from, to) {   // from에서 to까지 며칠 남았는지(지났으면 음수)
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}
function buildDeadlines() {
  var box = $('deadlines');
  box.textContent = '';
  var base = $('baseDate').value;
  if (!isDate(base)) { box.appendChild(el('p', { className: 'msg over', text: '기준 날짜를 골라 주세요.' })); return; }
  if (state.tasks.length === 0) { box.appendChild(el('p', { className: 'empty', text: '수행평가를 더하면 기한이 여기에 나와요.' })); return; }
  var list = state.tasks.map(function (t, i) { return { t: t, i: i }; });
  list.sort(function (a, b) {   // 기한이 빠른 순, 기한 없는 것은 맨 뒤
    if (!a.t.due && !b.t.due) return a.i - b.i;
    if (!a.t.due) return 1;
    if (!b.t.due) return -1;
    return a.t.due < b.t.due ? -1 : a.t.due > b.t.due ? 1 : a.i - b.i;
  });
  var ul = el('ul', { className: 'deadline-list' });
  list.forEach(function (x) {
    var t = x.t, c = countFor(t), when, cls = 'ok';
    if (!t.due) { when = '기한을 아직 안 넣었어요'; cls = 'late'; }
    else {
      var d = dayDiff(base, t.due);
      if (d > 0) when = t.due + '까지 ' + d + '일 남음';
      else if (d === 0) { when = t.due + ', 오늘까지예요'; cls = 'late'; }
      else { when = t.due + ', ' + (-d) + '일 지남'; cls = 'no'; }
    }
    var left = state.students.length === 0 ? '' : (c.no === 0 ? ' / 모두 제출' : ' / 미제출 ' + c.no + '명');
    ul.appendChild(el('li', {}, [el('strong', { text: taskTitle(t, x.i) }), el('span', { className: 'tag ' + cls, text: when }), el('span', { text: left })]));
  });
  box.appendChild(ul);
}

// ---- 제출 상태: 날짜가 없으면 미제출, 기한보다 늦으면 기한 지남 ----
function statusOf(task, date) {
  if (!date) return 'no';
  if (task.due && date > task.due) return 'late';
  return 'ok';
}
var STATUS_TEXT = { ok: '제출', late: '제출(기한 지남)', no: '미제출' };

// ---- 학생 입력 ----
function parseStudents(text) {
  var students = [], seen = {}, errors = [];
  text.split(/\r?\n/).forEach(function (line, i) {
    var t = line.trim();
    if (t === '') return;
    var m = /^(\d+)(?:\s+(.*))?$/.exec(t);
    if (!m) { errors.push((i + 1) + '번째 줄은 번호(숫자)로 시작해야 해요.'); return; }
    var no = Number(m[1]);
    if (no < 1 || no > 999) { errors.push((i + 1) + '번째 줄: 번호는 1에서 999까지예요.'); return; }
    if (seen[no]) { errors.push((i + 1) + '번째 줄: ' + no + '번이 두 번 나와요.'); return; }
    var name = (m[2] || '').trim();
    if (name.length > MAX_NAME) { errors.push((i + 1) + '번째 줄: 이름은 ' + MAX_NAME + '자까지예요.'); return; }
    seen[no] = true;
    students.push({ no: no, name: name });
  });
  if (students.length > MAX_STUDENTS) errors.push('학생은 ' + MAX_STUDENTS + '명까지예요.');
  students.sort(function (a, b) { return a.no - b.no; });
  return { students: students, errors: errors };
}
function studentsToText() {
  return state.students.map(function (s) { return s.name ? s.no + ' ' + s.name : String(s.no); }).join('\n');
}
function studentLabel(s) { return s.name ? s.no + '번 ' + s.name : s.no + '번'; }

// ---- 점수 ----
function round1(x) { return Math.round(x * 10) / 10; }
function parseScore(text) {   // 소수 한 자리까지의 0 이상 숫자만. 아니면 null
  var t = String(text).trim();
  return /^\d+(\.\d)?$/.test(t) ? Number(t) : null;
}
function taskMax(t) { return round1(t.criteria.reduce(function (a, c) { return a + c.max; }, 0)); }
function getScores(t, s) { return (state.score[t.id] && state.score[t.id][s.no]) || {}; }
function hasScore(m, id) { return typeof m[id] === 'number'; }

// 한 학생의 한 수행평가 결과: nocrit(기준 없음), nosub(미제출이고 점수 없음), missing(빈 기준), done(합계)
function resultOf(t, s) {
  if (t.criteria.length === 0) return { kind: 'nocrit' };
  var m = getScores(t, s);
  var filled = t.criteria.filter(function (c) { return hasScore(m, c.id); });
  if (filled.length === 0 && statusOf(t, (state.sub[t.id] || {})[s.no] || '') === 'no') return { kind: 'nosub' };
  if (filled.length === t.criteria.length) {
    return { kind: 'done', total: round1(filled.reduce(function (a, c) { return a + m[c.id]; }, 0)) };
  }
  var missing = t.criteria.filter(function (c) { return !hasScore(m, c.id); }).map(function (c) { return critName(c); });
  return { kind: 'missing', missing: missing };
}
function critName(c) { return c.name.trim() === '' ? '이름 없는 기준' : c.name.trim(); }
function resultText(t, r) {
  if (r.kind === 'done') return r.total + ' / ' + taskMax(t);
  if (r.kind === 'nosub') return '미제출';
  if (r.kind === 'nocrit') return '평가 기준 없음';
  return r.missing.join(', ') + ' 점수가 비어 있어요';
}

// ---- 수행평가 목록 ----
function taskTitle(t, i) { return t.title.trim() === '' ? '수행평가 ' + (i + 1) : t.title.trim(); }
function hasSubmissions(id) {
  var m = state.sub[id] || {};
  return Object.keys(m).some(function (k) { return m[k]; });
}

function buildTasks() {
  var box = $('tasks');
  box.textContent = '';
  state.tasks.forEach(function (t, i) {
    var tid = 'title-' + i, did = 'due-' + i;
    var title = el('input', { type: 'text', id: tid, maxlength: String(MAX_TITLE), autocomplete: 'off', placeholder: '예: 주장하는 글 쓰기' });
    title.value = t.title;
    title.addEventListener('input', function () { t.title = title.value; markDirty(); refreshViews(); });
    var due = el('input', { type: 'date', id: did });
    due.value = t.due;
    due.addEventListener('change', function () { t.due = isDate(due.value) ? due.value : ''; markDirty(); refreshViews(); });
    var del = el('button', { type: 'button', className: 'danger', text: '지우기' });
    del.setAttribute('aria-label', taskTitle(t, i) + ' 지우기');
    del.addEventListener('click', function () {
      if ((hasSubmissions(t.id) || hasScores(t.id)) && !window.confirm(taskTitle(t, i) + '과 그 제출 표시, 점수가 지워져요. 지울까요?')) return;
      delete state.sub[t.id]; delete state.score[t.id];
      state.tasks.splice(i, 1);
      markDirty(); buildTasks(); refreshViews();
      var next = $('title-' + Math.min(i, state.tasks.length - 1));
      (next || $('addTask')).focus();
    });
    box.appendChild(el('div', { className: 'taskbox' }, [
      el('div', { className: 'taskrow' }, [
        el('div', {}, [el('label', { 'for': tid, text: '수행평가 ' + (i + 1) + ' 이름' }), title]),
        el('div', {}, [el('label', { 'for': did, text: '제출 기한' }), due]),
        del
      ]),
      criteriaEditor(t, i)
    ]));
  });
  $('addTask').style.display = state.tasks.length < MAX_TASKS ? '' : 'none';
  setMsg('taskMsg', state.tasks.length >= MAX_TASKS ? '수행평가는 ' + MAX_TASKS + '개까지예요.' : '');
}

function hasScores(id) {
  var m = state.score[id] || {};
  return Object.keys(m).some(function (no) { return Object.keys(m[no]).length > 0; });
}
function criteriaEditor(t, i) {
  var wrap = el('div', { className: 'crits' });
  wrap.appendChild(el('p', { className: 'crit-head', text: '평가 기준과 배점' + (t.criteria.length ? ' (만점 ' + taskMax(t) + '점)' : '') }));
  t.criteria.forEach(function (c, k) {
    var nid = 'cname-' + i + '-' + k, mid = 'cmax-' + i + '-' + k;
    var name = el('input', { type: 'text', id: nid, maxlength: String(MAX_CRIT_NAME), autocomplete: 'off', placeholder: '예: 주장' });
    name.value = c.name;
    name.setAttribute('aria-label', taskTitle(t, i) + ' 기준 ' + (k + 1) + ' 이름');
    name.addEventListener('input', function () { c.name = name.value; markDirty(); refreshViews(); });
    var max = el('input', { type: 'text', id: mid, inputmode: 'decimal', autocomplete: 'off', placeholder: '배점' });
    max.value = c.max > 0 ? String(c.max) : '';
    max.setAttribute('aria-label', taskTitle(t, i) + ' 기준 ' + (k + 1) + ' 배점');
    var msg = el('span', { className: 'cmsg', role: 'status' });
    max.addEventListener('input', function () {
      var v = parseScore(max.value);
      if (v === null || v <= 0 || v > MAX_CRIT_SCORE) {
        msg.textContent = max.value.trim() === '' ? '' : '배점은 0보다 크고 ' + MAX_CRIT_SCORE + ' 이하의 숫자예요(소수 한 자리까지).';
        c.max = 0;
      } else { msg.textContent = ''; c.max = v; }
      markDirty(); refreshViews();
      var head = wrap.querySelector('.crit-head');
      head.textContent = '평가 기준과 배점' + (taskMax(t) > 0 ? ' (만점 ' + taskMax(t) + '점)' : '');
    });
    var del = el('button', { type: 'button', className: 'danger small', text: '지우기' });
    del.setAttribute('aria-label', taskTitle(t, i) + ' 기준 ' + (k + 1) + ' 지우기');
    del.addEventListener('click', function () {
      var used = Object.keys(state.score[t.id] || {}).some(function (no) { return hasScore(state.score[t.id][no], c.id); });
      if (used && !window.confirm(critName(c) + ' 기준과 그 점수가 지워져요. 지울까요?')) return;
      Object.keys(state.score[t.id] || {}).forEach(function (no) { delete state.score[t.id][no][c.id]; });
      t.criteria.splice(k, 1);
      markDirty(); buildTasks(); refreshViews();
      var nx = $('cname-' + i + '-' + Math.min(k, t.criteria.length - 1));
      (nx || $('cadd-' + i)).focus();
    });
    wrap.appendChild(el('div', { className: 'critrow' }, [name, max, del, msg]));
  });
  if (t.criteria.length < MAX_CRITERIA) {
    var add = el('button', { type: 'button', id: 'cadd-' + i, className: 'small add', text: '평가 기준 더하기' });
    add.addEventListener('click', function () {
      t.criteria.push({ id: 'c' + (nextCritNo++), name: '', max: 0 });
      markDirty(); buildTasks(); refreshViews();
      $('cname-' + i + '-' + (t.criteria.length - 1)).focus();
    });
    wrap.appendChild(add);
  } else {
    wrap.appendChild(el('p', { className: 'hint', text: '평가 기준은 ' + MAX_CRITERIA + '개까지예요.' }));
  }
  return wrap;
}

// ---- 제출 표 ----
function countFor(task) {
  var c = { ok: 0, late: 0, no: 0 };
  state.students.forEach(function (s) { c[statusOf(task, (state.sub[task.id] || {})[s.no] || '')]++; });
  return c;
}
function updateSummary() {
  buildDeadlines();
  buildChecks();
  var box = $('summary');
  box.textContent = '';
  if (state.students.length === 0 || state.tasks.length === 0) return;
  state.tasks.forEach(function (t, i) {
    var c = countFor(t);
    var submitted = c.ok + c.late;
    var text = taskTitle(t, i) + ': 제출 ' + submitted + '명, 미제출 ' + c.no + '명';
    if (c.late > 0) text += ' (이 중 기한 지남 ' + c.late + '명)';
    box.appendChild(el('p', { text: text }));
  });
}

function buildTable() {
  var grid = $('grid');
  grid.textContent = '';
  updateSummary();
  if (state.students.length === 0 || state.tasks.length === 0) {
    grid.appendChild(el('tbody', {}, [el('tr', {}, [el('td', { className: 'empty', text: state.students.length === 0 ? '학생을 먼저 넣어 주세요.' : '수행평가를 먼저 더해 주세요.' })])]));
    return;
  }
  var head = el('tr', {}, [el('th', { scope: 'col', text: '학생' })]);
  state.tasks.forEach(function (t, i) {
    head.appendChild(el('th', { scope: 'col', text: taskTitle(t, i) + (t.due ? ' (기한 ' + t.due + ')' : '') }));
  });
  grid.appendChild(el('thead', {}, [head]));
  var body = el('tbody');
  state.students.forEach(function (s) {
    var tr = el('tr', {}, [el('th', { scope: 'row', className: 'no', text: studentLabel(s) })]);
    state.tasks.forEach(function (t, i) {
      tr.appendChild(el('td', {}, [cell(s, t, i)]));
    });
    body.appendChild(tr);
  });
  grid.appendChild(body);
}

function cell(s, t, i) {
  var wrap = el('div');
  var inner = el('div', { className: 'cell' });
  var input = el('input', { type: 'date' });
  input.setAttribute('aria-label', studentLabel(s) + ', ' + taskTitle(t, i) + ' 낸 날');
  input.value = (state.sub[t.id] || {})[s.no] || '';
  var todayBtn = el('button', { type: 'button', text: '오늘' });
  todayBtn.setAttribute('aria-label', studentLabel(s) + ', ' + taskTitle(t, i) + ' 오늘 냄');
  var tag = el('span');
  function paint() {
    var st = statusOf(t, input.value);
    tag.className = 'tag ' + st;
    tag.textContent = STATUS_TEXT[st];
  }
  function save(v) {
    if (!state.sub[t.id]) state.sub[t.id] = {};
    if (v) state.sub[t.id][s.no] = v; else delete state.sub[t.id][s.no];
    markDirty(); paint(); updateSummary();
  }
  input.addEventListener('change', function () { save(isDate(input.value) ? input.value : ''); if (!isDate(input.value)) input.value = ''; });
  todayBtn.addEventListener('click', function () { input.value = today(); save(input.value); });
  paint();
  inner.appendChild(input); inner.appendChild(todayBtn);
  wrap.appendChild(inner); wrap.appendChild(tag);
  return wrap;
}

// ---- 점수 입력 ----
function buildScores() {
  var box = $('scores');
  box.textContent = '';
  if (state.students.length === 0 || state.tasks.length === 0) {
    box.appendChild(el('p', { className: 'empty', text: '학생과 수행평가를 먼저 넣어 주세요.' }));
    return;
  }
  state.tasks.forEach(function (t, i) {
    box.appendChild(el('h3', { text: taskTitle(t, i) + (taskMax(t) > 0 ? ' (만점 ' + taskMax(t) + '점)' : '') }));
    var valid = t.criteria.filter(function (c) { return c.max > 0; });
    if (valid.length === 0) {
      box.appendChild(el('p', { className: 'hint', text: '위 「2. 수행평가」에서 평가 기준과 배점을 먼저 넣어 주세요.' }));
      return;
    }
    var head = el('tr', {}, [el('th', { scope: 'col', text: '학생' })]);
    valid.forEach(function (c) { head.appendChild(el('th', { scope: 'col', text: critName(c) + ' (' + c.max + '점)' })); });
    head.appendChild(el('th', { scope: 'col', text: '합계' }));
    var body = el('tbody');
    state.students.forEach(function (s) {
      var totalCell = el('td', { className: 'tot' });
      var tr = el('tr', {}, [el('th', { scope: 'row', className: 'no', text: studentLabel(s) })]);
      function paintTotal() { totalCell.textContent = resultText(taskView(t), resultOf(taskView(t), s)); }
      valid.forEach(function (c) { tr.appendChild(el('td', {}, [scoreInput(t, s, c, paintTotal)])); });
      paintTotal();
      tr.appendChild(totalCell);
      body.appendChild(tr);
    });
    box.appendChild(el('div', { className: 'tablewrap' }, [el('table', {}, [el('thead', {}, [head]), body])]));
  });
}
// 배점이 아직 없는(0) 기준은 점수 계산에서 뺀다.
function taskView(t) { return { id: t.id, due: t.due, title: t.title, criteria: t.criteria.filter(function (c) { return c.max > 0; }) }; }

function scoreInput(t, s, c, onChange) {
  var wrap = el('div');
  var input = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off' });
  input.setAttribute('aria-label', studentLabel(s) + ', ' + critName(c) + ' 점수');
  var m = getScores(t, s);
  input.value = hasScore(m, c.id) ? String(m[c.id]) : '';
  var msg = el('span', { className: 'cmsg', role: 'status' });
  function store(v) {
    if (!state.score[t.id]) state.score[t.id] = {};
    if (!state.score[t.id][s.no]) state.score[t.id][s.no] = {};
    if (v === null) delete state.score[t.id][s.no][c.id]; else state.score[t.id][s.no][c.id] = v;
  }
  input.addEventListener('input', function () {
    var text = input.value.trim();
    if (text === '') { store(null); msg.textContent = ''; markDirty(); onChange(); buildTotals(); return; }
    var v = parseScore(text);
    if (v === null) { msg.textContent = '숫자만 넣어 주세요(소수 한 자리까지).'; return; }
    if (v > c.max) { msg.textContent = c.max + '점까지 넣을 수 있어요.'; return; }
    msg.textContent = '';
    store(v); markDirty(); onChange(); buildTotals();
  });
  // 칸을 떠날 때 잘못된 글자가 남아 있으면 저장된 값으로 되돌린다.
  input.addEventListener('change', function () {
    var cur = getScores(t, s);
    input.value = hasScore(cur, c.id) ? String(cur[c.id]) : '';
    msg.textContent = '';
  });
  wrap.appendChild(input); wrap.appendChild(msg);
  return wrap;
}

// ---- 점수 합계 ----
function buildTotals() {
  buildChecks();
  var box = $('totals');
  box.textContent = '';
  if (state.students.length === 0 || state.tasks.length === 0) {
    box.appendChild(el('p', { className: 'empty', text: '학생과 수행평가를 먼저 넣어 주세요.' }));
    return;
  }
  var views = state.tasks.map(taskView);
  var allMax = round1(views.reduce(function (a, t) { return a + taskMax(t); }, 0));
  var head = el('tr', {}, [el('th', { scope: 'col', text: '학생' })]);
  state.tasks.forEach(function (t, i) { head.appendChild(el('th', { scope: 'col', text: taskTitle(t, i) })); });
  head.appendChild(el('th', { scope: 'col', text: '모두 합계' + (allMax > 0 ? ' (만점 ' + allMax + ')' : '') }));
  var body = el('tbody');
  var complete = 0;
  state.students.forEach(function (s) {
    var tr = el('tr', {}, [el('th', { scope: 'row', className: 'no', text: studentLabel(s) })]);
    var sum = 0, all = true;
    views.forEach(function (v) {
      var r = resultOf(v, s);
      tr.appendChild(el('td', { text: resultText(v, r) }));
      if (r.kind === 'done') sum += r.total; else all = false;
    });
    if (all) complete++;
    tr.appendChild(el('td', { className: 'tot', text: all ? round1(sum) + ' / ' + allMax : '합계 낼 수 없음' }));
    body.appendChild(tr);
  });
  box.appendChild(el('p', { className: 'hint', text: '점수가 모두 들어 있는 학생만 합계를 냅니다. 빈 칸을 0점으로 세지 않아요. (합계를 낸 학생 ' + complete + '명)' }));
  box.appendChild(el('div', { className: 'tablewrap' }, [el('table', {}, [el('thead', {}, [head]), body])]));
}

// ---- 기준 점검: 빈 곳과 어긋난 곳만 알린다. 점수가 알맞은지는 말하지 않는다. ----
function findIssues() {
  var todo = [], info = [];
  state.tasks.forEach(function (t, i) {
    var name = taskTitle(t, i);
    if (!t.due) todo.push(name + '의 제출 기한이 없어요.');
    if (t.criteria.length === 0) { todo.push(name + '에 평가 기준이 없어요.'); return; }
    t.criteria.forEach(function (c, k) {
      if (c.name.trim() === '') todo.push(name + ' 기준 ' + (k + 1) + '의 이름이 비어 있어요.');
      if (!(c.max > 0)) todo.push(name + ' ' + critName(c) + '의 배점이 없어요.');
    });
    var view = taskView(t);
    state.students.forEach(function (s) {
      var label = studentLabel(s), m = getScores(t, s);
      view.criteria.forEach(function (c) {
        if (hasScore(m, c.id) && m[c.id] > c.max) todo.push(label + ' ' + name + ' ' + critName(c) + ': 점수(' + m[c.id] + ')가 배점(' + c.max + ')보다 커요. 배점을 줄였는지 확인해 주세요.');
      });
      var r = resultOf(view, s);
      var sd = (state.sub[t.id] || {})[s.no] || '';
      if (r.kind === 'missing') todo.push(label + ' ' + name + ': ' + r.missing.join(', ') + ' 점수가 비어 있어요.');
      else if (r.kind === 'nosub') info.push(label + ' ' + name + ': 미제출이라 점수가 없어요(입력이 빠진 것이 아니에요).');
      if (!sd && r.kind !== 'nosub' && view.criteria.some(function (c) { return hasScore(m, c.id); })) {
        todo.push(label + ' ' + name + ': 미제출로 표시돼 있는데 점수가 있어요.');
      }
    });
  });
  return { todo: todo, info: info };
}
function buildChecks() {
  var box = $('checks');
  box.textContent = '';
  if (state.tasks.length === 0) { box.appendChild(el('p', { className: 'empty', text: '수행평가를 더하면 여기에서 빈 곳을 점검해요.' })); return; }
  var r = findIssues();
  if (r.todo.length === 0) box.appendChild(el('p', { className: 'checkok', text: '확인할 빈 곳이 없어요.' }));
  else {
    box.appendChild(el('p', { className: 'checkwarn', text: '확인할 곳 ' + r.todo.length + '개' }));
    box.appendChild(el('ul', {}, r.todo.map(function (x) { return el('li', { text: x }); })));
  }
  if (r.info.length > 0) {
    box.appendChild(el('p', { className: 'hint', text: '참고(고칠 것은 아니에요)' }));
    box.appendChild(el('ul', {}, r.info.map(function (x) { return el('li', { text: x }); })));
  }
}

function refreshViews() { buildTable(); buildScores(); buildTotals(); }

// ---- 입력칸 연결 ----
$('className').addEventListener('input', function (e) { state.className = e.target.value; markDirty(); });
$('studentsText').addEventListener('input', function (e) {
  var r = parseStudents(e.target.value);
  if (r.errors.length > 0) {
    setMsg('studentMsg', r.errors[0] + (r.errors.length > 1 ? ' (그 밖에 ' + (r.errors.length - 1) + '곳)' : '') + ' 고치기 전까지 표는 이전 명단 그대로예요.', true);
    return;
  }
  state.students = r.students;
  markDirty();
  setMsg('studentMsg', r.students.length === 0 ? '' : r.students.length + '명');
  refreshViews();
});
$('addTask').addEventListener('click', function () {
  if (state.tasks.length >= MAX_TASKS) return;
  var id = 't' + (nextTaskNo++);
  state.tasks.push({ id: id, title: '', due: '', criteria: [] });
  markDirty(); buildTasks(); refreshViews();
  $('title-' + (state.tasks.length - 1)).focus();
});

// ---- 저장과 불러오기 ----
function buildExport() {
  var sub = {};
  state.tasks.forEach(function (t) {
    var out = {};
    state.students.forEach(function (s) { var v = (state.sub[t.id] || {})[s.no]; if (v) out[s.no] = v; });
    sub[t.id] = out;
  });
  var score = {};
  state.tasks.forEach(function (t) {
    var out = {};
    state.students.forEach(function (s) {
      var m = getScores(t, s), row = {};
      t.criteria.forEach(function (c) { if (hasScore(m, c.id)) row[c.id] = m[c.id]; });
      if (Object.keys(row).length > 0) out[s.no] = row;
    });
    score[t.id] = out;
  });
  return {
    format: FORMAT, version: VERSION, className: state.className,
    students: state.students, tasks: state.tasks, submissions: sub, scores: score
  };
}
function fileName() {
  var base = state.className.trim().replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return '수행평가체크_' + (base || '학급') + '.json';
}
function hasAnyContent() {
  return state.className.trim() !== '' || state.students.length > 0 || state.tasks.length > 0;
}

$('saveBtn').addEventListener('click', function () {
  if (!hasAnyContent()) { setMsg('fileMsg', '저장할 내용이 아직 없어요.', true); return; }
  var blob = new Blob([JSON.stringify(buildExport(), null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = el('a', { href: url, download: fileName() });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  dirty = false;
  setMsg('fileMsg', '「' + fileName() + '」로 저장했어요. 이름이 들어 있으면 이 컴퓨터에만 두세요.');
});

function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }

// 파일 검사. 형식이 다르면 오류, 한도를 넘는 부분은 잘라 내고 알린다.
function parseFile(text) {
  var d;
  try { d = JSON.parse(text); } catch (e) { return { error: '이 파일은 읽을 수 없어요. 이 앱에서 저장한 파일을 골라 주세요.' }; }
  if (!d || typeof d !== 'object' || d.format !== FORMAT) return { error: '수행평가 체크 도우미에서 저장한 파일이 아니에요.' };
  if (d.version !== VERSION) return { error: '파일 버전이 달라서 열 수 없어요.' };
  if (!Array.isArray(d.students) || !Array.isArray(d.tasks)) return { error: '학생이나 수행평가 목록이 없는 파일이에요.' };
  var warn = [];
  var students = [], seen = {};
  d.students.forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    var no = Number(s.no);
    if (!(no >= 1 && no <= 999) || Math.floor(no) !== no || seen[no]) return;
    seen[no] = true;
    students.push({ no: no, name: str(s.name, MAX_NAME) });
  });
  if (students.length > MAX_STUDENTS) { students = students.slice(0, MAX_STUDENTS); warn.push('학생은 ' + MAX_STUDENTS + '명까지만 가져왔어요.'); }
  students.sort(function (a, b) { return a.no - b.no; });
  var tasks = [], ids = {};
  d.tasks.forEach(function (t) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || t.id === '' || ids[t.id]) return;
    ids[t.id] = true;
    var crits = [], cids = {};
    (Array.isArray(t.criteria) ? t.criteria : []).forEach(function (c) {
      if (!c || typeof c !== 'object' || typeof c.id !== 'string' || c.id === '' || cids[c.id]) return;
      var mx = Number(c.max);
      if (!(mx > 0 && mx <= MAX_CRIT_SCORE)) mx = 0;
      cids[c.id] = true;
      crits.push({ id: c.id, name: str(c.name, MAX_CRIT_NAME), max: round1(mx) });
    });
    if (crits.length > MAX_CRITERIA) { crits = crits.slice(0, MAX_CRITERIA); warn.push('평가 기준은 수행평가마다 ' + MAX_CRITERIA + '개까지만 가져왔어요.'); }
    tasks.push({ id: t.id, title: str(t.title, MAX_TITLE), due: isDate(t.due) ? t.due : '', criteria: crits });
  });
  if (tasks.length > MAX_TASKS) { tasks = tasks.slice(0, MAX_TASKS); warn.push('수행평가는 ' + MAX_TASKS + '개까지만 가져왔어요.'); }
  var sub = {}, src = (d.submissions && typeof d.submissions === 'object') ? d.submissions : {};
  tasks.forEach(function (t) {
    sub[t.id] = {};
    var m = src[t.id];
    if (!m || typeof m !== 'object') return;
    students.forEach(function (s) { if (isDate(m[s.no])) sub[t.id][s.no] = m[s.no]; });
  });
  var score = {}, ssrc = (d.scores && typeof d.scores === 'object') ? d.scores : {};
  tasks.forEach(function (t) {
    score[t.id] = {};
    var m = ssrc[t.id];
    if (!m || typeof m !== 'object') return;
    students.forEach(function (s) {
      var row = m[s.no];
      if (!row || typeof row !== 'object') return;
      var out = {};
      t.criteria.forEach(function (c) {
        var v = row[c.id];
        // 숫자이고 0 이상 배점 이하인 점수만 가져온다(소수 한 자리로 맞춤).
        if (typeof v === 'number' && isFinite(v) && v >= 0 && v <= c.max) out[c.id] = round1(v);
      });
      if (Object.keys(out).length > 0) score[t.id][s.no] = out;
    });
  });
  return { data: { className: str(d.className, 20), students: students, tasks: tasks, sub: sub, score: score }, warn: warn };
}

$('loadFile').addEventListener('change', function (e) {
  var input = e.target;
  var file = input.files && input.files[0];
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) { setMsg('fileMsg', '파일이 너무 커요. 그대로 두었어요.', true); input.value = ''; return; }
  var reader = new FileReader();
  reader.onload = function () {
    var r = parseFile(String(reader.result));
    if (r.error) { setMsg('fileMsg', r.error + ' 지금 내용은 그대로예요.', true); input.value = ''; return; }
    if (hasAnyContent() && dirty && !window.confirm('지금 쓰던 내용이 사라져요. 저장하지 않았다면 먼저 저장하세요. 불러올까요?')) { input.value = ''; return; }
    load(r.data);
    setMsg('fileMsg', '「' + file.name + '」를 불러왔어요.' + (r.warn.length ? ' ' + r.warn.join(' ') : ''), r.warn.length > 0);
    input.value = '';
  };
  reader.onerror = function () { setMsg('fileMsg', '파일을 읽지 못했어요. 그대로 두었어요.', true); input.value = ''; };
  reader.readAsText(file);
});

function load(d) {
  state = d;
  nextTaskNo = 1; nextCritNo = 1;
  state.tasks.forEach(function (t) {
    var m = /^t(\d+)$/.exec(t.id); if (m && Number(m[1]) >= nextTaskNo) nextTaskNo = Number(m[1]) + 1;
    t.criteria.forEach(function (c) { var q = /^c(\d+)$/.exec(c.id); if (q && Number(q[1]) >= nextCritNo) nextCritNo = Number(q[1]) + 1; });
  });
  $('className').value = state.className;
  $('studentsText').value = studentsToText();
  setMsg('studentMsg', state.students.length === 0 ? '' : state.students.length + '명');
  dirty = false;
  buildTasks(); refreshViews();
}

window.addEventListener('beforeunload', function (e) {
  if (dirty && hasAnyContent()) { e.preventDefault(); e.returnValue = ''; }
});

$('baseDate').value = today();
$('baseDate').addEventListener('change', buildDeadlines);
buildTasks();
refreshViews();
