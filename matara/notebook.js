/*
 * The notebook inside the goals guide: the reader writes on the sheets themselves.
 *
 * What is written stays in this browser's storage. Nothing in this file sends anything.
 * The call form may read forAdvisor(), and sends it only if the reader ticked the box there.
 * Keep the reader's words out of buttons, links and forms: the Meta pixel on this page
 * reports the text of whatever is clicked.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'matara-notebook';
  var NONE = null; // no line picked
  var MAX_LINES = 40;
  var MAX_GOAL_LENGTH = 300; // the lead function cuts at 300 for the goal and 500 for all the actions together
  var MAX_ACTION_LENGTH = 150;
  var CHANGE_EVENT = 'notebookchange';
  var SLOTS = [1, 2, 3];
  var WEEKS = [1, 2, 3, 4];
  var MARK_CYCLE = { '': 'v', v: 'x', x: '' };
  var MARK_SIGN = { '': '', v: '✓', x: '✗' };
  var MARK_NAME = { '': 'ריק', v: 'וי', x: 'איקס' };
  var EXPORT_BOX = '☐';
  var LIST_MARKS = {
    wants: { type: 'radio', label: 'השורה שהכי מרגשת אותי, שורה ' },
    day: { type: 'checkbox', label: 'פעולה שאני לוקח, שורה ' }
  };
  var TIMER_SECONDS = 180;
  var TICK_MS = 250;
  var TEXT = {
    write: 'תכתוב כאן',
    saved: 'נשמר במכשיר שלך',
    notSaved: 'הדפדפן הזה לא שומר. לפני שאתה יוצא, תשמור עותק בסוף המדריך.',
    threeOnly: 'כבר סימנת שלוש. כדי להחליף, תוריד וי מאחת מהן.',
    timerStart: 'להתחיל 3 דקות',
    timerRestart: 'להתחיל מחדש',
    empty: 'המחברת עוד ריקה. תכתוב קודם, ואז תשמור.',
    copied: 'המחברת הועתקה. תדביק אותה בפתקים או בוואטסאפ עם עצמך.',
    copyByHand: 'תסמן את הטקסט ותעתיק מכאן:'
  };

  var byId = function (id) { return document.getElementById(id); };
  var all = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  var sheets = all('.sheet');
  var fields = all('[data-note]');
  var notebook = load();

  /* ---------- storage ---------- */

  function emptyNotebook() {
    return {
      notes: {},
      lists: { wants: [], day: [] },
      chosen: NONE,
      picks: SLOTS.map(function () { return NONE; }),
      autoNames: SLOTS.map(function () { return ''; }),
      weeks: {}
    };
  }

  function asLines(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0, MAX_LINES).map(function (line) { return typeof line === 'string' ? line : ''; });
  }

  function asLineNumber(value, lines) {
    return Number.isInteger(value) && (lines[value] || '').trim() ? value : NONE;
  }

  // Storage is outside our control, so only the shapes we know are taken from it.
  function readSaved(saved) {
    var result = emptyNotebook();
    var notes = saved.notes || {}, lists = saved.lists || {}, weeks = saved.weeks || {};
    fields.forEach(function (field) {
      var name = field.getAttribute('data-note');
      if (typeof notes[name] === 'string') result.notes[name] = notes[name];
    });
    result.lists.wants = asLines(lists.wants);
    result.lists.day = asLines(lists.day);
    result.chosen = asLineNumber(saved.chosen, result.lists.wants);
    SLOTS.forEach(function (slot, index) {
      var pick = asLineNumber((saved.picks || [])[index], result.lists.day);
      result.picks[index] = result.picks.includes(pick) ? NONE : pick; // a line fills one slot only
      var autoName = (saved.autoNames || [])[index];
      result.autoNames[index] = typeof autoName === 'string' ? autoName : '';
    });
    Object.keys(weeks).forEach(function (key) {
      if (MARK_SIGN[weeks[key]]) result.weeks[key] = weeks[key];
    });
    return result;
  }

  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return saved && typeof saved === 'object' ? readSaved(saved) : emptyNotebook();
    } catch (error) {
      console.warn('notebook could not be read, starting a clean one', String(error));
      return emptyNotebook();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notebook));
      return true;
    } catch (error) {
      console.warn('notebook could not be saved', String(error));
      return false;
    }
  }

  function changed(element) {
    var isSaved = save();
    var sheet = element.closest('.sheet');
    var status = sheet.querySelector('.saved');
    var message = isSaved ? TEXT.saved : TEXT.notSaved;
    status.classList.toggle('bad', !isSaved);
    if (status.textContent !== message) status.textContent = message; // read out once, not on every letter
    render();
  }

  /* ---------- writing fields ---------- */

  function note(name) { return (notebook.notes[name] || '').trim(); }

  function fit(field) {
    if (field.tagName !== 'TEXTAREA') return;
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
  }

  function markEmpty(field) {
    if (field.tagName !== 'TEXTAREA') field.classList.toggle('empty', !field.value);
  }

  function fitAll() { all('.sheet textarea').forEach(fit); }

  function focusNext(field) {
    var inSheet = all('.write', field.closest('.sheet'));
    var next = inSheet[inSheet.indexOf(field) + 1];
    if (next) next.focus();
  }

  // A one-line field: Enter (or a pasted line break) moves on instead of opening a second line.
  function keepOneLine(field) {
    field.setAttribute('enterkeyhint', 'next');
    field.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      focusNext(field);
    });
  }

  function takeOneLine(field) {
    if (field.value.indexOf('\n') === -1) return false;
    var typedEnter = /\n$/.test(field.value);
    field.value = field.value.replace(/\s*\n\s*/g, ' ').trim();
    return typedEnter;
  }

  fields.forEach(function (field) {
    var name = field.getAttribute('data-note');
    var isOneLine = field.hasAttribute('data-oneline');
    field.value = notebook.notes[name] || '';
    markEmpty(field);
    if (isOneLine) keepOneLine(field);
    field.addEventListener('input', function () {
      var movesOn = isOneLine && takeOneLine(field);
      notebook.notes[name] = field.value;
      fit(field);
      markEmpty(field);
      changed(field);
      if (movesOn) focusNext(field);
    });
  });

  /* ---------- the two growing lists ---------- */

  function lineField(name, index) {
    return document.querySelector('[data-list="' + name + '"]').children[index].querySelector('.write');
  }

  function newLine(name, index) {
    var item = document.createElement('li');

    var mark = document.createElement('input');
    mark.className = 'mark';
    mark.type = LIST_MARKS[name].type;
    mark.name = 'mark-' + name;
    mark.setAttribute('aria-label', LIST_MARKS[name].label + (index + 1));
    mark.addEventListener('change', function () { toggleMark(name, index, mark); });

    var field = document.createElement('textarea');
    field.className = 'write';
    field.rows = 1;
    field.value = notebook.lists[name][index] || '';
    field.setAttribute('aria-label', 'שורה ' + (index + 1));
    if (index === 0) field.placeholder = TEXT.write;
    keepOneLine(field);
    field.addEventListener('input', function () {
      var movesOn = takeOneLine(field);
      writeLine(name, index, field.value);
      fit(field);
      growList(name);
      changed(field);
      if (movesOn) focusNext(field);
    });

    item.appendChild(mark);
    item.appendChild(field);
    return item;
  }

  function growList(name) {
    var list = document.querySelector('[data-list="' + name + '"]');
    var wanted = Math.max(Number(list.getAttribute('data-min')), notebook.lists[name].length + 1);
    while (list.children.length < Math.min(wanted, MAX_LINES)) {
      list.appendChild(newLine(name, list.children.length));
      fit(list.lastChild.querySelector('.write'));
    }
  }

  function writeLine(name, index, value) {
    var lines = notebook.lists[name];
    while (lines.length <= index) lines.push('');
    lines[index] = value;
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    if (!value.trim()) dropMark(name, index);
    if (name === 'day') syncActions();
  }

  function dropMark(name, index) {
    if (name === 'wants' && notebook.chosen === index) notebook.chosen = NONE;
    if (name === 'day') notebook.picks = notebook.picks.map(function (pick) { return pick === index ? NONE : pick; });
  }

  function toggleMark(name, index, mark) {
    byId('pick-msg').textContent = '';
    if (name === 'wants') {
      notebook.chosen = index;
    } else if (!mark.checked) {
      dropMark(name, index);
    } else {
      var freeSlot = notebook.picks.indexOf(NONE);
      if (freeSlot < 0) byId('pick-msg').textContent = TEXT.threeOnly;
      else notebook.picks[freeSlot] = index;
    }
    syncActions();
    changed(mark);
  }

  // A marked action travels to the next sheet, unless the reader already reworded it there.
  function syncActions() {
    SLOTS.forEach(function (slot, index) {
      var pick = notebook.picks[index];
      var name = pick === NONE ? '' : notebook.lists.day[pick].trim();
      var key = 'act' + slot;
      if ((notebook.notes[key] || '') === notebook.autoNames[index]) {
        var field = document.querySelector('[data-note="' + key + '"]');
        notebook.notes[key] = name;
        field.value = name;
        fit(field);
      }
      notebook.autoNames[index] = name;
    });
  }

  /* ---------- the tracking table ---------- */

  function buildTracker() {
    var body = byId('tracker');
    SLOTS.forEach(function (slot) {
      var row = document.createElement('tr');
      var head = document.createElement('th');
      head.scope = 'row';
      head.setAttribute('data-action-name', slot);
      row.appendChild(head);
      WEEKS.forEach(function (week) {
        var cell = document.createElement('td');
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'cell';
        button.setAttribute('data-cell', slot + '-' + week);
        button.addEventListener('click', function () {
          var key = slot + '-' + week;
          notebook.weeks[key] = MARK_CYCLE[notebook.weeks[key] || ''];
          changed(button);
        });
        cell.appendChild(button);
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
  }

  /* ---------- what the page shows ---------- */

  function allNotes(names) { return names.every(note); }

  function actionKeys(prefixes) {
    return SLOTS.reduce(function (keys, slot) {
      return keys.concat(prefixes.map(function (prefix) { return prefix + slot; }));
    }, []);
  }

  var IS_DONE = {
    1: function () { return allNotes(['feared']); },
    2: function () { return notebook.lists.wants.some(function (line) { return line.trim(); }); },
    3: function () { return allNotes(['sentence']); },
    4: function () { return allNotes(['year', 'quarter', 'month']); },
    5: function () { return !notebook.picks.includes(NONE); },
    6: function () { return allNotes(actionKeys(['act', 'day', 'time'])); },
    7: function () { return allNotes(actionKeys(['act'])); },
    8: function () { return allNotes(['meetDate', 'signature']); }
  };

  function chosenLine() {
    return notebook.chosen === NONE ? '' : (notebook.lists.wants[notebook.chosen] || '').trim();
  }

  function renderMarks() {
    ['wants', 'day'].forEach(function (name) {
      all('[data-list="' + name + '"] > li').forEach(function (item, index) {
        var mark = item.querySelector('.mark');
        var isOn = name === 'wants' ? notebook.chosen === index : notebook.picks.includes(index);
        mark.checked = isOn;
        mark.disabled = !(notebook.lists[name][index] || '').trim();
        item.classList.toggle('on', isOn);
      });
    });
  }

  function renderTracker() {
    SLOTS.forEach(function (slot) {
      document.querySelector('[data-action-name="' + slot + '"]').textContent = note('act' + slot) || 'פעולה ' + slot;
    });
    all('[data-cell]').forEach(function (button) {
      var key = button.getAttribute('data-cell');
      var mark = notebook.weeks[key] || '';
      var place = key.split('-');
      button.textContent = MARK_SIGN[mark];
      button.classList.toggle('x', mark === 'x');
      button.setAttribute('aria-label', 'פעולה ' + place[0] + ', שבוע ' + place[1] + ': ' + MARK_NAME[mark]);
    });
  }

  function renderRecap() {
    var done = 0;
    sheets.forEach(function (sheet) {
      var id = sheet.getAttribute('data-sheet');
      var isDone = IS_DONE[id]();
      if (isDone) done += 1;
      document.querySelector('[data-recap="' + id + '"]').classList.toggle('on', isDone);
    });
    byId('recap-count').textContent = 'מילאת ' + done + ' מתוך ' + sheets.length + ' דפים';
  }

  function render() {
    var line = chosenLine();
    byId('chosen-echo').textContent = line ? 'השורה שסימנת: ״' + line + '״' : '';
    renderMarks();
    renderTracker();
    renderRecap();
    document.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }

  /* ---------- three minutes ---------- */

  var timerButton = byId('timer-btn'), timerLeft = byId('timer-left'), timerMessage = byId('timer-msg');
  var ticking = null;

  function showLeft(seconds) {
    timerLeft.textContent = Math.floor(seconds / 60) + ':' + ('0' + (seconds % 60)).slice(-2);
  }

  function stopTimer() {
    clearInterval(ticking);
    ticking = null;
    timerButton.textContent = TEXT.timerStart;
  }

  timerButton.addEventListener('click', function () {
    if (ticking) clearInterval(ticking);
    // Counted from the clock, so a locked phone does not stretch the three minutes.
    var endsAt = Date.now() + TIMER_SECONDS * 1000;
    timerMessage.classList.add('hide');
    timerButton.textContent = TEXT.timerRestart;
    showLeft(TIMER_SECONDS);
    // growList always keeps one line after the last written one, up to MAX_LINES
    lineField('wants', Math.min(notebook.lists.wants.length, MAX_LINES - 1)).focus();
    ticking = setInterval(function () {
      var left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      showLeft(left);
      if (left > 0) return;
      stopTimer();
      timerMessage.classList.remove('hide');
    }, TICK_MS);
  });

  /* ---------- a copy to keep ---------- */

  function shortDate(iso) {
    var parts = iso.split('-').map(Number);
    return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : iso;
  }

  function joined(parts) { return parts.filter(Boolean).join(' · '); }

  function labelled(label, value) { return value ? label + ' ' + value : ''; }

  function block(title, lines) {
    var written = lines.filter(Boolean);
    return written.length ? title + '\n' + written.join('\n') : '';
  }

  function bullets(lines) {
    return lines.filter(function (line) { return line.trim(); }).map(function (line) { return '- ' + line.trim(); });
  }

  function exportText() {
    var actions = SLOTS.map(function (slot) {
      var name = note('act' + slot);
      return name && slot + '. ' + joined([name, note('day' + slot), note('time' + slot)]);
    });
    var tracking = SLOTS.map(function (slot) {
      var name = note('act' + slot);
      return name && name + ': ' + WEEKS.map(function (week) {
        return MARK_SIGN[notebook.weeks[slot + '-' + week] || ''] || EXPORT_BOX;
      }).join(' ');
    });
    var blocks = [
      block('מטרה שרציתי להציב, ולא הצבתי כי פחדתי:', [note('feared')]),
      block('המטרה שלי:', [note('sentence'), labelled('מה:', note('what')), labelled('כמה:', note('howMuch')), labelled('עד מתי:', note('until'))]),
      block('היעדים:', [labelled('בסוף 2027:', note('year')), labelled('בסוף הרבעון הקרוב:', note('quarter')), labelled('בסוף החודש הקרוב:', note('month'))]),
      block('שלוש הפעולות שלי:', actions),
      block('טבלת המעקב (וי או איקס בסוף כל שבוע):', tracking),
      block('פגישת המדדים הראשונה שלי:', [joined([note('meetDate') && shortDate(note('meetDate')), note('meetTime')])]),
      block('מה שכתבתי כאן, אני מבצע. חתימה:', [note('signature')]),
      block('כל מה שאני רוצה:', bullets(notebook.lists.wants)),
      block('היום של האדם שכבר חי את המטרה שלי:', bullets(notebook.lists.day))
    ].filter(Boolean);
    if (!blocks.length) return '';
    return ['המחברת שלי · מדריך המטרות של מתן משיח\n' + shortDate(note('date'))].concat(blocks).join('\n\n');
  }

  var shareButton = byId('keep-share'), copyButton = byId('keep-copy');
  var keepMessage = byId('keep-msg'), keepText = byId('keep-text');

  function copyByHand(text) {
    keepText.value = text;
    keepText.classList.remove('hide');
    keepText.focus();
    keepText.select();
    keepMessage.textContent = TEXT.copyByHand;
  }

  function copy(text) {
    if (!navigator.clipboard) { copyByHand(text); return; }
    navigator.clipboard.writeText(text)
      .then(function () {
        keepText.classList.add('hide');
        keepMessage.textContent = TEXT.copied;
      })
      .catch(function () { copyByHand(text); });
  }

  function whenWritten(action) {
    return function () {
      var text = exportText();
      if (text) action(text);
      else keepMessage.textContent = TEXT.empty;
    };
  }

  copyButton.addEventListener('click', whenWritten(copy));

  if (navigator.share) {
    shareButton.classList.remove('hide');
    shareButton.addEventListener('click', whenWritten(function (text) {
      navigator.share({ text: text }).catch(function (error) {
        if (!error || error.name !== 'AbortError') copy(text); // closing the share sheet is not a failure
      });
    }));
  }

  /* ---------- what the call form may attach ---------- */

  function oneLine(text, maxLength) {
    return text.replace(/\s+/g, ' ').trim().slice(0, maxLength).trim();
  }

  function forAdvisor() {
    return {
      goal: oneLine(note('sentence') || joined([note('what'), note('howMuch'), note('until')]), MAX_GOAL_LENGTH),
      actions: SLOTS.map(function (slot) { return oneLine(note('act' + slot), MAX_ACTION_LENGTH); }).filter(Boolean)
    };
  }

  window.mataraNotebook = { forAdvisor: forAdvisor, changeEvent: CHANGE_EVENT };

  /* ---------- start ---------- */

  function todayIso() {
    var now = new Date();
    return [now.getFullYear(), ('0' + (now.getMonth() + 1)).slice(-2), ('0' + now.getDate()).slice(-2)].join('-');
  }

  if (!note('date')) {
    notebook.notes.date = todayIso();
    byId('n-date').value = notebook.notes.date;
    markEmpty(byId('n-date'));
  }

  growList('wants');
  growList('day');
  buildTracker();
  render();
  fitAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitAll);
  window.addEventListener('resize', fitAll);
})();
