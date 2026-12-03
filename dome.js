'use strict';

const DRAFT_KEY = 'ssi_lg_sawdamman_bw_v2';
const LEGACY_DRAFT_KEY = 'ssi_lg_sawdamman_bw_v1';
const HISTORY_KEY = 'ssi_lg_receipts_v1';
const MATERIALS_KEY = 'ssi_lg_materials_v1';
const BACKUP_VERSION = 3;
const THEME_KEY = 'ssi_lg_theme_v1';
const MIN_ROWS = 12;

const DEFAULT_MATERIALS = [
  { material: 'M-Sand', price: '' },
  { material: 'P-Sand', price: '' },
  { material: '20mm Blue Metal Jelly', price: '' },
  { material: '12mm Blue Metal Jelly', price: '' },
  { material: '40mm Metal', price: '' },
  { material: 'Quarry Dust', price: '' },
  { material: 'Cement (50kg Bag)', price: '' },
  { material: 'TMT Steel Bar', price: '' },
  { material: 'Gravel', price: '' },
  { material: 'Red Soil', price: '' },
  { material: 'Red Bricks', price: '' },
  { material: 'Solid Blocks', price: '' },
  { material: 'Water Tanker', price: '' }
];

const tbody = document.getElementById('tbody');
const grandTotalEl = document.getElementById('grandTotal');
const qtyTotalEl = document.getElementById('qtyTotal');
const amountWordsEl = document.getElementById('amountWords');
const wordsRowEl = document.getElementById('wordsRow');
const statusDot = document.getElementById('statusDot');
const statusTxt = document.getElementById('statusTxt');
const printArea = document.getElementById('printArea');

const scriptLoadCache = new Map();
let pendingOcrRows = [];
let ocrThumbObjectUrl = '';
let lastDeletedRow = null;

function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

function money(v) {
  return '₹\u00a0' + (+v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function qtyText(v) {
  return (+v || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2
  });
}

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createRowId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return 'row-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/* =========================
   DATE & PERIOD HELPERS
========================= */

const DAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function dateToDMY(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function dateToISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayStr() {
  return dateToDMY(new Date());
}

function validDMY(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || '').trim());
  if (!m) {
    return false;
  }
  const day = +m[1];
  const month = +m[2];
  const year = +m[3];
  if (year < 1900 || year > 2100 || month < 1 || month > 12) {
    return false;
  }
  const d = new Date(year, month - 1, day);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

function parseStrictDMY(s) {
  if (!validDMY(s)) {
    return null;
  }
  const [dd, mm, yyyy] = String(s).trim().split('/').map(Number);
  return new Date(yyyy, mm - 1, dd);
}

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function monthWeekNumber(d) {
  const totalDays = daysInMonth(d.getFullYear(), d.getMonth());
  const week = Math.ceil((d.getDate() * 4) / totalDays);
  return Math.min(4, Math.max(1, week));
}

function weekStartDay(year, monthIndex, weekNo) {
  const totalDays = daysInMonth(year, monthIndex);
  return Math.floor(((weekNo - 1) * totalDays) / 4) + 1;
}

function dayNameFromDate(d) {
  return DAY_NAMES[d.getDay()];
}

function monthNameFromDate(d) {
  return MONTH_NAMES[d.getMonth()];
}

function weekLabelFromDate(d) {
  return 'Week ' + monthWeekNumber(d);
}

function currentDayName() {
  return dayNameFromDate(new Date());
}

function currentMonthName() {
  return monthNameFromDate(new Date());
}

function currentWeekLabel() {
  return weekLabelFromDate(new Date());
}

function syncPeriodFromDocDate(saveNow = false) {
  const doc = document.getElementById('docDate');
  const picker = document.getElementById('docDatePicker');
  const d = parseStrictDMY(doc ? doc.value : '');

  const day = d ? dayNameFromDate(d) : '';
  const week = d ? weekLabelFromDate(d) : '';
  const month = d ? monthNameFromDate(d) : '';

  const dayEl = document.getElementById('dayField');
  const weekEl = document.getElementById('weekField');
  const monthEl = document.getElementById('monthField');
  if (dayEl) dayEl.value = day;
  if (weekEl) weekEl.value = week;
  if (monthEl) monthEl.value = month;

  const dt = document.getElementById('dayText');
  const wt = document.getElementById('weekText');
  const mt = document.getElementById('monthText');
  if (dt) dt.textContent = 'Day: ' + (day || '-');
  if (wt) wt.textContent = 'Week: ' + (week || '-');
  if (mt) mt.textContent = 'Month: ' + (month || '-');

  if (picker) {
    picker.value = d ? dateToISO(d) : '';
  }

  if (saveNow) {
    saveDraft();
  }
}

function setDocDateObject(d) {
  const doc = document.getElementById('docDate');
  if (!doc) {
    return;
  }
  doc.value = dateToDMY(d);
  doc.classList.remove('is-invalid');
  syncPeriodFromDocDate(true);
}

function moveReceiptDate(days = 0, months = 0) {
  const doc = document.getElementById('docDate');
  if (!doc) {
    return;
  }
  const d = parseStrictDMY(doc.value) || new Date();
  if (months) {
    const keepWeek = monthWeekNumber(d);
    d.setMonth(d.getMonth() + months, 1);
    d.setDate(weekStartDay(d.getFullYear(), d.getMonth(), keepWeek));
  }
  if (days) {
    d.setDate(d.getDate() + days);
  }
  setDocDateObject(d);
}

function moveReceiptWeek(step) {
  const doc = document.getElementById('docDate');
  if (!doc) {
    return;
  }
  const d = parseStrictDMY(doc.value) || new Date();
  let week = monthWeekNumber(d) + step;
  if (week < 1) {
    d.setMonth(d.getMonth() - 1, 1);
    week = 4;
  }
  if (week > 4) {
    d.setMonth(d.getMonth() + 1, 1);
    week = 1;
  }
  d.setDate(weekStartDay(d.getFullYear(), d.getMonth(), week));
  setDocDateObject(d);
}

function applyDefaultPeriodFields() {
  syncPeriodFromDocDate(false);
}

function formatDateValue(v) {
  const digits = String(v || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + '/' + digits.slice(2);
  return digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
}

function placeDateCaret(input, digitsBefore) {
  let pos = input.value.length;
  let seen = 0;
  for (let i = 0; i < input.value.length; i++) {
    if (/\d/.test(input.value[i])) {
      seen++;
    }
    if (seen >= digitsBefore) {
      pos = i + 1;
      break;
    }
  }
  try {
    input.setSelectionRange(pos, pos);
  } catch (e) {}
}

function autoSlashDate(input) {
  const before = input.value;
  const start = input.selectionStart || before.length;
  const digitsBefore = before.slice(0, start).replace(/\D/g, '').length;
  input.value = formatDateValue(before);
  placeDateCaret(input, digitsBefore);
}

function fixDateOnBlur(input) {
  const digits = String(input.value || '').replace(/\D/g, '');
  if (!digits) {
    input.value = '';
    return;
  }
  input.value = formatDateValue(digits);
}

/* =========================
   DEVICE / STATUS / TOAST
========================= */

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/.test(navigator.userAgent);
const isMobile = () => isIOS() || isAndroid();

function setStatus(msg, cls = '') {
  if (statusTxt) statusTxt.textContent = msg;
  if (statusDot) statusDot.className = 'status-dot' + (cls ? ' ' + cls : '');
}

let _tt;
function showToast(msg, cls = '', action = null) {
  const el = document.getElementById('toast');
  if (!el) return;

  el.replaceChildren();
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);

  if (action && typeof action.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = action.label || 'Undo';
    btn.addEventListener('click', () => {
      el.className = '';
      clearTimeout(_tt);
      action.onClick();
    });
    el.appendChild(btn);
  }

  el.className = 'show' + (cls ? ' ' + cls : '');
  clearTimeout(_tt);
  _tt = setTimeout(() => {
    el.className = '';
  }, action ? 5200 : 2800);
}

/* =========================
   MATERIAL MEMORY & SUGGESTIONS
========================= */

function loadSavedMaterials() {
  try {
    const raw = localStorage.getItem(MATERIALS_KEY);
    if (!raw) return [...DEFAULT_MATERIALS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_MATERIALS];
    return parsed
      .filter((x) => x && typeof x.material === 'string' && x.material.trim())
      .slice(0, 120);
  } catch {
    return [...DEFAULT_MATERIALS];
  }
}

function renderMaterialDatalist() {
  const dl = document.getElementById('materialSuggestions');
  if (!dl) return;
  const list = loadSavedMaterials();
  dl.replaceChildren();
  list.forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.material;
    if (item.price) {
      opt.label = `${item.material} (Last: ₹${item.price})`;
    }
    dl.appendChild(opt);
  });
}

function rememberMaterialsFromRows() {
  const rows = readRows(false);
  const current = loadSavedMaterials();
  const map = new Map();
  current.forEach((item) => {
    map.set(item.material.trim().toLowerCase(), {
      material: item.material.trim(),
      price: item.price || ''
    });
  });

  let changed = false;
  rows.forEach((r) => {
    const name = r.material.trim();
    if (!name) return;
    const key = name.toLowerCase();
    const prev = map.get(key);
    const price = r.price && Number(r.price) > 0 ? r.price : (prev?.price || '');
    if (!prev || prev.material !== name || prev.price !== price) {
      map.set(key, { material: name, price });
      changed = true;
    }
  });

  if (changed) {
    try {
      const merged = [...map.values()].slice(-120);
      localStorage.setItem(MATERIALS_KEY, JSON.stringify(merged));
      renderMaterialDatalist();
    } catch {}
  }
}

function findSavedMaterialPrice(materialName) {
  const key = String(materialName || '').trim().toLowerCase();
  if (!key) return '';
  const match = loadSavedMaterials().find(
    (item) => item.material.trim().toLowerCase() === key
  );
  return match?.price || '';
}

