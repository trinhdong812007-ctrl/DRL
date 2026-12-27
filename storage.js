// Lưu constants, state dùng chung, helper text/DOM và toàn bộ truy cập localStorage/sessionStorage.
(function () {
  'use strict';

  const DRLHelper = window.DRLHelper = window.DRLHelper || {};

  const ROOT_SELECTOR = 'client-phieu-danh-gia-detail .table-responsive table.smart-form tbody tr';
  const COLS = { SV: 2, Lop: 3, Khoa: 4 };
  const COL_LABELS = { SV: 'SV', Lop: 'Lớp', Khoa: 'Khoa' };
  const DEFAULT_TARGET = 80;
  const SCORE_RE = /([+-]\d+)\s*đ/i;
  const MAX_RE = /tối đa\s*(\d+)\s*(?:điểm|đ)/i;
  const SECTION_HEADER_RE = /^\s*[1-5]\.\s+/;
  const MAX_GLOBAL_COMBINATIONS = 100000;
  const PANEL_POSITION_KEY = 'drl-helper-panel-position';
  const AUTO_SAVE_AND_BACK_KEY = 'drl-helper-auto-save-back';
  const PANEL_HIDDEN_KEY = 'drl-helper-panel-hidden';
  const AUTO_BATCH_KEY = 'drl-helper-auto-batch';
  const AUTO_BATCH_CONFIG_KEY = 'drl-helper-auto-batch-config';
  const AUTO_BATCH_DONE_KEY = 'drl-helper-auto-batch-done';
  const AUTO_BATCH_DONE_MESSAGE = 'Đã hoàn thành tất cả các phiếu cần chấm!';
  const FACULTY_EVIDENCE_KEY = 'drl-helper-faculty-evidence-session';
  const FACULTY_PROCESSED_KEY = 'drl-helper-faculty-processed-mssv';
  const FACULTY_PENDING_KEY = 'drl-helper-faculty-pending-student';
  const FACULTY_STATS_KEY = 'drl-helper-faculty-batch-stats';
  const FACULTY_REVIEW_KEY = 'drl_faculty_review_list';
  const EYE_CLICKABLE_SELECTOR = 'button, a, [role="button"], input[type="button"], input[type="submit"], .btn';
  const DEBUG = false;

  DRLHelper.state = DRLHelper.state || { stopRequested: false };
  const state = DRLHelper.state;

  function readStorageJson(storage, key, fallback) {
    try {
      const raw = storage.getItem(key);
      if (raw === null || raw === undefined || raw === '') return fallback;
      return JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function writeStorageJson(storage, key, value) {
    try {
      if (value === null || value === undefined) {
        storage.removeItem(key);
      } else {
        storage.setItem(key, JSON.stringify(value));
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  function clickElement(element) {
    if (!element) return false;
    try {
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        view: window
      });
      element.dispatchEvent(event);
      return true;
    } catch (error) {}
    if (typeof element.click === 'function') {
      try {
        element.click();
        return true;
      } catch (error) {}
    }
    return false;
  }

  function normalizeText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function toSearchText(value) {
    let text = normalizeText(value);
    try {
      text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    } catch (error) {}
    return text.replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi');
  }

  function randomWait(min, max) {
    const low = Math.max(0, Number(min) || 0);
    const high = Math.max(low, Number(max) || 0);
    const delay = Math.floor(Math.random() * (high - low + 1)) + low;
    return new Promise(function (resolve) {
      window.setTimeout(resolve, delay);
    });
  }

  function waitWithCancel(min, max) {
    const low = Math.max(0, Number(min) || 0);
    const high = Math.max(low, Number(max) || 0);
    const delay = Math.floor(Math.random() * (high - low + 1)) + low;
    return new Promise(function (resolve) {
      if (state.stopRequested) {
        resolve();
        return;
      }
      const start = Date.now();
      const timer = window.setInterval(function () {
        if (state.stopRequested || Date.now() - start >= delay) {
          window.clearInterval(timer);
          resolve();
        }
      }, 50);
    });
  }

  function loadBatchActive() {
    try {
      return window.localStorage.getItem(AUTO_BATCH_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function saveBatchActive(active) {
    try {
      if (active) {
        window.localStorage.setItem(AUTO_BATCH_KEY, '1');
      } else {
        window.localStorage.removeItem(AUTO_BATCH_KEY);
      }
    } catch (error) {}
  }

  function isFacultyColumn(columnKey) {
    return String(columnKey || '') === 'Khoa';
  }

  function loadBatchConfig() {
    const parsed = readStorageJson(window.localStorage, AUTO_BATCH_CONFIG_KEY, null);
    if (parsed && typeof parsed === 'object') {
      let columnKey = String(parsed.columnKey || parsed.targetColumn || '');
      if (!COLS[columnKey]) {
        columnKey = parsed.mode === 'faculty' ? 'Khoa' : 'SV';
      }
      if (COLS[columnKey]) {
        if (isFacultyColumn(columnKey)) {
          return { mode: 'faculty', target: 0, columnKey: 'Khoa' };
        }
        const target = Number(parsed.target);
        if (Number.isInteger(target) && target >= 0) {
          return { mode: 'standard', target: target, columnKey: columnKey };
        }
      }
    }
    return { mode: 'standard', target: DEFAULT_TARGET, columnKey: 'SV' };
  }

  function saveBatchConfig(config) {
    const columnKey = config && COLS[config.columnKey] ? String(config.columnKey) : 'SV';
    const isFaculty = isFacultyColumn(columnKey);
    const rawTarget = Number(config && config.target);
    const target = isFaculty
      ? 0
      : (Number.isInteger(rawTarget) && rawTarget >= 0 ? rawTarget : DEFAULT_TARGET);
    writeStorageJson(window.localStorage, AUTO_BATCH_CONFIG_KEY, {
      mode: isFaculty ? 'faculty' : 'standard',
      target: target,
      columnKey: isFaculty ? 'Khoa' : columnKey
    });
  }

  function loadProcessedKeys() {
    const parsed = readStorageJson(window.sessionStorage, AUTO_BATCH_DONE_KEY, null);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter(function (item) {
      return typeof item === 'string' && item.length > 0;
    }));
  }

  function saveProcessedKeys(processedKeys) {
    writeStorageJson(window.sessionStorage, AUTO_BATCH_DONE_KEY, Array.from(processedKeys));
  }

  function hasDetailElement() {
    const detail = document.querySelector('client-phieu-danh-gia-detail');
    if (!detail) return false;
    if (document.querySelector(ROOT_SELECTOR)) return true;
    return isElementVisible(detail);
  }

  function isElementVisible(element) {
    if (!element || !element.isConnected) return false;
    if (!element.getClientRects().length) return false;
    try {
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    } catch (error) {}
    return true;
  }

  function isEyeCandidateUsable(element) {
    if (!element || !element.isConnected) return false;
    if (isElementVisible(element)) return true;
    let node = element;
    while (node && node.nodeType === 1) {
      try {
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      } catch (error) {}
      node = node.parentElement;
    }
    return true;
  }

  function getCellSpanValue(cell, propertyName, attributeName) {
    if (!cell) return 1;
    let raw = cell[propertyName];
    if (raw === undefined || raw === null) {
      raw = cell.getAttribute ? cell.getAttribute(attributeName) : null;
    }
    const value = parseInt(raw, 10);
    if (!Number.isFinite(value) || value < 1) return 1;
    return value;
  }

  function getRowStatusText(row, statusIndex) {
    const cell = row && row.cells && row.cells[statusIndex];
    if (!cell) return '';
    return normalizeText(cell.innerText || cell.textContent || '').toLocaleLowerCase('vi');
  }

  function getClassText(element) {
    if (!element) return '';
    if (typeof element.className === 'string') return element.className.toLowerCase();
    const attr = element.getAttribute && element.getAttribute('class');
    return String(attr || '').toLowerCase();
  }

  function getHintText(element) {
    if (!element || !element.getAttribute) return '';
    const parts = [];
    const names = ['title', 'aria-label', 'data-original-title', 'ptooltip', 'mattooltip', 'tooltip'];
    for (const name of names) {
      const value = element.getAttribute(name);
      if (value) parts.push(value);
    }
    return normalizeText(parts.join(' ')).toLocaleLowerCase('vi');
  }

  function findClickableWithin(element, cell) {
    if (!element) return null;
    let clickable = null;
    try {
      clickable = element.closest ? element.closest(EYE_CLICKABLE_SELECTOR) : null;
    } catch (error) {
      clickable = null;
    }
    if (clickable && clickable !== cell && cell.contains(clickable)) return clickable;
    return element;
  }

  function findAssociatedLabel(input) {
    const closest = input.closest ? input.closest('label') : null;
    if (closest) return closest;
    if (!input.id) return null;
    try {
      if (window.CSS && typeof window.CSS.escape === 'function') {
        return document.querySelector('label[for="' + window.CSS.escape(input.id) + '"]');
      }
    } catch (error) {}
    const labels = document.querySelectorAll('label[for]');
    for (const label of labels) {
      if (label.htmlFor === input.id) return label;
    }
    return null;
  }

  function setChecked(input, desired) {
    if (!input || input.disabled || !input.isConnected) return false;
    if (input.checked === desired) return true;

    const label = findAssociatedLabel(input);
    if (label) {
      try {
        label.click();
      } catch (error) {}
      if (input.checked === desired) return true;
    }

    try {
      input.click();
    } catch (error) {}
    if (input.checked === desired) return true;

    try {
      const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'checked');
      if (descriptor && typeof descriptor.set === 'function') {
        descriptor.set.call(input, desired);
      } else {
        input.checked = desired;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (error) {}

    return input.checked === desired;
  }

  function shortenTitle(title, maxLength) {
    const text = normalizeText(title);
    if (!text) return '(không tên)';
    if (text.length <= maxLength) return text;
    return text.slice(0, Math.max(0, maxLength - 3)) + '...';
  }

  function getHeaderTitle(cell) {
    const bold = cell.querySelector('b');
    if (bold) return normalizeText(bold.innerText || bold.textContent || '');
    const text = String(cell.innerText || cell.textContent || '');
    const firstLine = text.split(/\r?\n/).find(function (line) {
      return line.trim().length > 0;
    });
    return normalizeText(firstLine || text);
  }

  function detectSectionHeader(row) {
    const cells = row && row.cells;
    if (!cells || cells.length < 3) return null;
    if (Number(cells[2].getAttribute('colspan')) !== 4) return null;
    const cellText = normalizeText(cells[0].innerText || cells[0].textContent || '');
    if (!SECTION_HEADER_RE.test(cellText)) return null;
    const title = getHeaderTitle(cells[0]);
    const maxMatch = MAX_RE.exec(cellText);
    if (!maxMatch) {
      return {
        header: null,
        warning: 'Bỏ qua dòng tiêu đề mục "' + shortenTitle(title, 70) + '": không đọc được trần điểm tối đa.'
      };
    }
    const cap = parseInt(maxMatch[1], 10);
    if (!Number.isFinite(cap) || cap < 0) {
      return {
        header: null,
        warning: 'Bỏ qua dòng tiêu đề mục "' + shortenTitle(title, 70) + '": trần điểm không hợp lệ.'
      };
    }
    return { header: { title: title, cap: cap }, warning: null };
  }

  function findPageButtonByText(label) {
    const needle = normalizeText(label).toLocaleLowerCase('vi');
    const candidates = Array.from(document.querySelectorAll('button, a')).filter(function (element) {
      const text = normalizeText(element.innerText || element.textContent || '').toLocaleLowerCase('vi');
      return text.indexOf(needle) !== -1;
    }).filter(function (element) {
      return element.getClientRects().length > 0;
    });

    if (!candidates.length) {
      return { ok: false, reason: 'not_found' };
    }

    const enabled = candidates.find(function (element) {
      const ariaDisabled = element.getAttribute('aria-disabled');
      return !element.disabled && ariaDisabled !== 'true';
    });

    if (!enabled) {
      return { ok: false, reason: 'disabled' };
    }

    return { ok: true, button: enabled };
  }

  function loadFacultyEvidenceList() {
    const records = [];
    const byMssv = new Map();
    const parsed = readStorageJson(window.sessionStorage, FACULTY_EVIDENCE_KEY, null);
    if (!Array.isArray(parsed)) return records;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const mssv = normalizeText(item.mssv);
      if (!mssv) continue;
      const rawCount = Number(item.soMinhChung);
      const soMinhChung = Number.isFinite(rawCount) && rawCount >= 1 ? Math.floor(rawCount) : 1;
      const hoTen = normalizeText(item.hoTen);
      const lop = normalizeText(item.lop);
      const thoiGian = item.thoiGian === undefined || item.thoiGian === null ? '' : String(item.thoiGian);
      const existing = byMssv.get(mssv);
      if (existing) {
        existing.hoTen = hoTen || existing.hoTen;
        existing.lop = lop || existing.lop;
        existing.soMinhChung = soMinhChung;
        existing.thoiGian = thoiGian || existing.thoiGian;
        continue;
      }
      const record = {
        mssv: mssv,
        hoTen: hoTen,
        lop: lop,
        soMinhChung: soMinhChung,
        thoiGian: thoiGian
      };
      byMssv.set(mssv, record);
      records.push(record);
    }
    return records;
  }

  function saveFacultyEvidenceList(list) {
    return writeStorageJson(
      window.sessionStorage,
      FACULTY_EVIDENCE_KEY,
      Array.isArray(list) && list.length ? list : null
    );
  }

  function clearFacultyEvidenceList() {
    return writeStorageJson(window.sessionStorage, FACULTY_EVIDENCE_KEY, null);
  }

  function loadFacultyProcessedMssv() {
    const processed = new Set();
    const parsed = readStorageJson(window.sessionStorage, FACULTY_PROCESSED_KEY, null);
    if (!Array.isArray(parsed)) return processed;
    for (const item of parsed) {
      const mssv = normalizeText(item);
      if (mssv) processed.add(mssv);
    }
    return processed;
  }

  function saveFacultyProcessedMssv(processed) {
    writeStorageJson(window.sessionStorage, FACULTY_PROCESSED_KEY, Array.from(processed));
  }

  function loadFacultyPendingStudent() {
    const parsed = readStorageJson(window.sessionStorage, FACULTY_PENDING_KEY, null);
    if (!parsed || typeof parsed !== 'object') return null;
    const mssv = normalizeText(parsed.mssv);
    if (!mssv) return null;
    return {
      mssv: mssv,
      hoTen: normalizeText(parsed.hoTen),
      lop: normalizeText(parsed.lop),
      tinhTrang: normalizeText(parsed.tinhTrang)
    };
  }

  function saveFacultyPendingStudent(student) {
    if (!student || !student.mssv) return false;
    return writeStorageJson(window.sessionStorage, FACULTY_PENDING_KEY, {
      mssv: normalizeText(student.mssv),
      hoTen: normalizeText(student.hoTen),
      lop: normalizeText(student.lop),
      tinhTrang: normalizeText(student.tinhTrang)
    });
  }

  function clearFacultyPendingStudent() {
    writeStorageJson(window.sessionStorage, FACULTY_PENDING_KEY, null);
  }

  function loadFacultyBatchStats() {
    const stats = { processed: 0, evidence: 0, skipped: 0 };
    const parsed = readStorageJson(window.sessionStorage, FACULTY_STATS_KEY, null);
    if (!parsed || typeof parsed !== 'object') return stats;
    for (const key of ['processed', 'evidence', 'skipped']) {
      const number = Number(parsed[key]);
      stats[key] = Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
    }
    return stats;
  }

  function saveFacultyBatchStats(stats) {
    writeStorageJson(window.sessionStorage, FACULTY_STATS_KEY, {
      processed: Math.max(0, Math.floor(Number(stats && stats.processed) || 0)),
      evidence: Math.max(0, Math.floor(Number(stats && stats.evidence) || 0)),
      skipped: Math.max(0, Math.floor(Number(stats && stats.skipped) || 0))
    });
  }

  function loadFacultyReviewList() {
    const records = [];
    const parsed = readStorageJson(window.sessionStorage, FACULTY_REVIEW_KEY, null);
    if (!Array.isArray(parsed)) return records;
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const mssv = normalizeText(item.mssv);
      const lyDo = normalizeText(item.lyDo);
      if (!mssv || !lyDo) continue;
      records.push({
        mssv: mssv,
        hoTen: normalizeText(item.hoTen),
        lyDo: lyDo,
        thoiGian: item.thoiGian === undefined || item.thoiGian === null ? '' : String(item.thoiGian)
      });
    }
    return records;
  }

  function saveFacultyReviewList(list) {
    return writeStorageJson(
      window.sessionStorage,
      FACULTY_REVIEW_KEY,
      Array.isArray(list) && list.length ? list : null
    );
  }

  function clearFacultyReviewList() {
    return writeStorageJson(window.sessionStorage, FACULTY_REVIEW_KEY, null);
  }

  function addFacultyReviewItem(item) {
    const mssv = normalizeText(item && item.mssv);
    const lyDo = normalizeText(item && item.lyDo);
    if (!mssv || !lyDo) {
      return { ok: false, added: false, item: null, list: loadFacultyReviewList() };
    }
    const list = loadFacultyReviewList();
    const hoTen = normalizeText(item && item.hoTen);
    const existing = list.find(function (record) {
      return record.mssv === mssv && record.lyDo === lyDo;
    });
    if (existing) {
      if (hoTen && !existing.hoTen) existing.hoTen = hoTen;
      return { ok: true, added: false, item: existing, list: list };
    }
    const record = {
      mssv: mssv,
      hoTen: hoTen,
      lyDo: lyDo,
      thoiGian: new Date().toISOString()
    };
    list.push(record);
    const ok = saveFacultyReviewList(list);
    return { ok: ok, added: ok, item: record, list: list };
  }

  function loadPanelPosition() {
    const parsed = readStorageJson(window.localStorage, PANEL_POSITION_KEY, null);
    if (!parsed || typeof parsed !== 'object') return null;
    const left = Number(parsed.left);
    const top = Number(parsed.top);
    if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
    return { left: left, top: top };
  }

  function savePanelPosition(position) {
    if (!position) return;
    writeStorageJson(window.localStorage, PANEL_POSITION_KEY, {
      left: Math.round(position.left),
      top: Math.round(position.top)
    });
  }

  function loadPanelHidden() {
    try {
      return window.localStorage.getItem(PANEL_HIDDEN_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function savePanelHidden(hidden) {
    try {
      window.localStorage.setItem(PANEL_HIDDEN_KEY, hidden ? '1' : '0');
    } catch (error) {}
  }

  function loadAutoSavePreference() {
    try {
      return window.localStorage.getItem(AUTO_SAVE_AND_BACK_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function saveAutoSavePreference(enabled) {
    try {
      window.localStorage.setItem(AUTO_SAVE_AND_BACK_KEY, enabled ? '1' : '0');
    } catch (error) {}
  }

  Object.assign(DRLHelper, {
    ROOT_SELECTOR: ROOT_SELECTOR,
    COLS: COLS,
    COL_LABELS: COL_LABELS,
    DEFAULT_TARGET: DEFAULT_TARGET,
    SCORE_RE: SCORE_RE,
    MAX_RE: MAX_RE,
    SECTION_HEADER_RE: SECTION_HEADER_RE,
    MAX_GLOBAL_COMBINATIONS: MAX_GLOBAL_COMBINATIONS,
    PANEL_POSITION_KEY: PANEL_POSITION_KEY,
    AUTO_SAVE_AND_BACK_KEY: AUTO_SAVE_AND_BACK_KEY,
    PANEL_HIDDEN_KEY: PANEL_HIDDEN_KEY,
    AUTO_BATCH_KEY: AUTO_BATCH_KEY,
    AUTO_BATCH_CONFIG_KEY: AUTO_BATCH_CONFIG_KEY,
    AUTO_BATCH_DONE_KEY: AUTO_BATCH_DONE_KEY,
    AUTO_BATCH_DONE_MESSAGE: AUTO_BATCH_DONE_MESSAGE,
    FACULTY_EVIDENCE_KEY: FACULTY_EVIDENCE_KEY,
    FACULTY_PROCESSED_KEY: FACULTY_PROCESSED_KEY,
    FACULTY_PENDING_KEY: FACULTY_PENDING_KEY,
    FACULTY_STATS_KEY: FACULTY_STATS_KEY,
    FACULTY_REVIEW_KEY: FACULTY_REVIEW_KEY,
    EYE_CLICKABLE_SELECTOR: EYE_CLICKABLE_SELECTOR,
    DEBUG: DEBUG,
    state: state,
    readStorageJson: readStorageJson,
    writeStorageJson: writeStorageJson,
    normalizeText: normalizeText,
    toSearchText: toSearchText,
    isElementVisible: isElementVisible,
    waitWithCancel: waitWithCancel,
    clickElement: clickElement,
    randomWait: randomWait,
    loadBatchActive: loadBatchActive,
    saveBatchActive: saveBatchActive,
    isFacultyColumn: isFacultyColumn,
    loadBatchConfig: loadBatchConfig,
    saveBatchConfig: saveBatchConfig,
    loadProcessedKeys: loadProcessedKeys,
    saveProcessedKeys: saveProcessedKeys,
    hasDetailElement: hasDetailElement,
    isEyeCandidateUsable: isEyeCandidateUsable,
    getCellSpanValue: getCellSpanValue,
    getRowStatusText: getRowStatusText,
    getClassText: getClassText,
    getHintText: getHintText,
    findClickableWithin: findClickableWithin,
    findAssociatedLabel: findAssociatedLabel,
    setChecked: setChecked,
    shortenTitle: shortenTitle,
    getHeaderTitle: getHeaderTitle,
    detectSectionHeader: detectSectionHeader,
    findPageButtonByText: findPageButtonByText,
    loadFacultyEvidenceList: loadFacultyEvidenceList,
    saveFacultyEvidenceList: saveFacultyEvidenceList,
    clearFacultyEvidenceList: clearFacultyEvidenceList,
    loadFacultyProcessedMssv: loadFacultyProcessedMssv,
    saveFacultyProcessedMssv: saveFacultyProcessedMssv,
    loadFacultyPendingStudent: loadFacultyPendingStudent,
    saveFacultyPendingStudent: saveFacultyPendingStudent,
    clearFacultyPendingStudent: clearFacultyPendingStudent,
    loadFacultyBatchStats: loadFacultyBatchStats,
    saveFacultyBatchStats: saveFacultyBatchStats,
    loadFacultyReviewList: loadFacultyReviewList,
    saveFacultyReviewList: saveFacultyReviewList,
    clearFacultyReviewList: clearFacultyReviewList,
    addFacultyReviewItem: addFacultyReviewItem,
    loadPanelPosition: loadPanelPosition,
    savePanelPosition: savePanelPosition,
    loadPanelHidden: loadPanelHidden,
    savePanelHidden: savePanelHidden,
    loadAutoSavePreference: loadAutoSavePreference,
    saveAutoSavePreference: saveAutoSavePreference
  });
})();
