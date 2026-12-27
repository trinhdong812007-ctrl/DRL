// Logic riêng chế độ Khoa: dò bảng Khoa, nhận diện minh chứng, áp dụng quy tắc Khoa, CSV và lưu minh chứng.
(function () {
  'use strict';

  const DRLHelper = window.DRLHelper = window.DRLHelper || {};

  const {
    COLS,
    normalizeText,
    toSearchText,
    waitWithCancel,
    hasDetailElement,
    isEyeCandidateUsable,
    getCellSpanValue,
    getHintText,
    findClickableWithin,
    setChecked,
    detectSectionHeader,
    loadFacultyEvidenceList,
    saveFacultyEvidenceList,
    loadFacultyReviewList,
    addFacultyReviewItem
  } = DRLHelper;

  function csvEscapeField(value) {
    const text = value === undefined || value === null ? '' : String(value);
    if (/[",\r\n]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function buildFacultyCsv(list) {
    const lines = ['STT,MSSV,HoTen,Lop,SoMinhChung,ThoiGian'];
    (list || []).forEach(function (item, index) {
      lines.push([
        index + 1,
        item.mssv,
        item.hoTen,
        item.lop,
        item.soMinhChung,
        item.thoiGian
      ].map(csvEscapeField).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function upsertFacultyEvidence(student, evidenceCount) {
    const list = loadFacultyEvidenceList();
    if (!student || !student.mssv || !Number.isFinite(evidenceCount) || evidenceCount < 1) {
      return { ok: false, isNew: false, list: list };
    }
    const mssv = normalizeText(student.mssv);
    const hoTen = normalizeText(student.hoTen);
    const lop = normalizeText(student.lop);
    const thoiGian = new Date().toISOString();
    const existing = list.find(function (item) {
      return item.mssv === mssv;
    });
    let isNew = false;
    if (existing) {
      existing.hoTen = hoTen || existing.hoTen;
      existing.lop = lop || existing.lop;
      existing.soMinhChung = evidenceCount;
      existing.thoiGian = thoiGian;
    } else {
      list.push({
        mssv: mssv,
        hoTen: hoTen,
        lop: lop,
        soMinhChung: evidenceCount,
        thoiGian: thoiGian
      });
      isNew = true;
    }
    const ok = saveFacultyEvidenceList(list);
    return { ok: ok, isNew: isNew, list: list };
  }

  function getFacultyStatusReviewReason(tinhTrang) {
    const status = toSearchText(tinhTrang);
    if (!status) return '';
    const svNotGradedKeywords = [
      'chua gui',
      'chua cham',
      'chua nop',
      'chua danh gia',
      'chua xac nhan'
    ];
    const lopIncompleteKeywords = [
      'cho lop',
      'cho cham',
      'can cham',
      'dang cho duyet'
    ];
    for (const keyword of svNotGradedKeywords) {
      if (status.indexOf(keyword) !== -1) return 'SV không chấm';
    }
    for (const keyword of lopIncompleteKeywords) {
      if (status.indexOf(keyword) !== -1) return 'Lớp chấm thiếu';
    }
    return '';
  }

  function getFacultyScoreReviewReasons(rows) {
    const reasons = [];
    if (!rows || !rows.length) return reasons;
    let hasSvScore = false;
    let hasLopScore = false;
    const inputSelector = 'input[type="checkbox"], input[type="radio"]';
    for (const row of rows) {
      if (!isFacultyCriterionRow(row)) continue;
      const cells = row.cells || [];
      const svCell = cells[COLS.SV];
      const lopCell = cells[COLS.Lop];
      if (!hasSvScore && svCell) {
        hasSvScore = Array.from(svCell.querySelectorAll(inputSelector)).some(function (input) {
          return !!input.checked;
        });
      }
      if (!hasLopScore && lopCell) {
        hasLopScore = Array.from(lopCell.querySelectorAll(inputSelector)).some(function (input) {
          return !!input.checked;
        });
      }
      if (hasSvScore && hasLopScore) break;
    }
    if (!hasSvScore) {
      reasons.push('SV không chấm');
    } else if (!hasLopScore) {
      reasons.push('Lớp chấm thiếu');
    }
    return reasons;
  }

  function recordFacultyReview(student, reason) {
    const mssv = normalizeText(student && student.mssv);
    const lyDo = normalizeText(reason);
    if (!mssv || !lyDo) {
      return { ok: false, added: false, item: null };
    }
    return addFacultyReviewItem({
      mssv: mssv,
      hoTen: normalizeText(student && student.hoTen),
      lyDo: lyDo
    });
  }

  function buildFacultyReviewCsv(list) {
    const lines = ['MSSV,Họ tên,Lý do,Thời gian'];
    (list || []).forEach(function (item) {
      lines.push([
        item.mssv,
        item.hoTen,
        item.lyDo,
        item.thoiGian
      ].map(csvEscapeField).join(','));
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function exportFacultyReviewCsv() {
    try {
      const list = loadFacultyReviewList();
      if (!list.length) {
        return { ok: true, count: 0, message: 'Danh sách cần kiểm tra đang trống.' };
      }
      const csv = buildFacultyReviewCsv(list);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const urlApi = window.URL || window.webkitURL;
      if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
        return { ok: false, count: 0, message: 'Trình duyệt không hỗ trợ xuất CSV.' };
      }
      const url = urlApi.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
      const link = document.createElement('a');
      link.href = url;
      link.download = 'drl-can-kiem-tra-khoa-' + stamp + '.csv';
      link.style.display = 'none';
      (document.body || document.documentElement).appendChild(link);
      link.click();
      window.setTimeout(function () {
        if (link.parentNode) link.parentNode.removeChild(link);
        if (typeof urlApi.revokeObjectURL === 'function') urlApi.revokeObjectURL(url);
      }, 1000);
      return { ok: true, count: list.length, message: 'Đã xuất CSV ' + list.length + ' mục cần kiểm tra.' };
    } catch (error) {
      return {
        ok: false,
        count: 0,
        message: 'Lỗi xuất CSV kiểm tra: ' + (error && error.message ? error.message : String(error))
      };
    }
  }

  function getFacultyHeaderRows(table) {
    if (!table) return [];
    if (table.tHead && table.tHead.rows && table.tHead.rows.length) {
      return Array.from(table.tHead.rows);
    }
    const rows = Array.from(table.rows || []).slice(0, 8);
    const headerRows = [];
    const headerPattern = /(checkbox|stt|mssv|ho ten|ngay sinh|tinh trang|tac vu|xep loai|ghi chu|diem|\bsv\b|\blop\b|\bkhoa\b|\btong\b)/;
    for (const row of rows) {
      const cells = Array.from(row.cells || []);
      if (!cells.length) break;
      const text = toSearchText(row.innerText || row.textContent || '');
      const tdCount = cells.filter(function (cell) {
        return String(cell.tagName || '').toLowerCase() === 'td';
      }).length;
      const hasTh = cells.some(function (cell) {
        return String(cell.tagName || '').toLowerCase() === 'th';
      });
      const hasInput = !!row.querySelector('input[type="checkbox"], input[type="radio"]');
      const looksLikeData = headerRows.length > 0 && tdCount >= 3 &&
        (hasInput || /\b[a-z]{0,4}\d{4,}\b/.test(text));
      if (looksLikeData) break;
      if (hasTh || headerPattern.test(text)) {
        headerRows.push(row);
        continue;
      }
      break;
    }
    return headerRows;
  }

  function buildFacultyHeaderGrid(headerRows) {
    const grid = [];
    for (let rowIndex = 0; rowIndex < headerRows.length; rowIndex++) {
      if (!grid[rowIndex]) grid[rowIndex] = [];
      const cells = Array.from(headerRows[rowIndex].cells || []);
      let colIndex = 0;
      for (const cell of cells) {
        while (grid[rowIndex][colIndex] !== undefined) colIndex++;
        const colSpan = getCellSpanValue(cell, 'colSpan', 'colspan');
        const rowSpan = getCellSpanValue(cell, 'rowSpan', 'rowspan');
        const label = normalizeHeaderLabel(cell.innerText || cell.textContent || '');
        for (let r = rowIndex; r < rowIndex + rowSpan; r++) {
          if (!grid[r]) grid[r] = [];
          for (let c = colIndex; c < colIndex + colSpan; c++) {
            grid[r][c] = label;
          }
        }
        colIndex += colSpan;
      }
    }
    return grid;
  }

  function normalizeHeaderLabel(value) {
    return toSearchText(value);
  }

  function parseFacultyHeaderTable(table) {
    if (!table) return null;
    const headerRows = getFacultyHeaderRows(table);
    if (!headerRows.length) return null;
    const grid = buildFacultyHeaderGrid(headerRows);
    const maxCols = grid.reduce(function (max, row) {
      return Math.max(max, row ? row.length : 0);
    }, 0);
    if (!maxCols) return null;

    const columnLabels = [];
    for (let col = 0; col < maxCols; col++) {
      const labels = [];
      for (let row = 0; row < grid.length; row++) {
        const label = grid[row] && grid[row][col] !== undefined ? grid[row][col] : '';
        if (label && labels[labels.length - 1] !== label) {
          labels.push(label);
        }
      }
      columnLabels.push(labels);
    }

    function findColumn(predicate) {
      for (let col = 0; col < columnLabels.length; col++) {
        if (predicate(columnLabels[col], col)) return col;
      }
      return -1;
    }

    function hasScoreGroupLabel(labels) {
      return labels.some(function (label) {
        return /^diem\b/.test(label);
      });
    }

    const mssvIndex = findColumn(function (labels) {
      return labels.some(function (label) {
        return /^(mssv|ma sv|ma sinh vien)$/.test(label) || label.indexOf('mssv') !== -1;
      });
    });
    const hoTenIndex = findColumn(function (labels) {
      return labels.some(function (label) {
        return /^(ho ten|ho va ten|ho ten sv|ten sinh vien|sinh vien)$/.test(label);
      });
    });
    const statusIndex = findColumn(function (labels) {
      return labels.some(function (label) {
        return label === 'tinh trang';
      });
    });
    const actionIndex = findColumn(function (labels) {
      return labels.some(function (label) {
        return label === 'tac vu';
      });
    });
    const lopIndex = findColumn(function (labels) {
      if (hasScoreGroupLabel(labels)) return false;
      return labels.some(function (label) {
        return label === 'lop';
      });
    });
    const scoreColumns = columnLabels.filter(function (labels) {
      return hasScoreGroupLabel(labels);
    });

    let scoreGroupColSpan = 0;
    for (const row of headerRows) {
      for (const cell of Array.from(row.cells || [])) {
        const label = normalizeHeaderLabel(cell.innerText || cell.textContent || '');
        if (/^diem\b/.test(label)) {
          scoreGroupColSpan = Math.max(scoreGroupColSpan, getCellSpanValue(cell, 'colSpan', 'colspan'));
        }
      }
    }

    if (mssvIndex < 0 || hoTenIndex < 0 || lopIndex < 0 || statusIndex < 0 || actionIndex < 0) {
      return null;
    }
    if (scoreColumns.length < 2 || scoreGroupColSpan < 2) return null;

    return {
      table: table,
      headerRows: headerRows,
      headerRow: headerRows[headerRows.length - 1] || null,
      mssvIndex: mssvIndex,
      hoTenIndex: hoTenIndex,
      lopIndex: lopIndex,
      statusIndex: statusIndex,
      tinhTrangIndex: statusIndex,
      actionIndex: actionIndex,
      columnLabels: columnLabels
    };
  }

  function findFacultyListInfo() {
    if (hasDetailElement()) return null;
    const tables = Array.from(document.querySelectorAll('table')).filter(function (table) {
      return !(table.closest && (table.closest('#drl-helper') || table.closest('drl-helper-panel')));
    });
    for (const table of tables) {
      const info = parseFacultyHeaderTable(table);
      if (info) return info;
    }
    return null;
  }

  function getRowCellText(row, index) {
    if (!row || !row.cells || !Number.isInteger(index) || index < 0 || index >= row.cells.length) {
      return '';
    }
    const cell = row.cells[index];
    return normalizeText(cell.innerText || cell.textContent || '');
  }

  function extractFacultyStudent(row, info) {
    if (!row || !info) return null;
    return {
      mssv: getRowCellText(row, info.mssvIndex),
      hoTen: getRowCellText(row, info.hoTenIndex),
      lop: getRowCellText(row, info.lopIndex),
      tinhTrang: getRowCellText(row, info.statusIndex)
    };
  }

  function getFacultyActionText(element) {
    if (!element) return '';
    const ownText = element.innerText || element.textContent || '';
    return toSearchText(String(ownText) + ' ' + getHintText(element));
  }

  function findFacultyActionControl(row, info) {
    const cells = row && row.cells;
    if (!cells || !cells.length) return null;
    let cell = null;
    if (info && Number.isInteger(info.actionIndex) && info.actionIndex >= 0 && info.actionIndex < cells.length) {
      cell = cells[info.actionIndex];
    }
    if (!cell) cell = cells[cells.length - 1];
    if (!cell) return null;

    const iconSelectors = [
      'i.fa-pencil',
      'i.fa-edit',
      'i.fa-pencil-square-o',
      'i.fa-pencil-square',
      'i.fa-pen',
      'i.fa-pen-to-square',
      'i[class*="pencil"]',
      'i[class*="edit"]',
      '[class*="pencil"]',
      '[class*="fa-pencil"]',
      '[class*="fa-edit"]'
    ].join(', ');
    const icons = Array.from(cell.querySelectorAll(iconSelectors)).filter(isEyeCandidateUsable);
    for (const icon of icons) {
      const clickable = findClickableWithin(icon, cell) || icon;
      if (isEyeCandidateUsable(clickable)) return clickable;
    }

    const clickableSelector = 'a, button, [role="button"], input[type="button"], input[type="submit"], .btn';
    const clickableSet = new Set(Array.from(cell.querySelectorAll(clickableSelector)).filter(isEyeCandidateUsable));
    const clickables = Array.from(clickableSet).filter(function (element) {
      let parent = element.parentElement;
      while (parent && parent !== cell) {
        if (clickableSet.has(parent)) return false;
        parent = parent.parentElement;
      }
      return true;
    });
    const hinted = clickables.find(function (element) {
      return /(sua|danh gia|cham diem|cham|pencil|edit)/.test(getFacultyActionText(element));
    });
    if (hinted) return hinted;

    if (clickables.length === 1) return clickables[0];
    return null;
  }

  function isFacultyCriterionRow(row) {
    if (!row || !row.cells || row.cells.length < 4) return false;
    if (detectSectionHeader(row)) return false;
    const startCol = Math.min(COLS.SV, COLS.Lop, COLS.Khoa);
    const endCol = Math.min(row.cells.length - 1, Math.max(COLS.SV, COLS.Lop, COLS.Khoa));
    for (let index = startCol; index <= endCol; index++) {
      const cell = row.cells[index];
      if (cell && cell.querySelector('input[type="checkbox"], input[type="radio"]')) return true;
    }
    return false;
  }

  function hasNegativeFacultyEvidenceSignal(text) {
    return /(chua co minh chung|khong co minh chung|chua nop minh chung|khong nop minh chung|no evidence|no-evidence|evidence-empty|evidence-none)/.test(text);
  }

  function isInsideFacultyPlaceholder(element, row) {
    let node = element;
    while (node && node !== row && node.nodeType === 1) {
      const tag = String(node.tagName || '').toLowerCase();
      const isCellOrRow = tag === 'td' || tag === 'th' || tag === 'tr' || tag === 'tbody' || tag === 'table';
      if (node !== element && isCellOrRow) break;
      const text = toSearchText(String(node.innerText || node.textContent || '') + ' ' + getHintText(node));
      if (text.indexOf('bo sung minh chung') !== -1 && text.indexOf('xem minh chung') === -1) {
        return true;
      }
      if (isCellOrRow) break;
      node = node.parentElement;
    }
    return false;
  }

  function isInsideFacultyNegativeEvidence(element, row) {
    let node = element;
    while (node && node !== row && node.nodeType === 1) {
      const text = toSearchText(String(node.innerText || node.textContent || '') + ' ' + getHintText(node));
      if (text.length <= 140 && hasNegativeFacultyEvidenceSignal(text)) return true;
      node = node.parentElement;
    }
    return false;
  }

  function getFacultyRowEvidenceInfo(row) {
    const result = { hasEvidence: false, hasPlaceholder: false, missing: false };
    if (!row) return result;
    const rowText = toSearchText(row.innerText || row.textContent || '');
    result.hasPlaceholder = rowText.indexOf('bo sung minh chung') !== -1;
    if (rowText.indexOf('xem minh chung') !== -1) {
      result.hasEvidence = true;
      return result;
    }

    const textControls = Array.from(row.querySelectorAll(
      'a, button, [role="button"], [title], [aria-label], [data-original-title], [ptooltip], [mattooltip]'
    ));
    for (const element of textControls) {
      if (!isEyeCandidateUsable(element)) continue;
      const text = toSearchText(String(element.innerText || element.textContent || '') + ' ' + getHintText(element));
      if (text.indexOf('xem minh chung') !== -1) {
        result.hasEvidence = true;
        return result;
      }
      if (text.indexOf('bo sung minh chung') !== -1) result.hasPlaceholder = true;
    }

    const links = Array.from(row.querySelectorAll('a[href]'));
    for (const link of links) {
      if (!isEyeCandidateUsable(link)) continue;
      if (isInsideFacultyPlaceholder(link, row) || isInsideFacultyNegativeEvidence(link, row)) continue;
      const href = String(link.getAttribute('href') || '').trim();
      if (!href || href === '#' || /^javascript:/i.test(href)) continue;
      const hrefLower = toSearchText(href);
      const linkText = toSearchText(String(link.innerText || link.textContent || '') + ' ' + getHintText(link));
      if (hasNegativeFacultyEvidenceSignal(linkText)) continue;
      if (linkText.indexOf('bo sung minh chung') !== -1 && linkText.indexOf('xem minh chung') === -1) continue;
      if (/evidence|minh[-_ ]?chung|minhchung|file|upload|attachment|download/.test(hrefLower) ||
        /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|webp|bmp|zip|rar|7z|txt|csv)(\?|#|$)/i.test(hrefLower)) {
        result.hasEvidence = true;
        return result;
      }
    }

    const markedElements = Array.from(row.querySelectorAll('[class], [title], [aria-label], [data-original-title], [alt]'));
    for (const element of markedElements) {
      if (!isEyeCandidateUsable(element)) continue;
      if (isInsideFacultyPlaceholder(element, row) || isInsideFacultyNegativeEvidence(element, row)) continue;
      const attrs = [
        element.getAttribute('class'),
        element.getAttribute('title'),
        element.getAttribute('aria-label'),
        element.getAttribute('data-original-title'),
        element.getAttribute('alt')
      ].join(' ');
      const attrText = toSearchText(attrs);
      if (hasNegativeFacultyEvidenceSignal(attrText)) continue;
      const ownText = toSearchText(element.innerText || element.textContent || '');
      if (ownText.indexOf('bo sung minh chung') !== -1 && ownText.indexOf('xem minh chung') === -1) continue;
      if (attrText.indexOf('evidence') !== -1 ||
        attrText.indexOf('minh chung') !== -1 ||
        attrText.indexOf('minhchung') !== -1) {
        result.hasEvidence = true;
        return result;
      }
    }

    const icons = Array.from(row.querySelectorAll('i, svg, img'));
    for (const icon of icons) {
      if (!isEyeCandidateUsable(icon)) continue;
      if (isInsideFacultyPlaceholder(icon, row) || isInsideFacultyNegativeEvidence(icon, row)) continue;
      const classAndTitle = toSearchText([
        icon.getAttribute('class'),
        icon.getAttribute('title'),
        icon.getAttribute('aria-label'),
        icon.getAttribute('alt')
      ].join(' '));
      if (hasNegativeFacultyEvidenceSignal(classAndTitle)) continue;
      if (/fa-paperclip|fa-file|fa-download|fa-cloud-download|paperclip|file-icon|attachment|evidence|minh[- ]?chung|minhchung/.test(classAndTitle)) {
        result.hasEvidence = true;
        return result;
      }
    }

    result.missing = result.hasPlaceholder && !result.hasEvidence;
    return result;
  }

  async function applyFacultyRules(rows, shouldCancel) {
    const summary = {
      stopped: false,
      evidenceRows: 0,
      ticked: 0,
      cleared: 0,
      failed: 0,
      skippedDisabled: 0,
      skippedMissingTarget: 0
    };
    if (!rows || !rows.length) return summary;
    const pairs = [];

    function isCancelled() {
      return !!(shouldCancel && shouldCancel());
    }

    for (const row of rows) {
      if (isCancelled()) {
        summary.stopped = true;
        return summary;
      }
      if (!isFacultyCriterionRow(row)) continue;
      const evidence = getFacultyRowEvidenceInfo(row);
      if (evidence.hasEvidence) summary.evidenceRows++;
      const cells = row.cells;
      const khoaCell = cells[COLS.Khoa];
      if (!khoaCell) {
        summary.skippedMissingTarget++;
        continue;
      }
      const targetInput = khoaCell.querySelector('input[type="checkbox"], input[type="radio"]');
      if (!targetInput) {
        summary.skippedMissingTarget++;
        continue;
      }
      const lopCell = cells[COLS.Lop];
      const sourceInput = lopCell ? lopCell.querySelector('input[type="checkbox"], input[type="radio"]') : null;
      const desired = !!(sourceInput && sourceInput.checked && evidence.hasEvidence);
      pairs.push({ targetInput: targetInput, desired: desired });
    }

    let clickCount = 0;
    async function setTargetInput(input, desired) {
      if (isCancelled()) {
        summary.stopped = true;
        return false;
      }
      if (!input || !input.isConnected || input.disabled) return false;
      if (input.checked === desired) return true;
      if (clickCount > 0) {
        await waitWithCancel(50, 150);
      }
      if (isCancelled()) {
        summary.stopped = true;
        return false;
      }
      clickCount++;
      return setChecked(input, desired);
    }

    for (const pair of pairs) {
      if (isCancelled()) {
        summary.stopped = true;
        break;
      }
      const input = pair.targetInput;
      if (!input || !input.isConnected || input.disabled) continue;
      if (!pair.desired && input.checked) {
        const cleared = await setTargetInput(input, false);
        if (summary.stopped) break;
        if (cleared) summary.cleared++;
      }
    }

    if (!summary.stopped) {
      for (const pair of pairs) {
        if (isCancelled()) {
          summary.stopped = true;
          break;
        }
        const input = pair.targetInput;
        if (!input || !input.isConnected || input.disabled) continue;
        if (pair.desired && !input.checked) {
          const ticked = await setTargetInput(input, true);
          if (summary.stopped) break;
          if (ticked) summary.ticked++;
        }
      }
    }

    if (!summary.stopped && !isCancelled()) {
      for (const pair of pairs) {
        const input = pair.targetInput;
        if (!input || !input.isConnected) {
          summary.failed++;
          continue;
        }
        if (input.checked !== pair.desired) {
          if (input.disabled) {
            summary.skippedDisabled++;
          } else {
            summary.failed++;
          }
        }
      }
    } else if (isCancelled()) {
      summary.stopped = true;
    }

    return summary;
  }

  Object.assign(DRLHelper, {
    findFacultyListInfo: findFacultyListInfo,
    extractFacultyStudent: extractFacultyStudent,
    findFacultyActionControl: findFacultyActionControl,
    getFacultyRowEvidenceInfo: getFacultyRowEvidenceInfo,
    applyFacultyRules: applyFacultyRules,
    buildFacultyCsv: buildFacultyCsv,
    upsertFacultyEvidence: upsertFacultyEvidence,
    getFacultyStatusReviewReason: getFacultyStatusReviewReason,
    getFacultyScoreReviewReasons: getFacultyScoreReviewReasons,
    recordFacultyReview: recordFacultyReview,
    buildFacultyReviewCsv: buildFacultyReviewCsv,
    exportFacultyReviewCsv: exportFacultyReviewCsv
  });
})();