/* =========================
   ROWS & TOTALS
========================= */

function normalizeRow(d = {}) {
  return {
    id: String(d.id || createRowId()),
    date: String(d.date ?? '').slice(0, 10),
    material: String(d.material ?? '').slice(0, 120),
    qty: String(d.qty ?? '').slice(0, 24),
    price: String(d.price ?? '').slice(0, 24)
  };
}

function makeRow(d = {}) {
  const data = normalizeRow(d);
  const tr = document.createElement('tr');
  tr.dataset.rowId = data.id;

  tr.innerHTML = `
    <td class="sn">1</td>
    <td>
      <input
        type="text"
        class="rdate"
        placeholder="DD/MM/YYYY"
        value="${esc(formatDateValue(data.date))}"
        inputmode="numeric"
        maxlength="10"
        autocomplete="off"
        aria-label="Row date"
      >
    </td>
    <td>
      <input
        type="text"
        class="rmat"
        maxlength="120"
        list="materialSuggestions"
        placeholder="Material name"
        value="${esc(data.material)}"
        autocomplete="off"
        aria-label="Material name"
      >
    </td>
    <td>
      <input
        type="number"
        class="rqty"
        min="0"
        max="1000000000"
        step="0.01"
        placeholder="0"
        value="${esc(data.qty)}"
        inputmode="decimal"
        aria-label="Quantity"
      >
    </td>
    <td>
      <input
        type="number"
        class="rprice"
        min="0"
        max="1000000000"
        step="0.01"
        placeholder="0.00"
        value="${esc(data.price)}"
        inputmode="decimal"
        aria-label="Price in rupees"
      >
    </td>
    <td class="rtotal empty">—</td>
    <td class="rdel">
      <button
        class="dbtn"
        type="button"
        aria-label="Delete row"
        title="Delete row"
      >×</button>
    </td>
  `;
  return tr;
}

function addRow(d = {}, atIndex = null) {
  const r = makeRow(d);
  if (typeof atIndex === 'number' && atIndex >= 0 && atIndex < tbody.rows.length) {
    tbody.insertBefore(r, tbody.rows[atIndex]);
  } else {
    tbody.appendChild(r);
  }
  renumber();
  bindRow(r);
  return r;
}

function setRowValues(row, data) {
  const norm = normalizeRow(data);
  row.dataset.rowId = norm.id;
  const rdate = row.querySelector('.rdate');
  const rmat = row.querySelector('.rmat');
  const rqty = row.querySelector('.rqty');
  const rprice = row.querySelector('.rprice');
  if (rdate) rdate.value = formatDateValue(norm.date);
  if (rmat) rmat.value = norm.material;
  if (rqty) rqty.value = norm.qty;
  if (rprice) rprice.value = norm.price;
}

function isRowBlank(row) {
  const date = row.querySelector('.rdate')?.value.trim() || '';
  const mat = row.querySelector('.rmat')?.value.trim() || '';
  const qty = row.querySelector('.rqty')?.value.trim() || '';
  const price = row.querySelector('.rprice')?.value.trim() || '';
  return !date && !mat && !qty && !price;
}

function renumber() {
  [...tbody.rows].forEach((r, i) => {
    const sn = r.querySelector('.sn');
    if (sn) sn.textContent = i + 1;
  });
}

function amountToWordsText(amount) {
  const whole = Math.floor(amount);
  const paise = Math.round((amount - whole) * 100);
  if (whole === 0 && paise === 0) return '';
  let str = '';
  if (whole > 0) {
    str += `${toWords(whole)} Rupees`;
  }
  if (paise > 0) {
    str += (str ? ' and ' : '') + `${toWords(paise)} Paise`;
  }
  return str + ' Only';
}

function updateTotals() {
  let grand = 0;
  let qtyGrand = 0;
  let itemCount = 0;

  [...tbody.rows].forEach((row) => {
    const dateVal = row.querySelector('.rdate')?.value.trim() || '';
    const matVal = row.querySelector('.rmat')?.value.trim() || '';
    const qtyRaw = row.querySelector('.rqty')?.value.trim() || '';
    const priceRaw = row.querySelector('.rprice')?.value.trim() || '';

    if (dateVal || matVal || qtyRaw || priceRaw) {
      itemCount++;
    }

    const q = parseFloat(qtyRaw) || 0;
    const p = parseFloat(priceRaw) || 0;
    qtyGrand += q;

    const total = q * p;
    const cel = row.querySelector('.rtotal');
    if (!cel) return;

    if (qtyRaw !== '' && priceRaw !== '' && Number.isFinite(total) && total >= 0) {
      cel.textContent = money(total);
      cel.className = 'rtotal';
      grand += total;
    } else {
      cel.textContent = '—';
      cel.className = 'rtotal empty';
    }
  });

  if (qtyTotalEl) qtyTotalEl.textContent = qtyText(qtyGrand);
  if (grandTotalEl) grandTotalEl.textContent = money(grand);

  const words = grand > 0 ? amountToWordsText(grand) : '';
  if (amountWordsEl) {
    amountWordsEl.textContent = words ? `Amount in Words: ${words}` : '';
  }
  if (wordsRowEl) {
    wordsRowEl.hidden = !words;
  }

  const statItems = document.getElementById('statItems');
  const statQty = document.getElementById('statQty');
  const statTotal = document.getElementById('statTotal');
  if (statItems) statItems.textContent = String(itemCount);
  if (statQty) statQty.textContent = qtyText(qtyGrand);
  if (statTotal) statTotal.textContent = money(grand);
}

/* =========================
   VALIDATION
========================= */

function clearInvalids() {
  document.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
}

function markInvalid(el, message) {
  if (el) {
    el.classList.add('is-invalid');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  return message;
}

function validateReceipt() {
  clearInvalids();

  const dateEl = document.getElementById('docDate');
  if (!dateEl) return 'Receipt date field is missing.';
  if (!dateEl.value.trim() || !validDMY(dateEl.value)) {
    return markInvalid(dateEl, 'Please enter a valid receipt date (DD/MM/YYYY).');
  }

  const allRows = [...tbody.rows];
  for (let i = 0; i < allRows.length; i++) {
    const row = allRows[i];
    const rDateEl = row.querySelector('.rdate');
    const rMatEl = row.querySelector('.rmat');
    const rQtyEl = row.querySelector('.rqty');
    const rPriceEl = row.querySelector('.rprice');

    const date = rDateEl?.value.trim() || '';
    const material = rMatEl?.value.trim() || '';
    const qty = rQtyEl?.value.trim() || '';
    const price = rPriceEl?.value.trim() || '';

    const partial = Boolean(date || material || qty || price);
    if (!partial) continue;

    if (date && !validDMY(date)) {
      return markInvalid(rDateEl, `Row ${i + 1}: use a valid date (DD/MM/YYYY).`);
    }
    if (!material && (qty !== '' || price !== '')) {
      return markInvalid(rMatEl, `Row ${i + 1}: enter a material name.`);
    }
    if (material.length > 120) {
      return markInvalid(rMatEl, `Row ${i + 1}: material name is too long.`);
    }

    const q = qty === '' ? 0 : Number(qty);
    if (!Number.isFinite(q) || q < 0 || q > 1e9) {
      return markInvalid(rQtyEl, `Row ${i + 1}: enter a valid quantity.`);
    }

    const p = price === '' ? 0 : Number(price);
    if (!Number.isFinite(p) || p < 0 || p > 1e9) {
      return markInvalid(rPriceEl, `Row ${i + 1}: enter a valid price.`);
    }
  }

  return '';
}

/* =========================
   ROW EVENTS
========================= */

function restoreDeletedRow(snapshot) {
  if (!snapshot) return;
  if (tbody.rows.length === 1 && isRowBlank(tbody.rows[0])) {
    setRowValues(tbody.rows[0], snapshot.data);
  } else {
    addRow(snapshot.data, snapshot.index);
  }
  updateTotals();
  saveDraft();
  showToast('↩️ Row restored', 'ok');
}

function bindRow(row) {
  row.querySelectorAll('input').forEach((inp) => {
    inp.addEventListener('input', () => {
      inp.classList.remove('is-invalid');
      if (inp.classList.contains('rdate')) {
        autoSlashDate(inp);
      }
      debouncedRefresh();
    });

    if (inp.classList.contains('rdate')) {
      inp.addEventListener('blur', () => {
        fixDateOnBlur(inp);
        debouncedSave();
      });
    }

    if (inp.classList.contains('rmat')) {
      inp.addEventListener('change', () => {
        const priceEl = row.querySelector('.rprice');
        if (priceEl && !priceEl.value.trim()) {
          const suggested = findSavedMaterialPrice(inp.value);
          if (suggested) {
            priceEl.value = suggested;
            updateTotals();
          }
        }
        rememberMaterialsFromRows();
      });
    }

    if (inp.classList.contains('rprice')) {
      inp.addEventListener('blur', rememberMaterialsFromRows);
    }

    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...document.querySelectorAll('#receiptTable tbody input')];
      const i = all.indexOf(inp);
      if (i < all.length - 1) {
        all[i + 1].focus();
      } else {
        const newRow = addRow();
        saveDraft();
        newRow.querySelector('.rdate')?.focus();
      }
    });
  });

  row.querySelector('.dbtn')?.addEventListener('click', () => {
    const idx = [...tbody.rows].indexOf(row);
    const rowNum = row.querySelector('.sn')?.textContent || String(idx + 1);
    const wasBlank = isRowBlank(row);
    const snapshotData = {
      id: row.dataset.rowId || createRowId(),
      date: row.querySelector('.rdate')?.value.trim() || '',
      material: row.querySelector('.rmat')?.value.trim() || '',
      qty: row.querySelector('.rqty')?.value.trim() || '',
      price: row.querySelector('.rprice')?.value.trim() || ''
    };

    if (tbody.rows.length === 1) {
      row.querySelectorAll('input').forEach((i) => {
        i.value = '';
        i.classList.remove('is-invalid');
      });
    } else {
      row.remove();
    }

    renumber();
    updateTotals();
    debouncedSave();

    if (wasBlank) {
      showToast(`Row ${rowNum} removed`, 'ok');
    } else {
      lastDeletedRow = { index: idx, data: snapshotData };
      showToast(`🗑️ Row ${rowNum} deleted`, 'ok', {
        label: 'Undo',
        onClick: () => restoreDeletedRow(lastDeletedRow)
      });
    }
  });
}

