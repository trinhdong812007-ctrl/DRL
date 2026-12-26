// Logic trang danh sách và phiếu chi tiết SV/Lớp: dò bảng, chọn tổ hợp điểm, tick và tính tổng.
(function () {
  'use strict';

  const DRLHelper = window.DRLHelper = window.DRLHelper || {};

  const {
    ROOT_SELECTOR,
    COL_LABELS,
    SCORE_RE,
    MAX_GLOBAL_COMBINATIONS,
    DEBUG,
    state,
    normalizeText,
    waitWithCancel,
    hasDetailElement,
    isEyeCandidateUsable,
    getCellSpanValue,
    getClassText,
    getHintText,
    findClickableWithin,
    setChecked,
    shortenTitle,
    detectSectionHeader
  } = DRLHelper;

  let scopeCounter = 0;
  const scopeIds = new WeakMap();

  function getRowEvidenceStatus(row) {
    const raw = row && (row.innerText || row.textContent) || '';
    const text = normalizeText(raw).toLocaleLowerCase('vi');
    const hasViewEvidence = text.indexOf('xem minh chứng') !== -1;
    const hasMissingEvidence = text.indexOf('bổ sung minh chứng') !== -1;
    return {
      hasViewEvidence: hasViewEvidence,
      hasMissingEvidence: hasMissingEvidence,
      missingEvidence: hasMissingEvidence && !hasViewEvidence
    };
  }

  function isRowMissingEvidence(row) {
    return !!row && getRowEvidenceStatus(row).missingEvidence;
  }

  function isInputInMissingEvidenceRow(input) {
    if (!input || !input.closest) return false;
    const row = input.closest('tr');
    return isRowMissingEvidence(row);
  }

  function pickHeaderCandidate(candidates) {
    if (!candidates || !candidates.length) return null;
    for (const candidate of candidates) {
      if (candidate.exact) return candidate;
    }
    return candidates[0];
  }

  function findTableHeaderInfo(table) {
    if (!table) return null;
    const allRows = Array.from(table.rows || []);
    const theadRows = table.tHead && table.tHead.rows ? Array.from(table.tHead.rows) : [];
    const scanRows = allRows.slice(0, 8);
    if (!scanRows.length) return null;

    const occupied = [];
    function isOccupied(rowIndex, colIndex) {
      return !!(occupied[rowIndex] && occupied[rowIndex][colIndex]);
    }
    function markOccupied(startRow, rowSpan, startCol, colSpan) {
      for (let rowIndex = startRow; rowIndex < startRow + rowSpan; rowIndex++) {
        if (!occupied[rowIndex]) occupied[rowIndex] = [];
        for (let colIndex = startCol; colIndex < startCol + colSpan; colIndex++) {
          occupied[rowIndex][colIndex] = true;
        }
      }
    }

    const statusCandidates = [];
    const actionCandidates = [];
    let lastMatchedRowIndex = -1;

    for (let rowIndex = 0; rowIndex < scanRows.length; rowIndex++) {
      const row = scanRows[rowIndex];
      const cells = Array.from(row.cells || []);
      let colIndex = 0;
      for (const cell of cells) {
        while (isOccupied(rowIndex, colIndex)) colIndex++;
        const colSpan = getCellSpanValue(cell, 'colSpan', 'colspan');
        const rowSpan = getCellSpanValue(cell, 'rowSpan', 'rowspan');
        const text = normalizeText(cell.innerText || cell.textContent || '').toLocaleLowerCase('vi');
        if (text && text.length <= 80) {
          if (text.indexOf('tình trạng') !== -1) {
            statusCandidates.push({ index: colIndex, exact: text === 'tình trạng', row: row });
            lastMatchedRowIndex = Math.max(lastMatchedRowIndex, rowIndex);
          }
          if (text.indexOf('tác vụ') !== -1) {
            actionCandidates.push({ index: colIndex, exact: text === 'tác vụ', row: row });
            lastMatchedRowIndex = Math.max(lastMatchedRowIndex, rowIndex);
          }
        }
        markOccupied(rowIndex, rowSpan, colIndex, colSpan);
        colIndex += colSpan;
      }
    }

    const statusCandidate = pickHeaderCandidate(statusCandidates);
    const actionCandidate = pickHeaderCandidate(actionCandidates);
    if (!statusCandidate || !actionCandidate) {
      if (DEBUG) {
        console.log('[DRL Helper Debug] findTableHeaderInfo no match', {
          hasThead: theadRows.length > 0,
          scanRows: scanRows.length,
          statusCandidates: statusCandidates.length,
          actionCandidates: actionCandidates.length
        });
      }
      return null;
    }

    const headerRows = [];
    const headerRowSet = new Set();
    function addHeaderRow(row) {
      if (!row || headerRowSet.has(row)) return;
      headerRowSet.add(row);
      headerRows.push(row);
    }
    for (const row of theadRows) addHeaderRow(row);
    for (let rowIndex = 0; rowIndex <= lastMatchedRowIndex && rowIndex < scanRows.length; rowIndex++) {
      addHeaderRow(scanRows[rowIndex]);
    }

    const sampleRow = allRows.find(function (row) {
      if (headerRowSet.has(row)) return false;
      const cells = row.cells;
      if (!cells || cells.length < 2) return false;
      return Array.from(cells).some(function (cell) {
        return String(cell.tagName || '').toLowerCase() === 'td';
      });
    });

    let statusIndex = statusCandidate.index;
    let actionIndex = actionCandidate.index;
    if (sampleRow) {
      const maxIndex = sampleRow.cells.length - 1;
      if (statusIndex < 0 || statusIndex > maxIndex) statusIndex = Math.max(0, maxIndex - 1);
      if (actionIndex < 0 || actionIndex > maxIndex) actionIndex = maxIndex;
      if (statusIndex === actionIndex && maxIndex >= 1) {
        statusIndex = maxIndex - 1;
        actionIndex = maxIndex;
      }
    }

    return {
      table: table,
      headerRow: statusCandidate.row,
      headerRows: headerRows,
      statusIndex: statusIndex,
      actionIndex: actionIndex
    };
  }

  function findListTable() {
    const detailElement = hasDetailElement();
    const scoreTablePresent = !!document.querySelector(ROOT_SELECTOR);
    const tables = Array.from(document.querySelectorAll('table')).filter(function (table) {
      return !(table.closest && (table.closest('#drl-helper') || table.closest('drl-helper-panel')));
    });

    if (detailElement) {
      if (DEBUG) {
        console.log('[DRL Helper Debug] findListTable', {
          hasDetailElement: true,
          hasScoreTable: scoreTablePresent,
          tableCount: tables.length,
          result: null,
          reason: 'detail-element-present'
        });
      }
      return null;
    }

    const tableResults = [];
    for (let index = 0; index < tables.length; index++) {
      const table = tables[index];
      const info = findTableHeaderInfo(table);
      if (info) {
        tableResults.push({
          index: index,
          statusIndex: info.statusIndex,
          actionIndex: info.actionIndex,
          headerRows: info.headerRows.length
        });
        if (DEBUG) {
          console.log('[DRL Helper Debug] findListTable', {
            hasDetailElement: false,
            hasScoreTable: scoreTablePresent,
            tableCount: tables.length,
            tableResults: tableResults,
            result: {
              tableIndex: index,
              statusIndex: info.statusIndex,
              actionIndex: info.actionIndex,
              headerRows: info.headerRows.length
            }
          });
        }
        return info;
      }
      tableResults.push({ index: index, reason: 'header-not-matched' });
    }

    if (tables.length === 1) {
      const table = tables[0];
      const rows = Array.from(table.rows || []);
      const hasStatusRow = rows.some(function (row) {
        const text = normalizeText(row.innerText || row.textContent || '').toLocaleLowerCase('vi');
        return text.indexOf('chờ lớp') !== -1 || text.indexOf('hoàn thành') !== -1;
      });
      if (hasStatusRow) {
        if (DEBUG) {
          console.log('[DRL Helper Debug] findListTable', {
            hasDetailElement: false,
            hasScoreTable: scoreTablePresent,
            tableCount: tables.length,
            tableResults: tableResults,
            result: {
              tableIndex: 0,
              statusIndex: -2,
              actionIndex: -1,
              headerRows: 0,
              fallback: true
            }
          });
        }
        return {
          table: table,
          headerRow: null,
          headerRows: [],
          statusIndex: -2,
          actionIndex: -1
        };
      }
    }

    if (DEBUG) {
      console.log('[DRL Helper Debug] findListTable', {
        hasDetailElement: false,
        hasScoreTable: scoreTablePresent,
        tableCount: tables.length,
        tableResults: tableResults,
        result: null,
        reason: 'no-matching-table'
      });
    }
    return null;
  }

  function getListDataRows(info) {
    if (!info || !info.table) return [];
    const rows = [];
    if (info.table.tBodies && info.table.tBodies.length) {
      for (const body of info.table.tBodies) {
        for (const row of Array.from(body.rows || [])) {
          rows.push(row);
        }
      }
    } else {
      for (const row of Array.from(info.table.rows || [])) {
        rows.push(row);
      }
    }
    const headerRows = Array.isArray(info.headerRows)
      ? info.headerRows
      : (info.headerRow ? [info.headerRow] : []);
    const headerRowSet = new Set(headerRows);
    const dataRows = rows.filter(function (row) {
      if (headerRowSet.has(row)) return false;
      const cells = row.cells;
      if (!cells || cells.length < 2) return false;
      return Array.from(cells).some(function (cell) {
        return String(cell.tagName || '').toLowerCase() === 'td';
      });
    });
    if (DEBUG) {
      console.log('[DRL Helper Debug] getListDataRows', {
        statusIndex: info.statusIndex,
        actionIndex: info.actionIndex,
        headerRows: headerRows.length,
        totalRows: rows.length,
        dataRows: dataRows.length
      });
    }
    return dataRows;
  }

  function isIncompleteStatus(value) {
    const status = normalizeText(value).toLocaleLowerCase('vi');
    if (!status) return false;
    if (status.indexOf('hoàn thành') !== -1 && status.indexOf('chưa') === -1) return false;
    return status.indexOf('chờ lớp') !== -1 ||
      status.indexOf('chờ') !== -1 ||
      status.indexOf('chưa') !== -1 ||
      status.indexOf('cần chấm') !== -1;
  }

  function scoreEyeCandidate(element) {
    if (!element) return 0;
    let score = 0;
    const ownClass = getClassText(element);
    const ownHints = getHintText(element);
    const ownText = normalizeText(element.innerText || element.textContent || '').toLocaleLowerCase('vi');
    const href = String(element.getAttribute && element.getAttribute('href') || '').toLocaleLowerCase('vi');
    if (ownClass.indexOf('eye') !== -1) score += 12;
    if (/xem|chi tiết|chi tiet|detail|view/.test(ownHints)) score += 8;
    if (ownHints.indexOf('eye') !== -1) score += 8;
    if (ownText.length <= 40 && /xem|chi tiết|chi tiet|detail|view/.test(ownText)) score += 5;
    if (/chi-tiet|chitiet|detail|\/view|\/xem|xem-chi-tiet/.test(href)) score += 6;
    if (element.tagName === 'BUTTON' || element.tagName === 'A' ||
      (element.getAttribute && element.getAttribute('role') === 'button')) {
      score += 2;
    }
    const descendants = element.querySelectorAll ? element.querySelectorAll('i, span, svg') : [];
    for (const child of descendants) {
      const childClass = getClassText(child);
      const childHints = getHintText(child);
      if (childClass.indexOf('eye') !== -1) {
        score += 10;
        break;
      }
      if (/xem|chi tiết|chi tiet|detail|view/.test(childHints)) {
        score += 6;
        break;
      }
    }
    return score;
  }

  function findEyeControl(row, actionIndex) {
    const cells = row && row.cells;
    if (!cells || !cells.length) return null;

    const lastIndex = cells.length - 1;
    let cell = null;
    if (Number.isInteger(actionIndex) && actionIndex >= 0 && actionIndex < cells.length) {
      cell = cells[actionIndex];
    }
    if (!cell) cell = cells[lastIndex];
    if (!cell) return null;

    const directIcons = Array.from(cell.querySelectorAll(
      'i.fa-eye, i[title*="Xem phiếu"], i[title*="Xem"]'
    )).filter(isEyeCandidateUsable);
    if (directIcons.length) return directIcons[0];

    let directAnchors = [];
    try {
      directAnchors = Array.from(cell.querySelectorAll('a:has(i.fa-eye)')).filter(isEyeCandidateUsable);
    } catch (error) {
      directAnchors = [];
    }
    if (directAnchors.length) return directAnchors[0];

    const manualAnchors = Array.from(cell.querySelectorAll('a')).filter(function (anchor) {
      if (!isEyeCandidateUsable(anchor)) return false;
      return !!anchor.querySelector('i.fa-eye');
    });
    if (manualAnchors.length) return manualAnchors[0];

    const candidates = Array.from(cell.querySelectorAll(
      'a, button, [role="button"], input[type="button"], input[type="submit"], .btn, i, svg, span, img, [class*="eye"], [title], [aria-label]'
    )).filter(isEyeCandidateUsable);

    let best = null;
    let bestScore = 0;
    for (const element of candidates) {
      const score = scoreEyeCandidate(element);
      if (score > bestScore) {
        best = element;
        bestScore = score;
      }
    }
    if (best) {
      return findClickableWithin(best, cell) || best;
    }

    const directClickables = Array.from(cell.querySelectorAll(
      'a, button, [role="button"], input[type="button"], input[type="submit"], .btn'
    )).filter(isEyeCandidateUsable);
    if (directClickables.length) {
      return directClickables[0];
    }

    const firstIcon = Array.from(cell.querySelectorAll('i, svg, span, img')).filter(isEyeCandidateUsable)[0];
    if (firstIcon) {
      return findClickableWithin(firstIcon, cell) || firstIcon;
    }

    if (cell !== cells[lastIndex]) {
      return findEyeControl(row, lastIndex);
    }
    return null;
  }

  function getRowKey(row, eye, info, rowIndex) {
    const attrs = ['id', 'data-id', 'data-row-id', 'data-key', 'data-code', 'data-record-id'];

    function getAttrKey(element, prefix) {
      if (!element || !element.getAttribute) return '';
      for (const attr of attrs) {
        const value = normalizeText(element.getAttribute(attr) || '');
        if (value) return prefix + ':' + attr + ':' + value;
      }
      return '';
    }

    const rowAttrKey = getAttrKey(row, 'row');
    if (rowAttrKey) return rowAttrKey;

    let eyeAnchor = eye && eye.closest ? eye.closest('a') : null;
    if (eyeAnchor && row.contains && !row.contains(eyeAnchor)) {
      eyeAnchor = null;
    }
    for (const element of [eye, eyeAnchor]) {
      if (!element || !element.getAttribute) continue;
      const elementAttrKey = getAttrKey(element, 'eye');
      if (elementAttrKey) return elementAttrKey;
      const href = normalizeText(element.getAttribute('href') || '');
      if (href && href !== '#' && !/^javascript:/i.test(href)) {
        return 'href:' + href;
      }
    }

    const rowLink = row.querySelector ? row.querySelector('a[href]') : null;
    if (rowLink) {
      const href = normalizeText(rowLink.getAttribute('href') || '');
      if (href && href !== '#' && !/^javascript:/i.test(href)) {
        return 'href:' + href;
      }
    }

    const cells = row.cells || [];
    const keyParts = [];
    for (let index = 0; index < 3 && index < cells.length; index++) {
      keyParts.push(normalizeText(cells[index].innerText || cells[index].textContent || ''));
    }
    if (keyParts.some(function (part) { return !!part; })) {
      return keyParts.join('|');
    }
    return 'row-index:' + rowIndex;
  }

  function getScopeId(input) {
    let scope = null;
    try {
      scope = input.form || input.closest('table') || document;
    } catch (error) {
      scope = document;
    }
    if (!scopeIds.has(scope)) {
      scopeIds.set(scope, ++scopeCounter);
    }
    return scopeIds.get(scope);
  }

  function parseCriterionNumber(text) {
    const match = /^\s*(\d+(?:\.\d+)*)/.exec(text || '');
    if (!match) return { raw: '', parts: [] };
    const raw = match[1];
    return { raw: raw, parts: raw.split('.') };
  }

  function getParentPrefix(parts) {
    if (!parts || parts.length < 3) return null;
    return parts.slice(0, -1).join('.');
  }

  function parseTable(rows, colIndex, warnings) {
    const sections = [];
    const radioGroupMap = new Map();
    let currentSection = null;
    let sectionCounter = 0;
    let skippedNonPositiveCheckboxes = 0;
    let skippedMissingEvidence = 0;
    let rowFallbackGroups = 0;

    rows.forEach(function (row, rowIndex) {
      const cells = row.cells;
      if (!cells || cells.length < 2) return;

      const sectionInfo = detectSectionHeader(row);
      if (sectionInfo) {
        if (sectionInfo.warning) {
          warnings.push(sectionInfo.warning);
        }
        if (sectionInfo.header) {
          currentSection = {
            id: ++sectionCounter,
            title: sectionInfo.header.title,
            cap: sectionInfo.header.cap,
            checkboxes: [],
            groups: []
          };
          sections.push(currentSection);
        }
        return;
      }

      if (!currentSection) return;
      if (cells.length < 6) return;

      const targetCell = cells[colIndex];
      if (!targetCell) return;
      const input = targetCell.querySelector('input[type="checkbox"], input[type="radio"]');
      if (!input || input.disabled) return;

      const scoreText = normalizeText(cells[1].innerText || cells[1].textContent || '');
      const scoreMatch = SCORE_RE.exec(scoreText);
      if (!scoreMatch) return;
      const score = parseInt(scoreMatch[1], 10);
      if (!Number.isFinite(score)) return;

      const type = String(input.type || '').toLowerCase();
      if (type !== 'checkbox' && type !== 'radio') return;

      const criterionText = normalizeText(cells[0].innerText || cells[0].textContent || '');
      const numberInfo = parseCriterionNumber(criterionText);
      const evidence = getRowEvidenceStatus(row);
      const criterion = {
        input: input,
        type: type,
        score: score,
        section: currentSection,
        numberRaw: numberInfo.raw,
        parts: numberInfo.parts,
        missingEvidence: evidence.missingEvidence
      };

      if (type === 'checkbox') {
        if (score > 0) {
          if (criterion.missingEvidence) {
            skippedMissingEvidence++;
          }
          currentSection.checkboxes.push(criterion);
        } else {
          skippedNonPositiveCheckboxes++;
        }
        return;
      }

      const name = input.getAttribute('name') || '';
      const scopeId = getScopeId(input);
      let groupKey;
      let groupKind;

      if (name) {
        groupKey = scopeId + '|name|' + name;
        groupKind = 'name';
      } else {
        const parentPrefix = getParentPrefix(numberInfo.parts);
        if (parentPrefix) {
          groupKey = scopeId + '|section|' + currentSection.id + '|prefix|' + parentPrefix;
          groupKind = 'prefix';
        } else {
          groupKey = scopeId + '|section|' + currentSection.id + '|row|' + rowIndex;
          groupKind = 'row';
        }
      }

      let group = radioGroupMap.get(groupKey);
      if (!group) {
        group = {
          key: groupKey,
          kind: groupKind,
          name: name,
          options: [],
          prechecked: [],
          sections: new Set(),
          choices: [],
          forced: false,
          local: true,
          section: null
        };
        radioGroupMap.set(groupKey, group);
      }

      group.options.push(criterion);
      group.sections.add(currentSection);
      if (input.checked) {
        group.prechecked.push(criterion);
      }
    });

    const groups = Array.from(radioGroupMap.values());
    for (const group of groups) {
      const seenInputs = new Set();
      const validPrechecked = [];

      for (const option of group.prechecked) {
        if (seenInputs.has(option.input)) continue;
        seenInputs.add(option.input);
        if (option.missingEvidence) {
          skippedMissingEvidence++;
        } else {
          validPrechecked.push(option);
        }
      }
      group.forced = validPrechecked.length > 0;

      for (const option of validPrechecked) {
        group.choices.push(option);
      }
      for (const option of group.options) {
        if (seenInputs.has(option.input)) continue;
        if (option.score <= 0) continue;
        seenInputs.add(option.input);
        if (option.missingEvidence) {
          skippedMissingEvidence++;
        } else {
          group.choices.push(option);
        }
      }

      group.local = group.sections.size === 1;
      if (group.local) {
        group.section = Array.from(group.sections)[0];
        if (group.choices.length) {
          group.section.groups.push(group);
        }
      } else {
        warnings.push('Radio "' + group.name + '" xuất hiện ở nhiều mục lớn; được xử lý như một nhóm toàn cục (chỉ chọn tối đa 1 ô).');
      }

      if (group.kind === 'row') {
        rowFallbackGroups++;
      }
    }

    if (skippedNonPositiveCheckboxes > 0) {
      warnings.push('Bỏ qua ' + skippedNonPositiveCheckboxes + ' checkbox có điểm âm/0 khi tối ưu (vẫn bỏ tick nếu đang được chọn).');
    }
    if (rowFallbackGroups > 0) {
      warnings.push('Có ' + rowFallbackGroups + ' nhóm radio không name và không rõ tiền tố mục; đã gom theo từng dòng.');
    }

    return {
      sections: sections,
      groups: groups,
      skippedMissingEvidence: skippedMissingEvidence
    };
  }

  function buildSectionDP(section) {
    let dp = new Map([[0, null]]);

    function addChoices(choices, optional) {
      const next = optional ? new Map(dp) : new Map();
      for (const entry of dp) {
        const sum = entry[0];
        const chain = entry[1];
        for (const choice of choices) {
          const nextSum = sum + choice.score;
          if (!next.has(nextSum)) {
            next.set(nextSum, { prev: chain, choice: choice });
          }
        }
      }
      dp = next;
    }

    for (const criterion of section.checkboxes) {
      if (criterion.missingEvidence) continue;
      addChoices([{ kind: 'checkbox', input: criterion.input, score: criterion.score, criterion: criterion }], true);
    }

    for (const group of section.groups) {
      const validChoices = group.choices.filter(function (option) {
        return !option.missingEvidence;
      });
      if (!validChoices.length) continue;
      const choices = validChoices.map(function (option) {
        return {
          kind: 'radio',
          input: option.input,
          score: option.score,
          group: group
        };
      });
      addChoices(choices, !group.forced);
    }

    return dp;
  }

  function optimizeSelections(sections, groups, target, warnings) {
    const sectionDP = new Map();
    for (const section of sections) {
      sectionDP.set(section.id, buildSectionDP(section));
    }

    const globalGroups = groups.filter(function (group) {
      if (group.local) return false;
      return group.choices.some(function (option) {
        return !option.missingEvidence;
      });
    });

    const assignmentOptions = globalGroups.map(function (group) {
      const options = group.choices.filter(function (option) {
        return !option.missingEvidence;
      }).map(function (option) {
        return {
          option: option,
          group: group,
          input: option.input,
          score: option.score,
          section: option.section
        };
      });
      if (group.forced) return options;
      return [{ option: null, group: group, input: null, score: 0, section: null }].concat(options);
    });

    let combinationCount = 1;
    for (const options of assignmentOptions) {
      combinationCount *= options.length;
    }

    let fixedAssignments = null;
    if (combinationCount > MAX_GLOBAL_COMBINATIONS) {
      warnings.push('Có quá nhiều tổ hợp radio trùng name xuyên mục; chỉ thử phương án mặc định cho các nhóm đó.');
      fixedAssignments = [];
      for (let i = 0; i < globalGroups.length; i++) {
        const group = globalGroups[i];
        if (group.forced) {
          fixedAssignments.push(assignmentOptions[i][0] || null);
        } else {
          fixedAssignments.push(null);
        }
      }
    }

    let bestResult = null;

    function evaluate(assignment) {
      const fixedBySection = new Map();
      let fixedTotal = 0;
      for (const entry of assignment) {
        if (!entry || !entry.option) continue;
        fixedTotal += entry.score;
        const sectionId = entry.section.id;
        fixedBySection.set(sectionId, (fixedBySection.get(sectionId) || 0) + entry.score);
      }

      const budget = target - fixedTotal;
      let combined = new Map([[0, null]]);

      for (const section of sections) {
        const fixed = fixedBySection.get(section.id) || 0;
        const remainCap = section.cap - fixed;
        const dp = sectionDP.get(section.id);
        const localOptions = [];
        for (const entry of dp) {
          if (entry[0] <= remainCap) {
            localOptions.push(entry);
          }
        }
        if (!localOptions.length) return;

        const next = new Map();
        for (const totalEntry of combined) {
          const totalSum = totalEntry[0];
          const comboChain = totalEntry[1];
          for (const localEntry of localOptions) {
            const localSum = localEntry[0];
            const chain = localEntry[1];
            const nextSum = totalSum + localSum;
            if (!next.has(nextSum)) {
              next.set(nextSum, {
                prev: comboChain,
                sectionId: section.id,
                chain: chain
              });
            }
          }
        }
        combined = next;
        if (!combined.size) return;
      }

      let bestLocal = null;
      for (const localTotal of combined.keys()) {
        if (localTotal > budget) continue;
        if (bestLocal === null || localTotal > bestLocal) {
          bestLocal = localTotal;
        }
      }
      if (bestLocal === null) return;

      const total = fixedTotal + bestLocal;
      if (bestResult === null || total > bestResult.total) {
        bestResult = {
          total: total,
          assignment: assignment.slice(),
          combinedChain: combined.get(bestLocal)
        };
      }
    }

    if (fixedAssignments) {
      evaluate(fixedAssignments);
    } else if (assignmentOptions.length === 0) {
      evaluate([]);
    } else {
      const current = new Array(assignmentOptions.length);
      const visit = function (index) {
        if (index === assignmentOptions.length) {
          evaluate(current);
          return;
        }
        for (const entry of assignmentOptions[index]) {
          current[index] = entry;
          visit(index + 1);
        }
      };
      visit(0);
    }

    if (!bestResult) return null;

    const selectedCheckboxes = [];
    const selectedRadioByGroup = new Map();
    const sectionChains = new Map();

    let comboNode = bestResult.combinedChain;
    while (comboNode) {
      sectionChains.set(comboNode.sectionId, comboNode.chain);
      comboNode = comboNode.prev;
    }

    for (const section of sections) {
      let chain = sectionChains.get(section.id);
      while (chain) {
        const choice = chain.choice;
        if (choice.kind === 'checkbox') {
          selectedCheckboxes.push(choice.criterion);
        } else if (choice.kind === 'radio') {
          selectedRadioByGroup.set(choice.group, choice.input);
        }
        chain = chain.prev;
      }
    }

    for (let i = 0; i < globalGroups.length; i++) {
      const entry = bestResult.assignment[i];
      if (entry && entry.option) {
        selectedRadioByGroup.set(entry.group, entry.input);
      }
    }

    return {
      total: bestResult.total,
      target: target,
      exact: bestResult.total === target,
      bestEffort: bestResult.total < target,
      selectedCheckboxes: selectedCheckboxes,
      selectedRadioByGroup: selectedRadioByGroup
    };
  }

  async function applySelections(rows, colIndex, groups, result, warnings) {
    const summary = {
      clearedCheckboxes: 0,
      clearedMissingRadios: 0,
      failedClears: 0,
      tickedCheckboxes: 0,
      failedCheckboxes: 0,
      failedRadios: 0,
      selectedRadioGroups: 0,
      stopped: false
    };
    const tickedDetails = [];
    let clickCount = 0;

    async function setCheckedPaced(input, desired) {
      if (state.stopRequested) return false;
      if (!input || input.disabled || !input.isConnected) return false;
      if (desired && isInputInMissingEvidenceRow(input)) return false;
      if (input.checked === desired) return true;
      if (clickCount > 0) {
        await waitWithCancel(50, 150);
      }
      if (state.stopRequested) return false;
      clickCount++;
      return setChecked(input, desired);
    }

    for (const row of rows) {
      if (state.stopRequested) {
        summary.stopped = true;
        return summary;
      }
      const cells = row.cells;
      if (!cells) continue;
      const cell = cells[colIndex];
      if (!cell) continue;
      const boxes = cell.querySelectorAll('input[type="checkbox"]');
      for (const box of boxes) {
        if (state.stopRequested) {
          summary.stopped = true;
          return summary;
        }
        if (box.disabled || !box.checked) continue;
        const cleared = await setCheckedPaced(box, false);
        if (state.stopRequested) {
          summary.stopped = true;
          return summary;
        }
        if (cleared) {
          summary.clearedCheckboxes++;
        } else {
          summary.failedClears++;
        }
      }
      if (isRowMissingEvidence(row)) {
        const radios = cell.querySelectorAll('input[type="radio"]');
        for (const radio of radios) {
          if (state.stopRequested) {
            summary.stopped = true;
            return summary;
          }
          if (radio.disabled || !radio.checked) continue;
          const cleared = await setCheckedPaced(radio, false);
          if (state.stopRequested) {
            summary.stopped = true;
            return summary;
          }
          if (cleared) {
            summary.clearedMissingRadios++;
          } else {
            summary.failedClears++;
          }
        }
      }
    }

    for (const criterion of result.selectedCheckboxes) {
      if (state.stopRequested) {
        summary.stopped = true;
        return summary;
      }
      const input = criterion && criterion.input;
      if (!input || !input.isConnected || input.disabled) {
        summary.failedCheckboxes++;
        continue;
      }
      if (criterion.missingEvidence || isInputInMissingEvidenceRow(input)) {
        continue;
      }
      const ticked = await setCheckedPaced(input, true);
      if (state.stopRequested) {
        summary.stopped = true;
        return summary;
      }
      if (!ticked) {
        summary.failedCheckboxes++;
      } else {
        summary.tickedCheckboxes++;
        tickedDetails.push({
          code: criterion.numberRaw || '(không mã)',
          score: criterion.score,
          id: input.id || '(không id)',
          checked: input.checked
        });
      }
    }

    for (const group of groups) {
      if (state.stopRequested) {
        summary.stopped = true;
        return summary;
      }
      const selectedInput = result.selectedRadioByGroup.get(group) || null;
      if (selectedInput) {
        let selectedOk = false;
        if (selectedInput.isConnected && !selectedInput.disabled) {
          selectedOk = await setCheckedPaced(selectedInput, true);
          if (state.stopRequested) {
            summary.stopped = true;
            return summary;
          }
        }
        if (selectedOk) {
          summary.selectedRadioGroups++;
          for (const option of group.options) {
            if (option.input === selectedInput) continue;
            if (option.input.checked) {
              const cleared = await setCheckedPaced(option.input, false);
              if (state.stopRequested) {
                summary.stopped = true;
                return summary;
              }
              if (!cleared) {
                warnings.push('Không bỏ chọn được radio cũ trong nhóm ' + (group.name ? '"' + group.name + '"' : 'không name') + '.');
              }
            }
          }
        } else {
          summary.failedRadios++;
        }
      } else {
        for (const option of group.options) {
          if (state.stopRequested) {
            summary.stopped = true;
            return summary;
          }
          if (option.input.checked) {
            const cleared = await setCheckedPaced(option.input, false);
            if (state.stopRequested) {
              summary.stopped = true;
              return summary;
            }
            if (!cleared) {
              warnings.push('Không bỏ chọn được radio không thuộc lựa chọn trong nhóm ' + (group.name ? '"' + group.name + '"' : 'không name') + '.');
            }
          }
        }
      }
    }

    if (DEBUG) console.log('[DRL Helper] Danh sách ô đã tick:', tickedDetails);
    return summary;
  }

  function computeActualTotals(rows, colIndex) {
    const sections = [];
    let current = null;

    for (const row of rows) {
      const cells = row.cells;
      if (!cells || cells.length < 2) continue;

      const sectionInfo = detectSectionHeader(row);
      if (sectionInfo) {
        if (sectionInfo.header) {
          current = {
            title: sectionInfo.header.title,
            cap: sectionInfo.header.cap,
            total: 0
          };
          sections.push(current);
        }
        continue;
      }

      if (!current || cells.length < 6) continue;
      const targetCell = cells[colIndex];
      if (!targetCell) continue;
      const input = targetCell.querySelector('input[type="checkbox"], input[type="radio"]');
      if (!input || input.disabled || !input.checked) continue;

      const scoreText = normalizeText(cells[1].innerText || cells[1].textContent || '');
      const scoreMatch = SCORE_RE.exec(scoreText);
      if (!scoreMatch) continue;
      const score = parseInt(scoreMatch[1], 10);
      if (!Number.isFinite(score)) continue;
      current.total += score;
    }

    let total = 0;
    for (const section of sections) {
      total += section.total;
    }
    return { sections: sections, total: total };
  }

  function formatWarnings(warnings) {
    if (!warnings.length) return '';
    const unique = Array.from(new Set(warnings));
    const shown = unique.slice(0, 8);
    const rest = unique.length > shown.length ? '\n- ... và ' + (unique.length - shown.length) + ' cảnh báo khác' : '';
    return '\nCảnh báo:\n' + shown.map(function (warning) {
      return '- ' + warning;
    }).join('\n') + rest;
  }

  async function processTable(rows, colIndex, target, columnKey) {
    const warnings = [];
    const parsed = parseTable(rows, colIndex, warnings);

    if (!parsed.sections.length) {
      return {
        ok: false,
        message: 'Không tìm thấy mục điểm hợp lệ trong bảng.' + formatWarnings(warnings)
      };
    }

    const result = optimizeSelections(parsed.sections, parsed.groups, target, warnings);
    if (!result) {
      return {
        ok: false,
        message: 'Không tìm được tổ hợp điểm hợp lệ ≤ ' + target + ' điểm (kiểm tra radio đang chọn sẵn/trần mục).' + formatWarnings(warnings)
      };
    }

    const summary = await applySelections(rows, colIndex, parsed.groups, result, warnings);
    if (summary.stopped || state.stopRequested) {
      return { ok: false, stopped: true, message: 'Đã dừng theo yêu cầu.' };
    }
    const actual = computeActualTotals(rows, colIndex);
    const lines = [];
    const columnLabel = COL_LABELS[columnKey] || String(columnKey);

    lines.push('Đã auto tick cột ' + columnLabel + '.');
    if (result.total === target) {
      lines.push('Mục tiêu: ' + result.total + '/' + target + ' điểm.');
    } else if (parsed.skippedMissingEvidence > 0) {
      lines.push('Mục tiêu: ' + target + 'đ (Không đủ mục có minh chứng → đã chọn cao nhất: ' + result.total + 'đ).');
    } else {
      lines.push('Mục tiêu: ' + result.total + '/' + target + ' điểm (đã chọn tổng cao nhất ≤ ' + target + ').');
    }
    if (actual.total !== result.total) {
      lines.push('Tổng thực tế sau khi tick: ' + actual.total + ' điểm (dự kiến ' + result.total + ').');
    } else {
      lines.push('Tổng thực tế sau khi tick: ' + actual.total + ' điểm.');
    }
    lines.push('Checkbox: bỏ tick ' + summary.clearedCheckboxes + ' ô cũ, tick ' + summary.tickedCheckboxes + ' ô.');
    if (result.selectedRadioByGroup.size > 0) {
      lines.push('Radio: chọn ' + result.selectedRadioByGroup.size + ' nhóm.');
    }
    if (parsed.skippedMissingEvidence > 0) {
      lines.push('Bỏ qua ' + parsed.skippedMissingEvidence + ' mục chưa có minh chứng (>>Bổ sung minh chứng<<).');
    }
    lines.push('Theo mục:');
    for (const section of actual.sections) {
      let line = '- ' + shortenTitle(section.title, 55) + ': ' + section.total + '/' + section.cap;
      if (section.total > section.cap) {
        line += ' (VƯỢT TRẦN)';
      }
      lines.push(line);
    }
    if (summary.failedClears || summary.failedCheckboxes || summary.failedRadios) {
      lines.push('Có lỗi thao tác: ' + summary.failedClears + ' bỏ tick checkbox, ' + summary.failedCheckboxes + ' tick checkbox, ' + summary.failedRadios + ' nhóm radio thất bại.');
    }

    const ok = !summary.failedClears &&
      !summary.failedCheckboxes &&
      !summary.failedRadios &&
      actual.total === result.total;

    return { ok: ok, message: lines.join('\n') + formatWarnings(warnings) };
  }

  Object.assign(DRLHelper, {
    findTableHeaderInfo: findTableHeaderInfo,
    findListTable: findListTable,
    getListDataRows: getListDataRows,
    isIncompleteStatus: isIncompleteStatus,
    findEyeControl: findEyeControl,
    getRowKey: getRowKey,
    parseTable: parseTable,
    buildSectionDP: buildSectionDP,
    optimizeSelections: optimizeSelections,
    applySelections: applySelections,
    computeActualTotals: computeActualTotals,
    processTable: processTable
  });
})();