const debouncedRefresh = debounce(() => {
  updateTotals();
  debouncedSave();
}, 180);

/* =========================
   DATA READ / WRITE
========================= */

function readInfo() {
  syncPeriodFromDocDate(false);
  const o = {};
  document.querySelectorAll('[data-key]').forEach((el) => {
    o[el.dataset.key] = el.value;
  });
  return o;
}

function writeInfo(d = {}) {
  document.querySelectorAll('[data-key]').forEach((el) => {
    if (d[el.dataset.key] !== undefined) {
      el.value = el.id === 'docDate'
        ? formatDateValue(d[el.dataset.key])
        : String(d[el.dataset.key] ?? '');
    }
  });
}

function readRows(all = true) {
  return [...tbody.rows]
    .map((r) => ({
      id: r.dataset.rowId || createRowId(),
      date: r.querySelector('.rdate')?.value.trim() || '',
      material: r.querySelector('.rmat')?.value.trim() || '',
      qty: r.querySelector('.rqty')?.value.trim() || '',
      price: r.querySelector('.rprice')?.value.trim() || ''
    }))
    .filter((r) => all || r.date || r.material || r.qty || r.price);
}

/* =========================
   STORAGE & DRAFT
========================= */

function saveDraft() {
  try {
    setStatus('Saving…', 'saving');
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        version: BACKUP_VERSION,
        info: readInfo(),
        rows: readRows(true),
        ts: Date.now()
      })
    );
    setStatus(
      'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      'saved'
    );
  } catch (e) {
    console.error(e);
    setStatus('Save failed');
    showToast('Could not save the receipt in this browser.', 'err');
  }
}

const debouncedSave = debounce(saveDraft, 450);

function parseStoredData(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function migrateRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => normalizeRow(r));
}

function loadDraft() {
  try {
    let raw = localStorage.getItem(DRAFT_KEY);
    let migrated = false;

    if (!raw) {
      raw = localStorage.getItem(LEGACY_DRAFT_KEY);
      migrated = Boolean(raw);
    }
    if (!raw) return false;

    const d = parseStoredData(raw);
    if (!d || typeof d !== 'object') return false;

    if (d.info) {
      writeInfo(d.info);
    }

    tbody.innerHTML = '';
    const rows = migrateRows(d.rows);
    if (rows.length) {
      rows.forEach((r) => addRow(r));
    }
    while (tbody.rows.length < MIN_ROWS) {
      addRow();
    }

    updateTotals();

    if (migrated) {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          version: BACKUP_VERSION,
          info: readInfo(),
          rows: readRows(true),
          ts: Date.now()
        })
      );
    }

    setStatus(migrated ? 'Old draft migrated' : 'Draft restored', 'saved');
    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

/* =========================
   SAVED RECEIPTS HISTORY
========================= */

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistHistory(list) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 100)));
  updateHistoryBadge();
}

function updateHistoryBadge() {
  const badge = document.getElementById('historyCount');
  if (!badge) return;
  const count = loadHistory().length;
  badge.textContent = String(count);
  badge.hidden = count === 0;
}

function computeTotalsSnapshot(rows) {
  let qtyTotal = 0;
  let grandTotal = 0;
  rows.forEach((r) => {
    const q = parseFloat(r.qty) || 0;
    const p = parseFloat(r.price) || 0;
    qtyTotal += q;
    grandTotal += q * p;
  });
  return { qtyTotal, grandTotal };
}

function saveCurrentToHistory() {
  const err = validateReceipt();
  if (err) {
    showToast(err, 'err');
    return false;
  }
  const rows = readRows(false);
  if (!rows.length) {
    showToast('Add at least one material entry before saving to history.', 'err');
    return false;
  }

  rememberMaterialsFromRows();
  const info = readInfo();
  const { qtyTotal, grandTotal } = computeTotalsSnapshot(rows);

  const entry = {
    id: createRowId(),
    savedAt: new Date().toISOString(),
    info,
    rows,
    qtyTotal,
    grandTotal
  };

  const list = loadHistory();
  list.unshift(entry);
  persistHistory(list);
  renderHistoryList();
  showToast('✅ Receipt saved to history', 'ok');
  return true;
}

function loadHistoryEntry(entry, asDuplicate = false) {
  if (!entry || typeof entry !== 'object') return;
  writeInfo(entry.info || {});
  if (asDuplicate) {
    const docDate = document.getElementById('docDate');
    const voucherEl = document.getElementById('voucherNo');
    if (docDate) docDate.value = todayStr();
    if (voucherEl && voucherEl.value) {
      voucherEl.value = incrementVoucherNumber(voucherEl.value);
    }
  }
  tbody.innerHTML = '';
  (entry.rows || []).forEach((r) => {
    const copy = normalizeRow(r);
    if (asDuplicate) copy.id = createRowId();
    addRow(copy);
  });
  while (tbody.rows.length < MIN_ROWS) {
    addRow();
  }
  syncPeriodFromDocDate(false);
  updateTotals();
  saveDraft();
  closeHistoryModal();
  showToast(asDuplicate ? '📋 Receipt duplicated for editing' : '📂 Receipt loaded from history', 'ok');
}

function renderHistoryList() {
  const listEl = document.getElementById('historyList');
  if (!listEl) return;

  const query = (document.getElementById('historySearch')?.value || '').trim().toLowerCase();
  const entries = loadHistory().filter((item) => {
    if (!query) return true;
    const hay = [
      item.info?.voucherNo,
      item.info?.docDate,
      item.info?.from,
      item.info?.to,
      item.info?.vehicleNo,
      item.info?.driverName,
      ...(item.rows || []).map((r) => r.material)
    ].join(' ').toLowerCase();
    return hay.includes(query);
  });

  listEl.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = query
      ? 'No saved receipts match your search.'
      : 'No receipts saved in history yet. Click "Save Current" to archive this receipt.';
    listEl.appendChild(empty);
    return;
  }

  entries.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'history-item';

    const meta = document.createElement('div');
    meta.className = 'history-meta';

    const title = document.createElement('strong');
    const vNo = item.info?.voucherNo ? `Voucher ${item.info.voucherNo}` : 'No Voucher';
    const dStr = item.info?.docDate || 'No Date';
    title.textContent = `${vNo} • ${dStr} • ${money(item.grandTotal)}`;

    const sub = document.createElement('span');
    const route = [item.info?.from || '—', item.info?.to || '—'].join(' → ');
    const count = (item.rows || []).length;
    sub.textContent = `${route} • ${count} item(s) • Qty ${qtyText(item.qtyTotal)}`;

    meta.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'history-actions';

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'blue';
    loadBtn.textContent = 'Load';
    loadBtn.addEventListener('click', () => loadHistoryEntry(item, false));

    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'teal';
    dupBtn.textContent = 'Duplicate';
    dupBtn.addEventListener('click', () => loadHistoryEntry(item, true));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'gray';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      if (!confirm('Delete this saved receipt from history?')) return;
      const updated = loadHistory().filter((x) => x.id !== item.id);
      persistHistory(updated);
      renderHistoryList();
      showToast('🗑️ Removed from history', 'ok');
    });

    actions.append(loadBtn, dupBtn, delBtn);
    card.append(meta, actions);
    listEl.appendChild(card);
  });
}

function openHistoryModal() {
  renderHistoryList();
  document.getElementById('historyModal')?.classList.add('show');
}

function closeHistoryModal() {
  document.getElementById('historyModal')?.classList.remove('show');
}

function incrementVoucherNumber(v) {
  const s = String(v || '').trim();
  const m = /^(.*?)(\d+)(\D*)$/.exec(s);
  if (!m) return s ? s + '-2' : 'V-001';
  const nextNum = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return m[1] + nextNum + m[3];
}

function resetReceiptFields(nextVoucher = '') {
  clearInvalids();
  localStorage.removeItem(DRAFT_KEY);

  writeInfo({
    from: '',
    to: '',
    docDate: todayStr(),
    day: currentDayName(),
    week: currentWeekLabel(),
    month: currentMonthName(),
    place1: 'Kendaigoundanur',
    place2: 'Sullerumbu',
    place3: 'Dindigul, Tamilnadu 624710',
    cell1: '7904689983',
    cell2: '6369477188',
    voucherNo: nextVoucher,
    vehicleNo: '',
    driverName: '',
    notes: ''
  });

  tbody.innerHTML = '';
  for (let i = 0; i < MIN_ROWS; i++) {
    addRow();
  }
  syncPeriodFromDocDate(false);
  updateTotals();
  saveDraft();
}

/* =========================
   QUICK TABLE ACTIONS
========================= */

document.getElementById('addRowBtn')?.addEventListener('click', () => {
  addRow();
  saveDraft();
  showToast('✅ New row added', 'ok');
  if (isMobile()) {
    setTimeout(() => {
      tbody.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  }
});

document.getElementById('fillDatesBtn')?.addEventListener('click', () => {
  const docVal = document.getElementById('docDate')?.value.trim() || '';
  const targetDate = validDMY(docVal) ? docVal : todayStr();
  let updated = 0;

  [...tbody.rows].forEach((row) => {
    const rdate = row.querySelector('.rdate');
    const hasContent = !isRowBlank(row);
    if (hasContent && rdate && !rdate.value.trim()) {
      rdate.value = targetDate;
      updated++;
    }
  });

  if (!updated) {
    showToast('No filled rows had a blank date.', 'err');
    return;
  }
  updateTotals();
  saveDraft();
  showToast(`📅 Filled date (${targetDate}) on ${updated} row(s)`, 'ok');
});

document.getElementById('duplicateLastRowBtn')?.addEventListener('click', () => {
  const nonEmpty = readRows(false);
  if (!nonEmpty.length) {
    showToast('Enter at least one item before duplicating.', 'err');
    return;
  }
  const last = { ...nonEmpty[nonEmpty.length - 1], id: createRowId() };
  const blankRow = [...tbody.rows].find((r) => isRowBlank(r));
  if (blankRow) {
    setRowValues(blankRow, last);
    blankRow.querySelector('.rmat')?.focus();
  } else {
    const added = addRow(last);
    added.querySelector('.rmat')?.focus();
  }
  updateTotals();
  saveDraft();
  showToast('📋 Last entry duplicated', 'ok');
});

document.getElementById('trimEmptyRowsBtn')?.addEventListener('click', () => {
  const blankRows = [...tbody.rows].filter((r) => isRowBlank(r));
  if (!blankRows.length) {
    showToast('No blank rows to trim.', 'ok');
    return;
  }
  const nonEmptyCount = tbody.rows.length - blankRows.length;
  const keepOneBlank = nonEmptyCount === 0 ? 1 : 0;
  let removed = 0;
  for (let i = blankRows.length - 1; i >= keepOneBlank; i--) {
    blankRows[i].remove();
    removed++;
  }
  if (!removed) {
    showToast('Kept 1 empty row ready for entry.', 'ok');
    return;
  }
  renumber();
  updateTotals();
  saveDraft();
  showToast(`🧹 Removed ${removed} blank row(s)`, 'ok');
});

document.getElementById('clearBtn')?.addEventListener('click', () => {
  if (!confirm('Clear all receipt data? This action cannot be undone.')) {
    return;
  }
  resetReceiptFields('');
  showToast('✅ Receipt cleared', 'ok');
});

document.getElementById('newReceiptBtn')?.addEventListener('click', () => {
  const filled = readRows(false);
  const curVoucher = document.getElementById('voucherNo')?.value.trim() || '';
  if (filled.length) {
    if (!confirm('Start a new receipt? Current entries will be saved to History first if valid, or cleared.')) {
      return;
    }
    if (!validateReceipt()) {
      saveCurrentToHistory();
    }
  }
  const nextVoucher = curVoucher ? incrementVoucherNumber(curVoucher) : 'V-001';
  resetReceiptFields(nextVoucher);
  showToast(`📄 New receipt started (${nextVoucher})`, 'ok');
});

/* =========================
   EXTERNAL SCRIPT LOADER
========================= */

function loadScriptOnce(src, key, globalName) {
  if (globalName && window[globalName]) {
    return Promise.resolve();
  }
  if (scriptLoadCache.has(key)) {
    return scriptLoadCache.get(key);
  }

  const p = new Promise((resolve, reject) => {
    let existing = document.querySelector(`script[data-lib="${key}"]`);
    if (existing && existing.dataset.failed === '1') {
      existing.remove();
      existing = null;
    }

    if (existing) {
      if (globalName && window[globalName]) {
        resolve();
        return;
      }
      const onLoad = () => {
        existing.dataset.loaded = '1';
        resolve();
      };
      const onError = () => {
        existing.dataset.failed = '1';
        scriptLoadCache.delete(key);
        reject(new Error(key + ' library load failed'));
      };
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onError, { once: true });
      return;
    }

    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.defer = true;
    s.dataset.lib = key;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => {
      s.dataset.failed = '1';
      scriptLoadCache.delete(key);
      reject(new Error(key + ' library load failed'));
    };
    document.head.appendChild(s);
  });

  scriptLoadCache.set(key, p);
  return p;
}

function loadExternalScript(src) {
  return loadScriptOnce(src, 'tesseract', 'Tesseract');
}

/* =========================
   OCR PREPROCESSING & PARSING
========================= */

function setOcrProgress(visible, percent = 0, label = 'Preparing…') {
  const wrap = document.getElementById('ocrProgressWrap');
  const bar = document.getElementById('ocrProgressBar');
  const txt = document.getElementById('ocrProgressText');
  if (!wrap) return;
  wrap.hidden = !visible;
  if (bar) bar.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  if (txt) txt.textContent = label;
}

async function preprocessImageForOcr(file) {
  const enhance = document.getElementById('ocrEnhanceToggle')?.checked ?? true;
  if (!enhance) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const minTargetWidth = 1400;
        const maxTargetWidth = 2200;
        let scale = 1;
        if (img.width < minTargetWidth) {
          scale = Math.min(2.5, minTargetWidth / Math.max(1, img.width));
        } else if (img.width > maxTargetWidth) {
          scale = maxTargetWidth / img.width;
        }

        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;

        // Grayscale + gentle contrast stretch
        let minL = 255;
        let maxL = 0;
        const lum = new Uint8Array(w * h);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
          const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
          lum[p] = y;
          if (y < minL) minL = y;
          if (y > maxL) maxL = y;
        }

        const range = Math.max(1, maxL - minL);
        for (let i = 0, p = 0; i < d.length; i += 4, p++) {
          let v = ((lum[p] - minL) * 255) / range;
          // Mild S-curve contrast boost
          v = v < 128 ? (v * v) / 128 : 255 - ((255 - v) * (255 - v)) / 128;
          const c = Math.max(0, Math.min(255, Math.round(v)));
          d[i] = c;
          d[i + 1] = c;
          d[i + 2] = c;
        }

        ctx.putImageData(imgData, 0, 0);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            resolve(blob || file);
          },
          'image/png',
          0.95
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };

    img.src = url;
  });
}

function normalDateFromAny(s) {
  s = String(s || '').trim();

  let m =
    s.match(/^(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})$/) ||
    s.match(/^(\d{4})\s+(\d{1,2})\s+(\d{1,2})$/);
  if (m) {
    const cand = `${String(m[3]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}/${m[1]}`;
    if (validDMY(cand)) return cand;
  }

  m =
    s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})$/) ||
    s.match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2})$/) ||
    s.match(/^(\d{1,2})\s+(\d{1,2})\s+(\d{4})$/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    const cand = `${String(m[1]).padStart(2, '0')}/${String(m[2]).padStart(2, '0')}/${y}`;
    if (validDMY(cand)) return cand;
  }

  m = s.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (m) {
    const cand = `${m[1]}/${m[2]}/${m[3]}`;
    if (validDMY(cand)) return cand;
  }

  return '';
}

function findDateInLine(line) {
  const patterns = [
    /\b(\d{4}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{1,2})\b/,
    /\b(\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{4})\b/,
    /\b(\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{2})\b/,
    /\b(\d{1,2}\s+\d{1,2}\s+\d{4})\b/,
    /\b(\d{8})\b/
  ];

  for (const re of patterns) {
    const m = line.match(re);
    if (m) {
      const parsed = normalDateFromAny(m[1]);
      if (parsed) {
        return {
          raw: m[1],
          date: parsed,
          index: m.index,
          length: m[1].length
        };
      }
    }
  }
  return null;
}

function hasTamilOrEnglish(s) {
  return /[A-Za-z\u0B80-\u0BFF]/.test(String(s || ''));
}

function cleanOcrLine(line) {
  return String(line || '')
    .replace(/[|]/g, ' ')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/[₹,]/g, ' ')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\b(?:Rs\.?|INR)\b/gi, ' ')
    .replace(/\/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMaterialName(s) {
  return String(s || '')
    .replace(/\b(no|date|material|qty|price|total|rs|grand|amount)\b/gi, ' ')
    .replace(/^[\s:;\-@x×]+|[\s:;\-@x×]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanNumber(s) {
  s = String(s || '').replace(/[^0-9.]/g, '');
  const first = s.indexOf('.');
  if (first >= 0) {
    s = s.slice(0, first + 1) + s.slice(first + 1).replace(/\./g, '');
  }
  return s;
}

function parseOneOcrLine(line, defaultDate = '') {
  line = cleanOcrLine(line);
  if (!line) return null;

  const low = line.toLowerCase();
  if (
    /grand\s*total|qty\s*total|quantity\s*total|amount\s*in\s*words|prepared\s*by|checked\s*by|authorised|authorized|thank|business|sawdamman|sawdaman|sawdammal/
      .test(low)
  ) {
    return null;
  }

  if (
    /^(no\s+)?date\s+material|material\s+qty|qty\s+price|cell\s*no|from\s*:|to\s*:|place\s*:|voucher|vehicle|driver|receipt$/
      .test(low)
  ) {
    return null;
  }

  const dm = findDateInLine(line);
  const date = dm ? dm.date : defaultDate;

  let tail = dm ? line.slice(dm.index + dm.length).trim() : line;
  tail = tail.replace(/^\s*\d{1,3}[.)]?\s+/, '');
  tail = tail.replace(/\b(total|price|qty|date|material|no|amount|rs)\b/gi, ' ');
  tail = tail.replace(/\s+/g, ' ').trim();

  const nums = [...tail.matchAll(/\b\d+(?:\.\d+)?\b/g)]
    .map((m) => ({
      raw: m[0],
      index: m.index,
      value: cleanNumber(m[0]),
      num: parseFloat(cleanNumber(m[0]))
    }))
    .filter((n) => n.value && Number.isFinite(n.num));

  if (nums.length < 2) return null;

  let qtyM;
  let priceM;
  let totalM = null;

  if (nums.length >= 3) {
    // Prefer triplet (qty, price, total) where qty * price matches total
    let matched = null;
    for (let i = nums.length - 3; i >= 0; i--) {
      const q = nums[i];
      const p = nums[i + 1];
      const tot = nums[i + 2];
      const product = q.num * p.num;
      if (tot.num > 0 && Math.abs(product - tot.num) <= Math.max(1, tot.num * 0.03)) {
        matched = { q, p, tot };
        break;
      }
    }
    if (matched) {
      qtyM = matched.q;
      priceM = matched.p;
      totalM = matched.tot;
    } else {
      qtyM = nums[nums.length - 3];
      priceM = nums[nums.length - 2];
      totalM = nums[nums.length - 1];
    }
  } else {
    qtyM = nums[nums.length - 2];
    priceM = nums[nums.length - 1];
  }

  let material = cleanMaterialName(tail.slice(0, qtyM.index));
  material = material.replace(/^\d{1,3}[.)]?\s+/, '').trim();

  if (!material || !hasTamilOrEnglish(material)) {
    return null;
  }

  return {
    id: createRowId(),
    date,
    material,
    qty: qtyM.value,
    price: priceM.value,
    total: totalM ? totalM.value : ''
  };
}

function linesFromTesseractResult(result) {
  const out = [];
  const data = result && result.data ? result.data : {};

  if (Array.isArray(data.lines) && data.lines.length) {
    data.lines.forEach((l) => {
      if (l && l.text) out.push(cleanOcrLine(l.text));
    });
  }
  if (!out.length && data.text) {
    data.text
      .split(/\n+/)
      .map(cleanOcrLine)
      .filter(Boolean)
      .forEach((l) => out.push(l));
  }
  return out;
}

function median(nums) {
  nums = nums.filter(Number.isFinite).sort((a, b) => a - b);
  if (!nums.length) return 16;
  const m = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[m] : (nums[m - 1] + nums[m]) / 2;
}

function normalizedWords(result) {
  return (result?.data?.words || [])
    .filter((w) => w && w.text && cleanOcrLine(w.text))
    .map((w) => ({
      text: cleanOcrLine(w.text),
      x0: w.bbox?.x0 ?? 0,
      x1: w.bbox?.x1 ?? 0,
      y0: w.bbox?.y0 ?? 0,
      y1: w.bbox?.y1 ?? 0
    }))
    .filter((w) => w.text && w.y1 >= w.y0 && w.x1 >= w.x0);
}

function rowsFromWords(result, defaultDate = '') {
  const words = normalizedWords(result);
  if (!words.length) return [];

  const h = median(words.map((w) => w.y1 - w.y0));
  const threshold = Math.max(16, h * 1.15);

  words.sort((a, b) => ((a.y0 + a.y1) / 2) - ((b.y0 + b.y1) / 2));

  const groups = [];
  for (const w of words) {
    const cy = (w.y0 + w.y1) / 2;
    let g = groups.find((grp) => Math.abs(grp.cy - cy) <= threshold);
    if (!g) {
      g = { cy, words: [] };
      groups.push(g);
    }
    g.words.push(w);
    g.cy = (g.cy * (g.words.length - 1) + cy) / g.words.length;
  }

  const parsed = [];
  for (const g of groups) {
    g.words.sort((a, b) => a.x0 - b.x0);
    const line = g.words.map((w) => w.text).join(' ');
    const row = parseOneOcrLine(line, defaultDate);
    if (row) parsed.push(row);
  }
  return parsed;
}

function updateOcrPreviewInfo() {
  const body = document.getElementById('ocrPreviewBody');
  const info = document.getElementById('ocrPreviewInfo');
  if (!body || !info) return;
  const count = body.rows.length;
  info.textContent = count
    ? `${count} row(s) ready. Review and edit before adding.`
    : 'No rows scanned';
}

function renderOcrPreview(rawText = '') {
  const body = document.getElementById('ocrPreviewBody');
  const box = document.getElementById('ocrPreviewBox');
  const rawDetails = document.getElementById('ocrRawDetails');
  const rawPre = document.getElementById('ocrRawText');
  if (!body || !box) return;

  body.innerHTML = '';

  pendingOcrRows.forEach((r, i) => {
    const tr = document.createElement('tr');
    const total = (parseFloat(r.qty) || 0) * (parseFloat(r.price) || 0);

    tr.innerHTML = `
      <td class="ocr-sn">${i + 1}</td>
      <td>
        <input
          type="text"
          class="ocr-date"
          placeholder="DD/MM/YYYY"
          value="${esc(formatDateValue(r.date || ''))}"
          maxlength="10"
          inputmode="numeric"
          aria-label="OCR date"
        >
      </td>
      <td>
        <input
          type="text"
          class="ocr-material"
          list="materialSuggestions"
          value="${esc(r.material || '')}"
          maxlength="120"
          aria-label="OCR material"
        >
      </td>
      <td>
        <input
          type="number"
          class="ocr-qty"
          value="${esc(r.qty || '')}"
          min="0"
          step="0.01"
          aria-label="OCR quantity"
        >
      </td>
      <td>
        <input
          type="number"
          class="ocr-price"
          value="${esc(r.price || '')}"
          min="0"
          step="0.01"
          aria-label="OCR price"
        >
      </td>
      <td class="ocr-total-cell">${money(total)}</td>
      <td>
        <button type="button" class="ocr-del-btn" aria-label="Remove preview row" title="Remove row">×</button>
      </td>
    `;

    const qtyInp = tr.querySelector('.ocr-qty');
    const priceInp = tr.querySelector('.ocr-price');
    const dateInp = tr.querySelector('.ocr-date');
    const totalCel = tr.querySelector('.ocr-total-cell');

    const recalc = () => {
      const q = parseFloat(qtyInp?.value) || 0;
      const p = parseFloat(priceInp?.value) || 0;
      if (totalCel) totalCel.textContent = money(q * p);
    };

    qtyInp?.addEventListener('input', recalc);
    priceInp?.addEventListener('input', recalc);
    dateInp?.addEventListener('input', () => {
      dateInp.classList.remove('is-invalid');
      autoSlashDate(dateInp);
    });
    dateInp?.addEventListener('blur', () => fixDateOnBlur(dateInp));

    tr.querySelector('.ocr-del-btn')?.addEventListener('click', () => {
      tr.remove();
      [...body.rows].forEach((row, idx) => {
        const sn = row.querySelector('.ocr-sn');
        if (sn) sn.textContent = idx + 1;
      });
      updateOcrPreviewInfo();
      if (!body.rows.length && !rawText) {
        box.classList.remove('show');
      }
    });

    body.appendChild(tr);
  });

  if (rawPre && rawDetails) {
    if (rawText.trim()) {
      rawPre.textContent = rawText.trim();
      rawDetails.hidden = false;
    } else if (!rawPre.textContent) {
      rawDetails.hidden = true;
    }
  }

  updateOcrPreviewInfo();
  box.classList.toggle('show', pendingOcrRows.length > 0 || Boolean(rawText.trim()));
}

function readOcrPreviewRows() {
  const body = document.getElementById('ocrPreviewBody');
  if (!body) return [];

  return [...body.rows].map((row) => ({
    id: createRowId(),
    date: row.querySelector('.ocr-date')?.value.trim() || '',
    material: row.querySelector('.ocr-material')?.value.trim() || '',
    qty: row.querySelector('.ocr-qty')?.value.trim() || '',
    price: row.querySelector('.ocr-price')?.value.trim() || ''
  }));
}

function clearOcrPreview() {
  pendingOcrRows = [];
  const box = document.getElementById('ocrPreviewBox');
  const body = document.getElementById('ocrPreviewBody');
  const info = document.getElementById('ocrPreviewInfo');
  const thumb = document.getElementById('ocrPreviewThumb');
  const rawDetails = document.getElementById('ocrRawDetails');
  const rawPre = document.getElementById('ocrRawText');

  if (body) body.innerHTML = '';
  if (info) info.textContent = 'No rows scanned';
  if (rawPre) rawPre.textContent = '';
  if (rawDetails) {
    rawDetails.hidden = true;
    rawDetails.open = false;
  }
  if (thumb) {
    thumb.hidden = true;
    thumb.removeAttribute('src');
  }
  if (ocrThumbObjectUrl) {
    URL.revokeObjectURL(ocrThumbObjectUrl);
    ocrThumbObjectUrl = '';
  }
  box?.classList.remove('show');
}

async function runOCR(file) {
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast('Please select an image file.', 'err');
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    showToast('Image is too large. Please use an image below 12 MB.', 'err');
    return;
  }

  const langSelect = document.getElementById('ocrLangSelect');
  const language = langSelect?.value || 'eng';

  const thumb = document.getElementById('ocrPreviewThumb');
  if (ocrThumbObjectUrl) URL.revokeObjectURL(ocrThumbObjectUrl);
  ocrThumbObjectUrl = URL.createObjectURL(file);
  if (thumb) {
    thumb.src = ocrThumbObjectUrl;
    thumb.hidden = false;
  }

  try {
    setOcrProgress(true, 10, 'Loading scanner…');
    showToast('📷 Loading image scanner…');

    await loadExternalScript(
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
    );
    if (!window.Tesseract) {
      throw new Error('OCR library is unavailable.');
    }

    setStatus('Enhancing image…', 'saving');
    setOcrProgress(true, 20, 'Preparing image…');
    const processedInput = await preprocessImageForOcr(file);

    setStatus('Scanning image…', 'saving');
    const result = await Tesseract.recognize(processedInput, language, {
      logger: (message) => {
        if (message && typeof message.progress === 'number') {
          const percent = Math.round(message.progress * 100);
          setStatus(`Scanning ${percent}%…`, 'saving');
          setOcrProgress(true, Math.max(20, percent), `Scanning ${percent}%…`);
        }
      }
    });

    const doc = document.getElementById('docDate');
    const defaultDate = doc?.value && validDMY(doc.value) ? doc.value : '';

    let rows = rowsFromWords(result, defaultDate);
    if (!rows.length) {
      rows = linesFromTesseractResult(result)
        .map((line) => parseOneOcrLine(line, defaultDate))
        .filter(Boolean);
    }

    pendingOcrRows = rows;
    const rawText = result?.data?.text || '';
    renderOcrPreview(rawText);

    setOcrProgress(false);
    setStatus(
      pendingOcrRows.length ? `${pendingOcrRows.length} OCR row(s) found` : 'OCR complete',
      pendingOcrRows.length ? 'saved' : ''
    );

    if (pendingOcrRows.length) {
      showToast(`✅ Found ${pendingOcrRows.length} row(s). Review them below.`, 'ok');
    } else {
      showToast('No structured rows detected. Expand "View Raw Recognized Text" or add rows manually.', 'err');
    }
  } catch (err) {
    console.error(err);
    setOcrProgress(false);
    setStatus('OCR failed');
    showToast('Could not scan this image. Try a clearer image or check internet connectivity.', 'err');
  }
}

document.getElementById('imageBtn')?.addEventListener('click', () => {
  document.getElementById('imageInput')?.click();
});

document.getElementById('imageInput')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) runOCR(file);
  e.target.value = '';
});

document.getElementById('ocrAddRowPreviewBtn')?.addEventListener('click', () => {
  const docVal = document.getElementById('docDate')?.value.trim() || '';
  const defaultDate = validDMY(docVal) ? docVal : '';
  pendingOcrRows = readOcrPreviewRows();
  pendingOcrRows.push({
    id: createRowId(),
    date: defaultDate,
    material: '',
    qty: '',
    price: ''
  });
  const rawText = document.getElementById('ocrRawText')?.textContent || '';
  renderOcrPreview(rawText);
});

document.getElementById('ocrApplyBtn')?.addEventListener('click', () => {
  const rows = readOcrPreviewRows();
  if (!rows.length) {
    showToast('There are no OCR rows to add.', 'err');
    return;
  }

  const body = document.getElementById('ocrPreviewBody');
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.date && !validDMY(r.date)) {
      const inp = body?.rows[i]?.querySelector('.ocr-date');
      inp?.classList.add('is-invalid');
      inp?.focus();
      showToast(`OCR Row ${i + 1}: enter a valid date (DD/MM/YYYY) or leave blank.`, 'err');
      return;
    }
  }

  const validRows = rows.filter((r) => r.material.trim());
  if (!validRows.length) {
    showToast('Enter a material name on at least one preview row.', 'err');
    return;
  }

  let added = 0;
  validRows.forEach((row) => {
    const blankSlot = [...tbody.rows].find((tr) => isRowBlank(tr));
    if (blankSlot) {
      setRowValues(blankSlot, row);
    } else {
      addRow(row);
    }
    added++;
  });

  rememberMaterialsFromRows();
  updateTotals();
  saveDraft();
  clearOcrPreview();

  showToast(`✅ Added ${added} OCR row(s) to receipt`, 'ok');
});

document.getElementById('ocrClearBtn')?.addEventListener('click', clearOcrPreview);

// Drag-and-drop & paste support for OCR
(function bindOcrDropAndPaste() {
  const zone = document.getElementById('ocrDropZone');
  if (zone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
      });
    });
    zone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) runOCR(file);
    });
  }

  document.addEventListener('paste', (e) => {
    const items = [...(e.clipboardData?.items || [])];
    const imgItem = items.find((item) => item.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        runOCR(file);
      }
    }
  });
})();

/* =========================
   DATE CONTROLS
========================= */

document.getElementById('prevDayBtn')?.addEventListener('click', () => moveReceiptDate(-1, 0));
document.getElementById('nextDayBtn')?.addEventListener('click', () => moveReceiptDate(1, 0));
document.getElementById('todayDateBtn')?.addEventListener('click', () => setDocDateObject(new Date()));
document.getElementById('prevWeekBtn')?.addEventListener('click', () => moveReceiptWeek(-1));
document.getElementById('nextWeekBtn')?.addEventListener('click', () => moveReceiptWeek(1));
document.getElementById('prevMonthBtn')?.addEventListener('click', () => moveReceiptDate(0, -1));
document.getElementById('nextMonthBtn')?.addEventListener('click', () => moveReceiptDate(0, 1));

document.getElementById('datePickerBtn')?.addEventListener('click', () => {
  const picker = document.getElementById('docDatePicker');
  if (!picker) return;
  if (typeof picker.showPicker === 'function') {
    picker.showPicker();
  } else {
    picker.focus();
    picker.click();
  }
});

document.getElementById('docDatePicker')?.addEventListener('change', (e) => {
  const iso = e.target.value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return;
  setDocDateObject(new Date(+m[1], +m[2] - 1, +m[3]));
});

document.getElementById('docDate')?.addEventListener('input', (e) => {
  e.target.classList.remove('is-invalid');
  autoSlashDate(e.target);
  syncPeriodFromDocDate(false);
  debouncedSave();
});

document.getElementById('docDate')?.addEventListener('blur', (e) => {
  fixDateOnBlur(e.target);
  syncPeriodFromDocDate(true);
});

document.querySelectorAll('[data-key]').forEach((el) => {
  el.addEventListener('input', () => {
    el.classList.remove('is-invalid');
    debouncedSave();
  });
});

/* =========================
   PRINT & PDF TEMPLATE
========================= */

const PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 10mm;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  padding: 0;
  font-family: "Segoe UI", Arial, Helvetica, sans-serif;
  color: #111827;
  background: #ffffff;
}

.print-sheet {
  width: 100%;
  min-height: 262mm;
  display: flex;
  flex-direction: column;
  padding: 6mm;
  border: 1.5px solid #1f2937;
  background: #ffffff;
  color: #111827;
}

.print-sheet.is-continued .print-table tbody td {
  height: 38px;
  padding: 8px 7px;
}

.print-sheet.is-continued .print-bottom {
  padding-top: 10px;
}

.print-page-break {
  page-break-after: always;
  break-after: page;
  height: 0;
}

@media screen {
  .print-page-break {
    height: 14px;
  }
}

.print-header-box {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 2px solid #111827;
}

.print-title {
  font-size: 26px;
  font-weight: 900;
  letter-spacing: -0.4px;
  color: #0d2060;
  margin: 0 0 3px;
}

.print-subtitle {
  display: inline-block;
  padding: 3px 10px;
  background: #0d2060;
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 1.6px;
  text-transform: uppercase;
  border-radius: 4px;
}

.print-company-info {
  text-align: right;
  font-size: 11px;
  line-height: 1.45;
  color: #374151;
}

.print-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border: 1px solid #374151;
  margin-bottom: 8px;
  font-size: 12px;
}

.print-meta-block {
  padding: 8px 10px;
  line-height: 1.5;
}

.print-meta-block + .print-meta-block {
  border-left: 1px solid #374151;
}

.print-label {
  font-weight: 800;
  display: inline-block;
  min-width: 70px;
  color: #111827;
}

.print-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border: 1px solid #374151;
  margin-bottom: 10px;
  font-size: 11.5px;
  background: #f8fafc;
}

.print-grid div {
  padding: 6px 8px;
}

.print-grid div + div {
  border-left: 1px solid #374151;
}

.print-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-variant-numeric: tabular-nums;
}

.print-table th,
.print-table td {
  border: 1px solid #374151;
  padding: 6px 7px;
  font-size: 11.5px;
  vertical-align: middle;
  word-wrap: break-word;
}

.print-table th {
  background: #e5ecf6;
  color: #0d2060;
  font-weight: 900;
  text-align: center;
  text-transform: uppercase;
  font-size: 10.5px;
  letter-spacing: 0.4px;
}

.print-table tr {
  page-break-inside: avoid;
}

.print-table tbody tr:nth-child(even) {
  background: #f9fafb;
}

.print-table td:nth-child(1),
.print-table td:nth-child(2) {
  text-align: center;
}

.print-table td:nth-child(3) {
  text-align: left;
  font-weight: 600;
}

.print-table td:nth-child(4),
.print-table td:nth-child(5),
.print-table td:nth-child(6) {
  text-align: right;
}

.print-total-row td {
  font-weight: 900;
  background: #eef2f9;
  font-size: 12px;
}

.print-words-row td {
  background: #fffbeb;
  text-align: left !important;
  font-size: 11.5px;
}

.print-notes {
  margin-top: 8px;
  padding: 6px 9px;
  border: 1px dashed #6b7280;
  font-size: 11px;
  background: #fafafa;
}

.print-bottom {
  margin-top: auto;
  padding-top: 18px;
}

.print-signatures {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 20px;
  margin-top: 32px;
}

.print-signature {
  text-align: center;
  padding-top: 20px;
  border-top: 1px solid #374151;
  font-weight: 700;
  font-size: 11px;
  color: #1f2937;
}

.print-footer {
  margin-top: 12px;
  display: flex;
  justify-content: space-between;
  font-size: 9.5px;
  color: #6b7280;
  border-top: 1px solid #e5e7eb;
  padding-top: 6px;
}
`;

function buildPrintSheetPage({
  info,
  pageRows,
  startIndex,
  qtyGrand,
  grand,
  showTotals,
  pageNum,
  totalPages
}) {
  const tableRows = pageRows
    .map((r, i) => {
      const q = parseFloat(r.qty) || 0;
      const p = parseFloat(r.price) || 0;
      const total = q * p;
      return `
        <tr>
          <td>${startIndex + i + 1}</td>
          <td>${esc(r.date || info.docDate || '—')}</td>
          <td>${esc(r.material || '—')}</td>
          <td>${qtyText(q)}</td>
          <td>${money(p)}</td>
          <td>${money(total)}</td>
        </tr>
      `;
    })
    .join('');

  const periodTag = [info.day, info.week, info.month].filter(Boolean).join(' • ');
  const placeText = [info.place1, info.place2, info.place3].filter(Boolean).join(', ') || '—';
  const cellText = [info.cell1, info.cell2].filter(Boolean).join(' / ') || '—';
  const words = grand > 0 ? amountToWordsText(grand) : '';

  return `
    <div class="print-sheet${showTotals ? '' : ' is-continued'}">
      <div class="print-header-box">
        <div>
          <div class="print-title">Sri Sawdamman Infra</div>
          <div class="print-subtitle">Material Input Receipt</div>
        </div>
        <div class="print-company-info">
          <div><strong>Place:</strong> ${esc(placeText)}</div>
          <div><strong>Cell:</strong> ${esc(cellText)}</div>
        </div>
      </div>

      <div class="print-meta">
        <div class="print-meta-block">
          <div><span class="print-label">From:</span> ${esc(info.from || '—')}</div>
          <div><span class="print-label">To:</span> ${esc(info.to || '—')}</div>
        </div>
        <div class="print-meta-block">
          <div><span class="print-label">Date:</span> ${esc(info.docDate || '—')}</div>
          <div><span class="print-label">Period:</span> ${esc(periodTag || '—')}</div>
        </div>
      </div>

      <div class="print-grid">
        <div><strong>Voucher:</strong> ${esc(info.voucherNo || '—')}</div>
        <div><strong>Vehicle:</strong> ${esc(info.vehicleNo || '—')}</div>
        <div><strong>Driver:</strong> ${esc(info.driverName || '—')}</div>
        <div><strong>Items:</strong> ${esc(String(pageRows.length))}${totalPages > 1 ? ` (Pg ${pageNum}/${totalPages})` : ''}</div>
      </div>

      <table class="print-table">
        <thead>
          <tr>
            <th style="width:7%">NO</th>
            <th style="width:16%">DATE</th>
            <th style="width:35%">MATERIAL</th>
            <th style="width:12%">QTY</th>
            <th style="width:14%">PRICE ₹</th>
            <th style="width:16%">TOTAL ₹</th>
          </tr>
        </thead>
        <tbody>
          ${
            tableRows ||
            `<tr><td colspan="6" style="text-align:center;">No material entries</td></tr>`
          }
        </tbody>
        ${
          showTotals
            ? `
          <tfoot>
            <tr class="print-total-row">
              <td colspan="3" style="text-align:right;">Quantity Total</td>
              <td style="text-align:right;">${qtyText(qtyGrand)}</td>
              <td style="text-align:right;">Grand Total</td>
              <td style="text-align:right;">${money(grand)}</td>
            </tr>
            ${
              words
                ? `
              <tr class="print-words-row">
                <td colspan="6"><strong>Amount in Words:</strong> ${esc(words)}</td>
              </tr>
            `
                : ''
            }
          </tfoot>
        `
            : `
          <tfoot>
            <tr class="print-total-row">
              <td colspan="6" style="text-align:right;">Continued on page ${pageNum + 1}…</td>
            </tr>
          </tfoot>
        `
        }
      </table>

      ${
        showTotals && info.notes
          ? `<div class="print-notes"><strong>Remarks:</strong> ${esc(info.notes)}</div>`
          : ''
      }

      <div class="print-bottom">
        ${
          showTotals
            ? `
          <div class="print-signatures">
            <div class="print-signature">Prepared By</div>
            <div class="print-signature">Checked By</div>
            <div class="print-signature">Authorised Signatory</div>
          </div>
        `
            : ''
        }
        <div class="print-footer">
          <span>Sri Sawdamman Infra — Material Input Receipt</span>
          <span>Page ${pageNum} of ${totalPages}</span>
        </div>
      </div>
    </div>
  `;
}

function buildPrintPages() {
  updateTotals();
  const info = readInfo();
  const rows = readRows(false);
  const { qtyTotal, grandTotal } = computeTotalsSnapshot(rows);

  if (!rows.length) {
    return [
      buildPrintSheetPage({
        info,
        pageRows: [],
        startIndex: 0,
        qtyGrand: 0,
        grand: 0,
        showTotals: true,
        pageNum: 1,
        totalPages: 1
      })
    ];
  }

  const ROWS_PER_PAGE = 18;
  const chunks = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) {
    chunks.push(rows.slice(i, i + ROWS_PER_PAGE));
  }

  return chunks.map((pageRows, idx) =>
    buildPrintSheetPage({
      info,
      pageRows,
      startIndex: idx * ROWS_PER_PAGE,
      qtyGrand: qtyTotal,
      grand: grandTotal,
      showTotals: idx === chunks.length - 1,
      pageNum: idx + 1,
      totalPages: chunks.length
    })
  );
}

function buildPrintBody() {
  return buildPrintPages().join('<div class="print-page-break"></div>');
}

function receiptFileName(ext = 'pdf') {
  const voucher = document.getElementById('voucherNo')?.value.trim() || '';
  const date = document.getElementById('docDate')?.value.replace(/\//g, '-') || '';
  const safeVoucher = voucher.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '');
  return (
    'Sri_Sawdamman_Infra_Receipt' +
    (date ? '_' + date : '') +
    (safeVoucher ? '_' + safeVoucher : '') +
    '.' +
    ext
  );
}

function openA4Receipt() {
  const validationError = validateReceipt();
  if (validationError) {
    showToast(validationError, 'err');
    return;
  }

  const bodyHtml = buildPrintBody();
  if (printArea) {
    printArea.innerHTML = `<style>${PRINT_CSS}</style>${bodyHtml}`;
  }

  if (isMobile()) {
    showToast('🖨️ Opening mobile print sheet…', 'ok');
    setTimeout(() => window.print(), 120);
    return;
  }

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Sri Sawdamman Infra Receipt</title>
<style>${PRINT_CSS}</style>
</head>
<body>
${bodyHtml}
<script>
window.onload = function() {
  setTimeout(function() {
    window.print();
    setTimeout(function() {
      window.close();
    }, 500);
  }, 250);
};
<\/script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank', 'noopener,noreferrer');

  if (!win) {
    URL.revokeObjectURL(url);
    showToast('Popup blocked — printing directly from this page.', 'ok');
    setTimeout(() => window.print(), 120);
    return;
  }

  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast('🖨️ Print window opened', 'ok');
}

document.getElementById('printBtn')?.addEventListener('click', openA4Receipt);

/* =========================
   PREVIEW MODAL (#saveModal)
========================= */

function openSaveModalPreview() {
  const validationError = validateReceipt();
  if (validationError) {
    showToast(validationError, 'err');
    return;
  }

  const modal = document.getElementById('saveModal');
  const titleEl = document.getElementById('saveModalTitle');
  const textEl = document.getElementById('modalText');
  const stepsEl = document.getElementById('modalSteps');
  const wrapEl = document.getElementById('modalPreviewWrap');

  if (!modal || !wrapEl) return;

  if (titleEl) titleEl.textContent = 'A4 Receipt Preview';
  if (textEl) textEl.textContent = 'Verify the layout below before printing or downloading the PDF.';
  if (stepsEl) stepsEl.innerHTML = '';

  wrapEl.hidden = false;
  wrapEl.innerHTML = `<style>${PRINT_CSS.replace(/body\s*\{[^}]*\}/g, '')}</style>${buildPrintBody()}`;
  modal.classList.add('show');
}

function closeSaveModal() {
  document.getElementById('saveModal')?.classList.remove('show');
}

document.getElementById('previewBtn')?.addEventListener('click', openSaveModalPreview);
document.getElementById('modalOpenBtn')?.addEventListener('click', () => {
  closeSaveModal();
  openA4Receipt();
});
document.getElementById('modalPdfBtn')?.addEventListener('click', () => {
  closeSaveModal();
  downloadPDFDirect();
});
document.getElementById('modalCloseBtn')?.addEventListener('click', closeSaveModal);
document.getElementById('modalCloseXBtn')?.addEventListener('click', closeSaveModal);

/* =========================
   MULTI-PAGE PDF EXPORT
========================= */

async function ensurePdfLibraries() {
  if (!window.html2canvas) {
    await loadScriptOnce(
      'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
      'html2canvas',
      'html2canvas'
    );
  }
  if (!window.jspdf?.jsPDF) {
    await loadScriptOnce(
      'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
      'jspdf',
      'jspdf'
    );
  }
}

async function createPDFBlob() {
  await ensurePdfLibraries();
  if (!window.html2canvas || !window.jspdf?.jsPDF) {
    throw new Error('PDF libraries could not be loaded.');
  }

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pages = buildPrintPages();
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  for (let i = 0; i < pages.length; i++) {
    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = '-100000px';
    wrapper.style.top = '0';
    wrapper.style.width = '794px';
    wrapper.style.background = '#ffffff';
    wrapper.style.padding = '24px';
    wrapper.style.zIndex = '-1';
    wrapper.innerHTML = `<style>${PRINT_CSS}</style>${pages[i]}`;
    document.body.appendChild(wrapper);

    try {
      const canvas = await html2canvas(wrapper, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false
      });

      const imgData = canvas.toDataURL('image/png');
      let imgW = usableWidth;
      let imgH = (canvas.height * imgW) / canvas.width;
      if (imgH > usableHeight) {
        imgH = usableHeight;
        imgW = (canvas.width * imgH) / canvas.height;
      }

      if (i > 0) pdf.addPage();
      const xOffset = margin + (usableWidth - imgW) / 2;
      pdf.addImage(imgData, 'PNG', xOffset, margin, imgW, imgH);
    } finally {
      wrapper.remove();
    }
  }

  return pdf.output('blob');
}

function dlAnchorBlob(blob, fname) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fname;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 45000);
}

async function downloadPDFDirect() {
  const validationError = validateReceipt();
  if (validationError) {
    showToast(validationError, 'err');
    return;
  }

  const fname = receiptFileName('pdf');
  try {
    setStatus('PDF loading…', 'saving');
    showToast('📄 Creating PDF file…');
    const blob = await createPDFBlob();
    dlAnchorBlob(blob, fname);
    setStatus('PDF downloaded', 'saved');
    showToast('✅ PDF downloaded', 'ok');
  } catch (err) {
    console.error(err);
    setStatus('PDF fallback');
    showToast('Direct PDF failed. Opening print screen.', 'err');
    setTimeout(openA4Receipt, 500);
  }
}

document.getElementById('saveBtn')?.addEventListener('click', downloadPDFDirect);

/* =========================
   SHARE
========================= */

function buildShareText() {
  updateTotals();
  const info = readInfo();
  const rows = readRows(false);

  const lines = [
    'Sri Sawdamman Infra',
    'Material Input Receipt',
    '━━━━━━━━━━━━━━━━━━━━',
    `From: ${info.from || '—'}`,
    `To: ${info.to || '—'}`,
    `Date: ${info.docDate || '—'}`
  ];
  if (info.voucherNo) lines.push(`Voucher: ${info.voucherNo}`);
  if (info.vehicleNo) lines.push(`Vehicle: ${info.vehicleNo}`);
  if (info.driverName) lines.push(`Driver: ${info.driverName}`);

  lines.push(
    `Place: ${[info.place1, info.place2, info.place3].filter(Boolean).join(', ') || '—'}`,
    `Cell: ${[info.cell1, info.cell2].filter(Boolean).join(' / ') || '—'}`,
    '━━━━━━━━━━━━━━━━━━━━'
  );

  rows.forEach((r, i) => {
    const q = parseFloat(r.qty) || 0;
    const p = parseFloat(r.price) || 0;
    const total = q * p;
    lines.push(
      `${i + 1}. ${r.date || '-'} | ${r.material || '-'} | Qty:${r.qty || 0} | Price:${r.price || 0} | Total:${money(total)}`
    );
  });

  lines.push(
    '━━━━━━━━━━━━━━━━━━━━',
    `Qty Total: ${qtyTotalEl?.textContent || '0'}`,
    `Grand Total: ${grandTotalEl?.textContent || '₹ 0.00'}`
  );
  if (info.notes) lines.push(`Remarks: ${info.notes}`);

  return lines.join('\n');
}

document.getElementById('shareBtn')?.addEventListener('click', async () => {
  const validationError = validateReceipt();
  if (validationError) {
    showToast(validationError, 'err');
    return;
  }

  const text = buildShareText();
  try {
    if (navigator.share) {
      await navigator.share({
        title: 'Sri Sawdamman Infra Receipt',
        text
      });
      showToast('✅ Shared successfully', 'ok');
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      showToast('✅ Receipt copied to clipboard', 'ok');
      return;
    }
    alert(text);
  } catch (e) {
    if (e.name === 'AbortError') return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('✅ Receipt copied to clipboard', 'ok');
    } catch {
      alert(text);
    }
  }
});

/* =========================
   THEME
========================= */

function applyThemeState(light) {
  document.body.classList.toggle('light-mode', light);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', light ? '#eef3fa' : '#07101f');
  }

  const btn = document.getElementById('themeBtn');
  if (btn) {
    btn.textContent = light ? '🌙' : '☀️';
    btn.setAttribute('aria-pressed', String(light));
    btn.title = light ? 'Switch to dark mode' : 'Switch to light mode';
  }
}

function setupTheme() {
  let saved = localStorage.getItem(THEME_KEY);
  if (saved !== 'light' && saved !== 'dark') {
    saved = window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  applyThemeState(saved === 'light');
}

function toggleTheme() {
  const light = !document.body.classList.contains('light-mode');
  localStorage.setItem(THEME_KEY, light ? 'light' : 'dark');
  applyThemeState(light);
  showToast(`${light ? 'Light' : 'Dark'} mode enabled`, 'ok');
}

/* =========================
   BACKUP EXPORT / IMPORT
========================= */

function exportBackup() {
  try {
    const payload = {
      version: BACKUP_VERSION,
      app: 'Sri Sawdamman Infra',
      exportedAt: new Date().toISOString(),
      theme: document.body.classList.contains('light-mode') ? 'light' : 'dark',
      info: readInfo(),
      rows: readRows(false),
      history: loadHistory(),
      materials: loadSavedMaterials()
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    dlAnchorBlob(
      blob,
      `Sri_Sawdamman_Infra_Backup_${new Date().toISOString().slice(0, 10)}.json`
    );
    showToast('✅ Backup exported', 'ok');
  } catch (err) {
    console.error(err);
    showToast('Backup export failed', 'err');
  }
}

function importBackupText(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    return 'The selected backup is not valid JSON.';
  }

  if (
    !d ||
    typeof d !== 'object' ||
    !Array.isArray(d.rows) ||
    !d.info ||
    typeof d.info !== 'object'
  ) {
    return 'This backup is not a valid Sri Sawdamman Infra file.';
  }
  if (d.rows.length > 1000) {
    return 'Backup contains too many rows.';
  }

  const cleanRows = d.rows
    .filter((r) => r && typeof r === 'object')
    .map((r) => normalizeRow(r));

  writeInfo(d.info);
  tbody.innerHTML = '';
  cleanRows.forEach((r) => addRow(r));
  while (tbody.rows.length < MIN_ROWS) {
    addRow();
  }

  if (Array.isArray(d.history)) {
    persistHistory(d.history.filter((h) => h && typeof h === 'object' && h.info && Array.isArray(h.rows)));
  }
  if (Array.isArray(d.materials)) {
    try {
      localStorage.setItem(MATERIALS_KEY, JSON.stringify(d.materials.slice(0, 120)));
      renderMaterialDatalist();
    } catch {}
  }

  if (d.theme === 'light' || d.theme === 'dark') {
    localStorage.setItem(THEME_KEY, d.theme);
    setupTheme();
  }

  syncPeriodFromDocDate(false);
  updateTotals();
  saveDraft();
  return '';
}

/* =========================
   APP TOOLS & MODALS
========================= */

function bindAppTools() {
  document.getElementById('themeBtn')?.addEventListener('click', toggleTheme);
  document.getElementById('exportBtn')?.addEventListener('click', exportBackup);
  document.getElementById('importBtn')?.addEventListener('click', () => {
    document.getElementById('importInput')?.click();
  });

  document.getElementById('importInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4 * 1024 * 1024) {
      showToast('Backup file is too large.', 'err');
      e.target.value = '';
      return;
    }

    try {
      const text = await file.text();
      if (!window.confirm('Restore this backup? Current receipt data will be replaced.')) {
        return;
      }
      const err = importBackupText(text);
      if (err) {
        showToast(err, 'err');
      } else {
        showToast('✅ Backup restored', 'ok');
      }
    } catch (err) {
      console.error(err);
      showToast('Could not read the backup file.', 'err');
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('saveDraftBtn')?.addEventListener('click', () => {
    rememberMaterialsFromRows();
    saveDraft();
    showToast('✅ Draft saved', 'ok');
  });

  document.getElementById('saveHistoryBtn')?.addEventListener('click', saveCurrentToHistory);
  document.getElementById('historyBtn')?.addEventListener('click', openHistoryModal);
  document.getElementById('historySaveCurrentBtn')?.addEventListener('click', saveCurrentToHistory);
  document.getElementById('historyCloseBtn')?.addEventListener('click', closeHistoryModal);
  document.getElementById('historyCloseXBtn')?.addEventListener('click', closeHistoryModal);
  document.getElementById('historySearch')?.addEventListener('input', renderHistoryList);

  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.classList.remove('show');
      }
    });
  });
}

/* =========================
   KEYBOARD SHORTCUTS
========================= */

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;

  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (e.shiftKey) {
      rememberMaterialsFromRows();
      saveDraft();
      showToast('✅ Draft saved', 'ok');
    } else {
      downloadPDFDirect();
    }
  }

  if (mod && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    openA4Receipt();
  }

  if (mod && e.key === 'Enter') {
    e.preventDefault();
    document.getElementById('addRowBtn')?.click();
  }

  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.show').forEach((modal) => {
      modal.classList.remove('show');
    });
  }
});

/* =========================
   AMOUNT IN WORDS (INDIAN SYSTEM)
========================= */

function toWords(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (!n) return 'Zero';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];

  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function two(num) {
    return num < 20
      ? ones[num]
      : tens[Math.floor(num / 10)] + (num % 10 ? ' ' + ones[num % 10] : '');
  }

  function three(num) {
    let w = '';
    if (num >= 100) {
      w += ones[Math.floor(num / 100)] + ' Hundred';
      num %= 100;
      if (num) w += ' and ';
    }
    if (num) w += two(num);
    return w;
  }

  let w = '';
  const cr = Math.floor(n / 1e7);
  n %= 1e7;
  const la = Math.floor(n / 1e5);
  n %= 1e5;
  const th = Math.floor(n / 1e3);
  n %= 1e3;

  if (cr) w += (cr >= 1000 ? toWords(cr) : three(cr)) + ' Crore ';
  if (la) w += three(la) + ' Lakh ';
  if (th) w += three(th) + ' Thousand ';
  if (n) w += three(n);

  return w.trim();
}

/* =========================
   AUTO SAVE & LIFECYCLE
========================= */

setInterval(saveDraft, 30000);
window.addEventListener('beforeunload', saveDraft);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveDraft();
});

/* =========================
   INIT
========================= */

function setupPrimaryFieldLimits() {
  const limits = {
    fromInput: 120,
    toInput: 120,
    voucherNo: 50,
    vehicleNo: 30,
    driverName: 80,
    notesInput: 180
  };
  Object.entries(limits).forEach(([id, max]) => {
    const el = document.getElementById(id);
    if (el) el.maxLength = max;
  });
}

(function init() {
  setupTheme();
  renderMaterialDatalist();
  updateHistoryBadge();

  const docDate = document.getElementById('docDate');
  if (docDate) docDate.value = todayStr();

  const loaded = loadDraft();
  if (!loaded) {
    tbody.innerHTML = '';
    for (let i = 0; i < MIN_ROWS; i++) {
      addRow();
    }
  }

  applyDefaultPeriodFields();
  syncPeriodFromDocDate(false);
  updateTotals();
  bindAppTools();
  setupPrimaryFieldLimits();
  saveDraft();
})();
