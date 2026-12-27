// UI Shadow DOM, kéo thả panel, Alt+D và state machine điều phối batch SV/Lớp/Khoa.
(function () {
  'use strict';

  const DRLHelper = window.DRLHelper = window.DRLHelper || {};

  const {
    ROOT_SELECTOR,
    COLS,
    COL_LABELS,
    DEFAULT_TARGET,
    AUTO_BATCH_DONE_MESSAGE,
    DEBUG,
    state,
    normalizeText,
    waitWithCancel,
    clickElement,
    loadBatchActive,
    saveBatchActive,
    isFacultyColumn,
    loadBatchConfig,
    saveBatchConfig,
    loadProcessedKeys,
    saveProcessedKeys,
    hasDetailElement,
    getRowStatusText,
    shortenTitle,
    findPageButtonByText,
    loadFacultyEvidenceList,
    clearFacultyEvidenceList,
    loadFacultyReviewList,
    clearFacultyReviewList,
    loadFacultyProcessedMssv,
    saveFacultyProcessedMssv,
    loadFacultyPendingStudent,
    saveFacultyPendingStudent,
    clearFacultyPendingStudent,
    loadFacultyBatchStats,
    saveFacultyBatchStats,
    loadPanelPosition,
    savePanelPosition,
    loadPanelHidden,
    savePanelHidden,
    loadAutoSavePreference,
    saveAutoSavePreference,
    findListTable,
    getListDataRows,
    isIncompleteStatus,
    findEyeControl,
    getRowKey,
    processTable,
    findFacultyListInfo,
    extractFacultyStudent,
    findFacultyActionControl,
    applyFacultyRules,
    buildFacultyCsv,
    upsertFacultyEvidence,
    getFacultyStatusReviewReason,
    getFacultyScoreReviewReasons,
    recordFacultyReview,
    exportFacultyReviewCsv
  } = DRLHelper;

  let panelMounted = false;

  function getRowLabel(row, info) {
    const cells = row && row.cells || [];
    let firstText = '';
    for (let index = 0; index < Math.min(cells.length, info.statusIndex); index++) {
      if (index === info.actionIndex) continue;
      const text = normalizeText(cells[index].innerText || cells[index].textContent || '');
      if (text) {
        firstText = text;
        break;
      }
    }
    const status = getRowStatusText(row, info.statusIndex);
    const parts = [];
    if (firstText) parts.push(shortenTitle(firstText, 30));
    if (status) parts.push(status);
    return parts.join(' - ') || 'chưa rõ';
  }

  function mountPanel() {
    if (panelMounted) return;
    if (document.getElementById('drl-helper') || document.querySelector('drl-helper-panel')) {
      panelMounted = true;
      return;
    }
    panelMounted = true;

    const host = document.createElement('drl-helper-panel');
    host.id = 'drl-helper';
    host.style.cssText = 'all: initial; position: fixed; top: 16px; right: 16px; z-index: 2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .panel { width: 320px; max-width: calc(100vw - 32px); padding: 12px; border-radius: 10px; border: 1px solid #d0d7de; background: #fff; box-shadow: 0 8px 24px rgba(0,0,0,.18); font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2328; }
        .titlebar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; cursor: move; user-select: none; -webkit-user-select: none; touch-action: none; }
        .titlebar h2 { margin: 0; flex: 1; min-width: 0; font-size: 14px; font-weight: 700; }
        .titlebar-actions { display: flex; gap: 4px; flex: 0 0 auto; }
        .toggle-btn { width: 22px; height: 22px; flex: 0 0 22px; padding: 0; border: 1px solid #d0d7de; border-radius: 4px; background: #f6f8fa; color: #1f2328; font-size: 14px; font-weight: 700; line-height: 1; cursor: pointer; }
        .toggle-btn:hover:not(:disabled) { background: #eaeef2; }
        #close:hover:not(:disabled) { background: #fee2e2; color: #b91c1c; }
        :host(.panel-hidden) .panel { display: none; }
        .panel.collapsed #body { display: none; }
        .row { display: flex; gap: 8px; align-items: flex-end; margin-bottom: 8px; }
        .field { flex: 1; min-width: 0; }
        label { display: block; font-size: 12px; color: #57606a; margin-bottom: 4px; }
        input, select { width: 100%; padding: 6px 8px; border: 1px solid #d0d7de; border-radius: 6px; font-family: inherit; font-size: 13px; color: #1f2328; background: #fff; }
        button { width: 100%; padding: 8px 10px; border: 0; border-radius: 6px; background: #0969da; color: #fff; font-family: inherit; font-size: 13px; font-weight: 600; line-height: 1.2; cursor: pointer; }
        button:hover:not(:disabled) { background: #0550ae; }
        button:disabled, select:disabled { opacity: .55; cursor: not-allowed; }
        .action-row { display: flex; gap: 8px; margin-bottom: 8px; }
        .panel.collapsed .action-row { margin-bottom: 0; }
        #run { flex: 1; margin-bottom: 0; }
        #stop { flex: 0 0 auto; width: 72px; background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; }
        #stop:hover:not(:disabled) { background: #fecaca; }
        .option-row { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; font-size: 12px; color: #57606a; cursor: pointer; user-select: none; }
        #autoSaveToggle { width: auto; margin: 0; padding: 0; flex: 0 0 auto; }
        #status { white-space: pre-line; margin-top: 10px; padding: 8px; border-radius: 6px; background: #f6f8fa; font-size: 12px; line-height: 1.5; max-height: 280px; overflow: auto; }
        #status:empty { display: none; }
        #launcher { display: none; position: fixed; right: 16px; bottom: 16px; width: auto; height: auto; margin: 0; padding: 6px 10px; border: 1px solid #d0d7de; border-radius: 999px; background: #fff; color: #1f2328; font: 700 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.12); opacity: .6; cursor: pointer; }
        #launcher:hover { opacity: 1; }
        :host(.panel-hidden) #launcher { display: inline-flex; align-items: center; justify-content: center; }
        select:disabled { background: #f6f8fa; }
        .faculty-section { margin-top: 10px; padding-top: 10px; border-top: 1px solid #eaeef2; }
        .faculty-section.is-hidden { display: none; }
        #facultyEvidenceSummary { margin: 0 0 8px; font-size: 12px; color: #57606a; }
        .faculty-buttons { display: flex; gap: 8px; align-items: center; }
        .faculty-buttons button { flex: 1 1 0; white-space: nowrap; padding: 6px 10px; min-width: 0; text-align: center; width: auto; font-size: 12px; border: 1px solid transparent; }
        #facultyExportCsv { background: #1f883d; border-color: #1f883d; }
        #facultyExportCsv:hover:not(:disabled) { background: #1a7f37; border-color: #1a7f37; }
        #facultyClearList { background: #fee2e2; color: #b91c1c; border-color: #fecaca; }
        #facultyClearList:hover:not(:disabled) { background: #fecaca; border-color: #fecaca; }
        #facultyReviewSummary { margin: 8px 0; font-size: 12px; color: #57606a; }
        .faculty-buttons + .faculty-buttons { margin-top: 8px; }
        #facultyExportReviewCsv { background: #f6f8fa; color: #57606a; border-color: #d0d7de; }
        #facultyExportReviewCsv.is-active { background: #9a6700; color: #fff; border-color: #9a6700; }
        #facultyExportReviewCsv.is-active:hover:not(:disabled) { background: #7d5100; border-color: #7d5100; }
      </style>
      <div class="panel" id="panel">
        <div class="titlebar" id="titlebar">
          <h2>Auto tick điểm rèn luyện</h2>
          <div class="titlebar-actions">
            <button class="toggle-btn" id="toggle" type="button" aria-label="Thu gọn" aria-expanded="true" title="Thu gọn">−</button>
            <button class="toggle-btn" id="close" type="button" aria-label="Đóng" title="Đóng (Alt+D)">×</button>
          </div>
        </div>
        <div class="row" id="topRow">
          <div class="field">
            <label for="target">Điểm mục tiêu</label>
            <input id="target" type="number" min="0" step="1" value="${DEFAULT_TARGET}">
          </div>
          <div class="field">
            <label for="column">Cột đích</label>
            <select id="column">
              <option value="SV" selected>SV</option>
              <option value="Lop">Lớp</option>
              <option value="Khoa">Khoa</option>
            </select>
          </div>
        </div>
        <div class="action-row" id="actionRow">
          <button id="run" type="button" disabled>Auto tick</button>
          <button id="stop" type="button" disabled>Dừng</button>
        </div>
        <div id="body">
          <label class="option-row" for="autoSaveToggle">
            <input id="autoSaveToggle" type="checkbox">
            <span>Tự động lưu và quay lại sau khi tick</span>
          </label>
          <div class="faculty-section is-hidden" id="facultySection">
            <div id="facultyEvidenceSummary">Có minh chứng: 0 SV</div>
            <div class="faculty-buttons">
              <button id="facultyExportCsv" type="button">Xuất CSV</button>
              <button id="facultyClearList" type="button">Xóa danh sách</button>
            </div>
            <div id="facultyReviewSummary">Cần kiểm tra: 0 SV</div>
            <div class="faculty-buttons">
              <button id="facultyExportReviewCsv" type="button" disabled>Xuất CSV kiểm tra</button>
            </div>
          </div>
          <div id="status" role="status">Đang chờ bảng điểm...</div>
        </div>
      </div>
      <button id="launcher" type="button" aria-label="Mở bảng điều khiển" title="Mở bảng điều khiển (Alt+D)">ĐRL</button>
    `;

    (document.body || document.documentElement).appendChild(host);

    const runButton = shadow.getElementById('run');
    const stopButton = shadow.getElementById('stop');
    const statusBox = shadow.getElementById('status');
    const targetInput = shadow.getElementById('target');
    const columnSelect = shadow.getElementById('column');
    const panel = shadow.getElementById('panel');
    const titlebar = shadow.getElementById('titlebar');
    const toggleButton = shadow.getElementById('toggle');
    const closeButton = shadow.getElementById('close');
    const launcherButton = shadow.getElementById('launcher');
    const autoSaveToggle = shadow.getElementById('autoSaveToggle');
    const facultySection = shadow.getElementById('facultySection');
    const facultyEvidenceSummary = shadow.getElementById('facultyEvidenceSummary');
    const facultyExportButton = shadow.getElementById('facultyExportCsv');
    const facultyClearButton = shadow.getElementById('facultyClearList');
    const facultyReviewSummary = shadow.getElementById('facultyReviewSummary');
    const facultyExportReviewButton = shadow.getElementById('facultyExportReviewCsv');

    let actionBusy = false;
    let isSaving = false;
    let saveSubmitted = false;
    let awaitingListReturn = false;
    let batchActive = loadBatchActive();
    let batchConfig = loadBatchConfig();
    if (batchConfig && COLS[batchConfig.columnKey]) {
      columnSelect.value = batchConfig.columnKey;
    }
    targetInput.value = String(batchConfig ? batchConfig.target : DEFAULT_TARGET);
    let facultyProcessedMssv = loadFacultyProcessedMssv();
    let facultyStats = loadFacultyBatchStats();
    let batchPhase = 'idle';
    let detailAutoHandled = false;
    let processedKeys = loadProcessedKeys();
    let reconcileTimer = null;
    let lastPageMode = '';
    let batchToken = 0;

    function setStatus(message) {
      statusBox.textContent = message;
    }

    function appendStatus(message) {
      const current = statusBox.textContent || '';
      statusBox.textContent = current ? current + '\n' + message : message;
    }

    function setBusy(busy) {
      actionBusy = busy;
      runButton.disabled = busy;
      stopButton.disabled = !busy;
      syncFacultyControls();
    }

    function lockRunAndStop(keepStopEnabled) {
      runButton.disabled = true;
      if (!keepStopEnabled) {
        stopButton.disabled = true;
      }
    }

    function hasScoreTable() {
      return !!document.querySelector(ROOT_SELECTOR);
    }

    function waitForScoreTableToLeave(maxWaitMs) {
      return new Promise(function (resolve) {
        if (!hasScoreTable()) {
          resolve();
          return;
        }
        let timer = null;
        const observer = new MutationObserver(function () {
          if (!hasScoreTable()) {
            finish();
          }
        });
        function finish() {
          observer.disconnect();
          if (timer !== null) window.clearTimeout(timer);
          resolve();
        }
        timer = window.setTimeout(finish, maxWaitMs);
        observer.observe(document.documentElement, { childList: true, subtree: true });
      });
    }

    function writeBatchActive(active) {
      batchActive = !!active;
      saveBatchActive(batchActive);
    }

    function endBatchMode() {
      batchToken++;
      writeBatchActive(false);
      batchPhase = 'idle';
      detailAutoHandled = false;
      clearFacultyPendingStudent();
      syncFacultyControls();
    }

    function renderFacultyEvidenceSummary() {
      const list = loadFacultyEvidenceList();
      if (facultyEvidenceSummary) {
        facultyEvidenceSummary.textContent = 'Có minh chứng: ' + list.length + ' SV';
      }
      return list;
    }

    function syncFacultyReviewButton() {
      const hasItems = loadFacultyReviewList().length > 0;
      const locked = actionBusy || isSaving || batchActive;
      if (facultyExportReviewButton) {
        facultyExportReviewButton.classList.toggle('is-active', hasItems);
        facultyExportReviewButton.disabled = !hasItems || locked;
      }
    }

    function renderFacultyReviewSummary() {
      const list = loadFacultyReviewList();
      const uniqueCount = new Set(list.map(function (item) {
        return item.mssv;
      })).size;
      if (facultyReviewSummary) {
        facultyReviewSummary.textContent = 'Cần kiểm tra: ' + uniqueCount + ' SV';
      }
      syncFacultyReviewButton();
      return list;
    }

    function addFacultyReview(student, reason) {
      const result = recordFacultyReview(student, reason);
      if (result && result.added) renderFacultyReviewSummary();
      return result;
    }

    function syncFacultyControls() {
      const locked = actionBusy || isSaving || batchActive;
      const isFaculty = isFacultyColumn(columnSelect.value);
      if (facultySection) {
        facultySection.classList.toggle('is-hidden', !isFaculty);
      }
      if (columnSelect) {
        columnSelect.disabled = locked;
      }
      if (facultyClearButton) facultyClearButton.disabled = locked;
      if (facultyExportButton) facultyExportButton.disabled = false;
      syncFacultyReviewButton();
    }

    function addFacultyProcessedMssv(mssv) {
      const key = normalizeText(mssv);
      if (!key) return;
      facultyProcessedMssv.add(key);
      saveFacultyProcessedMssv(facultyProcessedMssv);
    }

    function formatFacultyStudentLabel(student) {
      const parts = [];
      const mssv = normalizeText(student && student.mssv);
      const hoTen = normalizeText(student && student.hoTen);
      if (mssv) parts.push(mssv);
      if (hoTen) parts.push(shortenTitle(hoTen, 30));
      return parts.join(' - ') || 'chưa rõ';
    }

    function getFacultyFlowFailureReason(flow) {
      const reason = flow && flow.reason;
      if (reason === 'save-disabled') return 'Lỗi/bỏ qua: nút "Lưu kết quả" bị disabled';
      if (reason === 'save-not-found') return 'Lỗi/bỏ qua: không tìm thấy nút "Lưu kết quả"';
      if (reason === 'save-error') return 'Lỗi/bỏ qua: không bấm được nút "Lưu kết quả"';
      if (reason === 'back-disabled') return 'Lỗi/bỏ qua: nút "Quay lại" bị disabled';
      if (reason === 'back-not-found') return 'Lỗi/bỏ qua: không tìm thấy nút "Quay lại"';
      if (reason === 'back-error') return 'Lỗi/bỏ qua: không bấm được nút "Quay lại"';
      if (reason === 'error') return 'Lỗi/bỏ qua: lỗi khi lưu và quay lại';
      return 'Lỗi/bỏ qua: không lưu và quay lại được';
    }

    function markFacultySkipped(student, reason) {
      if (student && student.mssv) addFacultyProcessedMssv(student.mssv);
      facultyStats.skipped++;
      saveFacultyBatchStats(facultyStats);
      if (DEBUG) console.log('[DRL Helper] Bỏ qua SV Khoa:', normalizeText(student && student.mssv), reason || '');
    }

    function buildFacultyCompletionMessage(prefix) {
      const lines = [];
      if (prefix) lines.push(prefix);
      lines.push('Đã xử lý: ' + facultyStats.processed + ' SV');
      lines.push('Có minh chứng đã lưu: ' + facultyStats.evidence + ' SV');
      lines.push('Bỏ qua: ' + facultyStats.skipped + ' SV');
      return lines.join('\n');
    }

    function finishFacultyBatch(prefix) {
      const message = buildFacultyCompletionMessage(prefix || 'Đã xử lý xong danh sách Khoa hiện tại.');
      endBatchMode();
      refreshReadyState(false);
      renderFacultyEvidenceSummary();
      setStatus(message);
    }

    function addProcessedKey(key) {
      if (!key) return;
      processedKeys.add(key);
      saveProcessedKeys(processedKeys);
    }

    function findNextActionableRow(info) {
      if (!info) {
        if (DEBUG) console.log('[DRL Helper Debug] findNextActionableRow result', null);
        return null;
      }
      const rows = getListDataRows(info);
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index];
        const cells = row.cells || [];
        if (cells.length < 2) {
          if (DEBUG) {
            console.log('[DRL Helper Debug] findNextActionableRow row', {
              index: index,
              cellCount: cells.length,
              skipped: 'too-few-cells'
            });
          }
          continue;
        }
        const lastIndex = cells.length - 1;
        const fallbackStatusIndex = Math.max(0, lastIndex - 1);

        let statusIndex = info.statusIndex;
        let status = '';
        if (Number.isInteger(statusIndex) && statusIndex >= 0 && statusIndex <= lastIndex) {
          status = getRowStatusText(row, statusIndex);
        }
        if (!isIncompleteStatus(status) && fallbackStatusIndex !== statusIndex) {
          const fallbackStatus = getRowStatusText(row, fallbackStatusIndex);
          if (isIncompleteStatus(fallbackStatus)) {
            statusIndex = fallbackStatusIndex;
            status = fallbackStatus;
          }
        }
        const incomplete = isIncompleteStatus(status);

        let actionIndex = info.actionIndex;
        let eye = null;
        if (Number.isInteger(actionIndex) && actionIndex >= 0 && actionIndex <= lastIndex) {
          eye = findEyeControl(row, actionIndex);
        }
        if (!eye && lastIndex !== actionIndex) {
          eye = findEyeControl(row, lastIndex);
          if (eye) actionIndex = lastIndex;
        }
        if (!Number.isInteger(actionIndex) || actionIndex < 0 || actionIndex > lastIndex) {
          actionIndex = lastIndex;
        }

        const rowInfo = {
          table: info.table,
          statusIndex: statusIndex,
          actionIndex: actionIndex
        };
        const key = getRowKey(row, eye, rowInfo, index);
        const isDone = !!(key && processedKeys.has(key));
        if (DEBUG) {
          console.log('[DRL Helper Debug] findNextActionableRow row', {
            index: index,
            cellCount: cells.length,
            statusIndex: statusIndex,
            statusText: status,
            isIncomplete: incomplete,
            actionIndex: actionIndex,
            eyeFound: !!eye,
            key: key,
            isDone: isDone
          });
        }
        if (!incomplete) continue;
        if (isDone) continue;

        const label = getRowLabel(row, rowInfo);
        if (!eye) {
          const missingResult = {
            type: 'missing-eye',
            row: row,
            key: key,
            status: status,
            label: label
          };
          if (DEBUG) {
            console.log('[DRL Helper Debug] findNextActionableRow result', {
              type: missingResult.type,
              key: missingResult.key,
              status: missingResult.status,
              label: missingResult.label
            });
          }
          return missingResult;
        }
        const candidateResult = {
          type: 'candidate',
          row: row,
          eye: eye,
          key: key,
          status: status,
          label: label
        };
        if (DEBUG) {
          console.log('[DRL Helper Debug] findNextActionableRow result', {
            type: candidateResult.type,
            key: candidateResult.key,
            status: candidateResult.status,
            label: candidateResult.label
          });
        }
        return candidateResult;
      }
      if (DEBUG) console.log('[DRL Helper Debug] findNextActionableRow result', null);
      return null;
    }

    function abortBatchForMissingEye(next) {
      endBatchMode();
      refreshReadyState(false);
      const label = next && next.label ? '\nDòng: ' + next.label : '';
      setStatus('Tìm thấy dòng Chờ lớp nhưng không tìm thấy nút icon con mắt ở cột Tác vụ.' + label);
    }

    function waitForDetailTable(maxWaitMs, token) {
      return new Promise(function (resolve) {
        if (hasScoreTable()) {
          resolve(true);
          return;
        }
        const start = Date.now();
        const timer = window.setInterval(function () {
          if (state.stopRequested || !batchActive || token !== batchToken) {
            window.clearInterval(timer);
            resolve(false);
            return;
          }
          if (hasScoreTable()) {
            window.clearInterval(timer);
            resolve(true);
            return;
          }
          if (Date.now() - start >= maxWaitMs) {
            window.clearInterval(timer);
            resolve(false);
          }
        }, 100);
      });
    }

    function completeBatch() {
      endBatchMode();
      refreshReadyState(false);
      setStatus(AUTO_BATCH_DONE_MESSAGE);
    }

    function startListBatch(target, columnKey) {
      batchToken++;
      processedKeys = new Set();
      saveProcessedKeys(processedKeys);
      batchConfig = { mode: 'standard', target: target, columnKey: columnKey };
      saveBatchConfig(batchConfig);
      writeBatchActive(true);
      batchPhase = 'idle';
      detailAutoHandled = false;
      awaitingListReturn = false;
      state.stopRequested = false;
      clearFacultyPendingStudent();
      setStatus('Bắt đầu tự động mở các phiếu chưa hoàn thành...');
      refreshReadyState(false);
      scheduleReconcile();
    }

    async function runListBatchStep() {
      if (!batchActive || actionBusy || isSaving || batchPhase !== 'idle') return;
      let info = findListTable();
      if (!info) return;
      const token = batchToken;

      batchPhase = 'opening';
      refreshReadyState(false);

      let next = findNextActionableRow(info);
      if (!next) {
        completeBatch();
        return;
      }
      if (next.type === 'missing-eye') {
        abortBatchForMissingEye(next);
        return;
      }

      setStatus('Đang chờ mở phiếu ' + next.label + '...');
      await waitWithCancel(800, 1500);
      if (token !== batchToken || state.stopRequested || !batchActive) {
        if (token === batchToken) {
          if (batchPhase === 'opening') batchPhase = 'idle';
          refreshReadyState(false);
        }
        return;
      }

      if (hasScoreTable()) {
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      info = findListTable();
      if (!info) {
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      next = findNextActionableRow(info);
      if (!next) {
        completeBatch();
        return;
      }
      if (next.type === 'missing-eye') {
        abortBatchForMissingEye(next);
        return;
      }

      addProcessedKey(next.key);
      setStatus('Đang mở phiếu ' + next.label + '...');
      const clicked = clickElement(next.eye);
      if (!clicked) {
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      const appeared = await waitForDetailTable(8000, token);
      if (token !== batchToken) return;
      batchPhase = 'idle';
      if (!batchActive) {
        refreshReadyState(false);
        return;
      }
      if (!appeared) {
        setStatus('Chưa thấy trang phiếu mở ra, đang thử phiếu tiếp theo...');
      }
      scheduleReconcile();
    }

    async function runDetailBatchIfNeeded() {
      if (!batchActive || detailAutoHandled || actionBusy || isSaving) return;
      if (batchPhase !== 'idle') return;
      if (!hasScoreTable()) return;

      const cfg = batchConfig || loadBatchConfig();
      if (isFacultyColumn(cfg.columnKey)) return;
      const target = Number(cfg.target);
      const columnKey = cfg.columnKey;
      const colIndex = COLS[columnKey];
      if (!Number.isInteger(target) || target < 0 || !colIndex) {
        endBatchMode();
        refreshReadyState(false);
        setStatus('Cấu hình tự động không hợp lệ, đã dừng tự động.');
        return;
      }

      detailAutoHandled = true;
      batchPhase = 'processing';
      state.stopRequested = false;
      targetInput.value = String(target);
      columnSelect.value = columnKey;
      actionBusy = true;
      isSaving = false;
      runButton.disabled = true;
      stopButton.disabled = false;
      let finalMessage = null;

      setStatus('Đang tự động tick điểm (mục tiêu ' + target + 'đ, cột ' + (COL_LABELS[columnKey] || columnKey) + ')...');

      try {
        const rows = Array.from(document.querySelectorAll(ROOT_SELECTOR));
        if (!rows.length) {
          endBatchMode();
          finalMessage = 'Không tìm thấy bảng điểm hợp lệ, đã dừng tự động.';
          return;
        }
        const outcome = await processTable(rows, colIndex, target, columnKey);
        if (state.stopRequested || !batchActive) {
          if (batchActive) endBatchMode();
          finalMessage = outcome && outcome.stopped
            ? 'Đã dừng theo yêu cầu.'
            : (outcome && outcome.message ? outcome.message : 'Đã dừng tự động xử lý phiếu.');
          return;
        }
        if (!outcome || !outcome.ok) {
          endBatchMode();
          finalMessage = (outcome && outcome.message ? outcome.message : 'Không thể tick điểm.') + '\nĐã dừng tự động xử lý các phiếu còn lại.';
          return;
        }

        setStatus(outcome.message);
        batchPhase = 'saving';
        const flow = await runSaveAndBackFlow({
          alreadyBusy: true,
          batchMode: true
        });
        if (!batchActive) {
          finalMessage = flow && flow.stopped ? 'Đã dừng theo yêu cầu.' : 'Đã dừng tự động xử lý phiếu.';
          return;
        }
        if (!flow || !flow.ok) {
          endBatchMode();
          finalMessage = flow && flow.stopped
            ? 'Đã dừng theo yêu cầu.'
            : 'Tự động lưu và quay lại thất bại, đã dừng tự động xử lý các phiếu còn lại.';
          return;
        }

        batchPhase = 'idle';
        setStatus('Đã lưu phiếu và quay lại danh sách, đang kiểm tra phiếu tiếp theo...');
      } catch (error) {
        console.error(error);
        if (batchActive) endBatchMode();
        finalMessage = 'Lỗi tự động xử lý phiếu: ' + (error && error.message ? error.message : String(error));
      } finally {
        batchPhase = 'idle';
        state.stopRequested = false;
        actionBusy = false;
        isSaving = false;
        if (host.isConnected) refreshReadyState(false);
        if (finalMessage) setStatus(finalMessage);
        scheduleReconcile();
      }
    }

    function findNextFacultyCandidate(info) {
      if (!info) return null;
      const rows = getListDataRows(info);
      for (const row of rows) {
        let student = null;
        try {
          student = extractFacultyStudent(row, info);
        } catch (error) {
          continue;
        }
        if (!student || !student.mssv) continue;
        if (facultyProcessedMssv.has(student.mssv)) continue;
        let control = null;
        try {
          control = findFacultyActionControl(row, info);
        } catch (error) {
          control = null;
        }
        if (!control) {
          return { type: 'missing-action', student: student, row: row };
        }
        return { type: 'candidate', student: student, row: row, control: control };
      }
      return null;
    }

    function findFacultyCandidateByMssv(info, mssv) {
      const targetMssv = normalizeText(mssv);
      if (!info || !targetMssv) return null;
      const rows = getListDataRows(info);
      for (const row of rows) {
        let student = null;
        try {
          student = extractFacultyStudent(row, info);
        } catch (error) {
          continue;
        }
        if (!student || student.mssv !== targetMssv) continue;
        let control = null;
        try {
          control = findFacultyActionControl(row, info);
        } catch (error) {
          control = null;
        }
        return { row: row, student: student, control: control };
      }
      return null;
    }

    function startFacultyBatch() {
      batchToken++;
      facultyProcessedMssv = new Set();
      saveFacultyProcessedMssv(facultyProcessedMssv);
      facultyStats = { processed: 0, evidence: 0, skipped: 0 };
      saveFacultyBatchStats(facultyStats);
      clearFacultyPendingStudent();
      clearFacultyEvidenceList();
      renderFacultyEvidenceSummary();
      columnSelect.value = 'Khoa';
      batchConfig = { mode: 'faculty', target: 0, columnKey: 'Khoa' };
      saveBatchConfig(batchConfig);
      writeBatchActive(true);
      batchPhase = 'idle';
      detailAutoHandled = false;
      awaitingListReturn = false;
      state.stopRequested = false;
      setStatus('Bắt đầu đánh giá hàng loạt cho Khoa...');
      refreshReadyState(false);
      scheduleReconcile();
    }

    async function runFacultyListStep() {
      if (!batchActive || actionBusy || isSaving || batchPhase !== 'idle') return;
      const cfg = batchConfig || loadBatchConfig();
      if (!cfg || !isFacultyColumn(cfg.columnKey)) return;
      let info = findFacultyListInfo();
      if (!info) return;
      const token = batchToken;

      batchPhase = 'opening';
      refreshReadyState(false);

      let next = null;
      while (batchActive && token === batchToken) {
        next = findNextFacultyCandidate(info);
        if (!next) {
          finishFacultyBatch('Đã xử lý xong danh sách Khoa hiện tại.');
          return;
        }
        if (next.type === 'candidate') break;
        addFacultyReview(next.student, 'Lỗi/bỏ qua: không tìm thấy nút mở phiếu ở cột Tác vụ');
        markFacultySkipped(next.student, 'không tìm thấy icon cây bút/nút mở phiếu ở cột Tác vụ');
        next = null;
      }
      if (!next || next.type !== 'candidate') {
        if (token === batchToken && batchPhase === 'opening') {
          batchPhase = 'idle';
          refreshReadyState(false);
        }
        return;
      }

      const student = next.student;
      const statusReviewReason = getFacultyStatusReviewReason(student.tinhTrang);
      if (statusReviewReason) addFacultyReview(student, statusReviewReason);
      if (!saveFacultyPendingStudent({
        mssv: student.mssv,
        hoTen: student.hoTen,
        lop: student.lop,
        tinhTrang: student.tinhTrang
      })) {
        addFacultyReview(student, 'Lỗi/bỏ qua: không lưu được thông tin tạm vào sessionStorage');
        markFacultySkipped(student, 'không lưu được thông tin tạm vào sessionStorage');
        batchPhase = 'idle';
        refreshReadyState(false);
        scheduleReconcile();
        return;
      }

      setStatus('Đang chờ mở phiếu ' + formatFacultyStudentLabel(student) + '...');
      await waitWithCancel(800, 1500);
      if (token !== batchToken || state.stopRequested || !batchActive) {
        if (token === batchToken) {
          if (batchPhase === 'opening') batchPhase = 'idle';
          refreshReadyState(false);
        }
        return;
      }

      if (hasScoreTable()) {
        clearFacultyPendingStudent();
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      info = findFacultyListInfo();
      if (!info) {
        clearFacultyPendingStudent();
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      const current = findFacultyCandidateByMssv(info, student.mssv);
      if (!current) {
        clearFacultyPendingStudent();
        batchPhase = 'idle';
        setStatus('Không còn thấy ' + formatFacultyStudentLabel(student) + ' trong danh sách Khoa, đang kiểm tra lại...');
        scheduleReconcile();
        return;
      }
      if (!current.control) {
        addFacultyReview(current.student, 'Lỗi/bỏ qua: không tìm thấy nút mở phiếu ở cột Tác vụ');
        markFacultySkipped(current.student, 'không tìm thấy icon cây bút/nút mở phiếu ở cột Tác vụ');
        clearFacultyPendingStudent();
        batchPhase = 'idle';
        scheduleReconcile();
        return;
      }

      addFacultyProcessedMssv(student.mssv);
      setStatus('Đang mở phiếu ' + formatFacultyStudentLabel(student) + '...');
      let clicked = false;
      try {
        clicked = clickElement(current.control);
      } catch (error) {
        clicked = false;
      }
      if (!clicked) {
        addFacultyReview(student, 'Lỗi/bỏ qua: không click được nút mở phiếu');
        facultyStats.skipped++;
        saveFacultyBatchStats(facultyStats);
        clearFacultyPendingStudent();
        batchPhase = 'idle';
        setStatus('Không click được nút mở phiếu của ' + formatFacultyStudentLabel(student) + ', thử SV tiếp theo...');
        scheduleReconcile();
        return;
      }

      const appeared = await waitForDetailTable(8000, token);
      if (token !== batchToken) return;
      batchPhase = 'idle';
      if (!batchActive) {
        refreshReadyState(false);
        return;
      }
      if (!appeared) {
        addFacultyReview(student, 'Lỗi/bỏ qua: không tải được phiếu');
        facultyStats.skipped++;
        saveFacultyBatchStats(facultyStats);
        clearFacultyPendingStudent();
        setStatus('Chưa thấy trang phiếu của ' + formatFacultyStudentLabel(student) + ' mở ra, thử SV tiếp theo...');
      }
      scheduleReconcile();
    }

    async function runFacultyDetailIfNeeded() {
      if (!batchActive || detailAutoHandled || actionBusy || isSaving) return;
      if (batchPhase !== 'idle') return;
      if (!hasScoreTable()) return;
      const cfg = batchConfig || loadBatchConfig();
      if (!cfg || !isFacultyColumn(cfg.columnKey)) return;

      detailAutoHandled = true;
      batchPhase = 'processing';
      state.stopRequested = false;
      actionBusy = true;
      isSaving = false;
      runButton.disabled = true;
      stopButton.disabled = false;
      syncFacultyControls();
      const token = batchToken;
      let finalMessage = null;
      let pending = null;

      try {
        pending = loadFacultyPendingStudent();
        if (!pending || !pending.mssv) {
          endBatchMode();
          finalMessage = 'Không tìm thấy thông tin sinh viên đang chờ từ trang danh sách Khoa. Đã dừng batch Khoa.';
          return;
        }

        const rows = Array.from(document.querySelectorAll(ROOT_SELECTOR));
        if (!rows.length) {
          addFacultyReview(pending, 'Lỗi/bỏ qua: không tìm thấy bảng điểm trên phiếu');
          endBatchMode();
          finalMessage = buildFacultyCompletionMessage('Không tìm thấy bảng điểm hợp lệ, đã dừng batch Khoa.');
          return;
        }

        const scoreReviewReasons = getFacultyScoreReviewReasons(rows);
        for (const reason of scoreReviewReasons) {
          addFacultyReview(pending, reason);
        }

        setStatus('Đang đánh giá Khoa cho ' + formatFacultyStudentLabel(pending) + '...');
        const outcome = await applyFacultyRules(rows, function () {
          return state.stopRequested || !batchActive || token !== batchToken;
        });

        if (outcome.stopped || state.stopRequested || !batchActive || token !== batchToken) {
          if (batchActive) endBatchMode();
          finalMessage = 'Đã dừng theo yêu cầu.';
          return;
        }

        const evidenceCount = outcome.evidenceRows;
        let evidenceSaveFailed = false;
        facultyStats.processed++;
        if (evidenceCount >= 1) {
          const upserted = upsertFacultyEvidence(pending, evidenceCount);
          renderFacultyEvidenceSummary();
          if (upserted.ok) {
            facultyStats.evidence++;
          } else {
            evidenceSaveFailed = true;
          }
        }
        saveFacultyBatchStats(facultyStats);

        const lines = [];
        lines.push('Đã áp dụng ràng buộc Khoa cho ' + formatFacultyStudentLabel(pending) + ':');
        lines.push('Tick: ' + outcome.ticked + ' ô, bỏ tick: ' + outcome.cleared + ' ô.');
        lines.push('Có ' + evidenceCount + ' minh chứng' +
          (evidenceCount >= 1 ? ' (đã lưu vào danh sách phiên).' : ' (không lưu vào danh sách).'));
        if (evidenceSaveFailed) {
          lines.push('Cảnh báo: không ghi được danh sách minh chứng vào sessionStorage.');
        }
        if (outcome.failed > 0) {
          lines.push('Cảnh báo: ' + outcome.failed + ' ô Khoa không thể cập nhật đúng.');
        }
        if (outcome.skippedDisabled > 0) {
          lines.push('Cảnh báo: bỏ qua ' + outcome.skippedDisabled + ' ô Khoa đang bị disabled.');
        }
        setStatus(lines.join('\n'));

        if (outcome.failed > 0) {
          addFacultyReview(pending, 'Lỗi/bỏ qua: không cập nhật được ' + outcome.failed + ' ô Khoa');
          endBatchMode();
          finalMessage = lines.join('\n') + '\nĐã dừng batch Khoa để tránh lưu phiếu sai.';
          return;
        }

        batchPhase = 'saving';
        const flow = await runSaveAndBackFlow({
          alreadyBusy: true,
          batchMode: true
        });

        if (!batchActive || token !== batchToken) {
          finalMessage = flow && flow.stopped ? 'Đã dừng theo yêu cầu.' : 'Đã dừng batch Khoa.';
          return;
        }
        if (!flow || !flow.ok) {
          if (!flow || !flow.stopped) {
            addFacultyReview(pending, getFacultyFlowFailureReason(flow));
          }
          endBatchMode();
          finalMessage = flow && flow.stopped
            ? 'Đã dừng theo yêu cầu.'
            : buildFacultyCompletionMessage('Tự động lưu và quay lại thất bại, đã dừng batch Khoa.');
          return;
        }

        clearFacultyPendingStudent();
        batchPhase = 'idle';
        setStatus('Đã lưu phiếu và quay lại danh sách cho ' + formatFacultyStudentLabel(pending) +
          ' (' + evidenceCount + ' minh chứng). Đang kiểm tra SV tiếp theo...');
      } catch (error) {
        console.error(error);
        const failedStudent = pending || loadFacultyPendingStudent();
        if (failedStudent && failedStudent.mssv) {
          addFacultyReview(failedStudent, 'Lỗi/bỏ qua: lỗi xử lý phiếu (' +
            (error && error.message ? error.message : String(error)) + ')');
        }
        if (batchActive) endBatchMode();
        finalMessage = 'Lỗi xử lý phiếu Khoa: ' + (error && error.message ? error.message : String(error));
      } finally {
        batchPhase = 'idle';
        state.stopRequested = false;
        actionBusy = false;
        isSaving = false;
        if (host.isConnected) {
          syncFacultyControls();
          refreshReadyState(false);
        }
        if (finalMessage) setStatus(finalMessage);
        scheduleReconcile();
      }
    }

    function clampPanelPosition(left, top, width, height) {
      const maxLeft = Math.max(0, window.innerWidth - width);
      const maxTop = Math.max(0, window.innerHeight - height);
      return {
        left: Math.min(Math.max(0, left), maxLeft),
        top: Math.min(Math.max(0, top), maxTop)
      };
    }

    function applyPanelPosition(position) {
      host.style.left = position.left + 'px';
      host.style.top = position.top + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
    }
    function clampHostToViewport() {
      if (!host.style.left) return;
      const rect = host.getBoundingClientRect();
      const position = clampPanelPosition(rect.left, rect.top, rect.width, rect.height);
      applyPanelPosition(position);
    }
    function setPanelHidden(hidden) {
      host.classList.toggle('panel-hidden', hidden);
      savePanelHidden(hidden);
      if (!hidden) clampHostToViewport();
    }

    let dragging = false;
    let dragPointerId = null;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    let dragWidth = 0;
    let dragHeight = 0;

    function onDragMove(event) {
      if (!dragging || event.pointerId !== dragPointerId) return;
      event.preventDefault();
      const position = clampPanelPosition(
        event.clientX - dragOffsetX,
        event.clientY - dragOffsetY,
        dragWidth,
        dragHeight
      );
      applyPanelPosition(position);
    }

    function onDragEnd(event) {
      if (!dragging) return;
      if (event && event.pointerId !== undefined && event.pointerId !== dragPointerId) return;
      dragging = false;
      const pointerId = dragPointerId;
      dragPointerId = null;
      try {
        if (pointerId !== null && titlebar.hasPointerCapture(pointerId)) {
          titlebar.releasePointerCapture(pointerId);
        }
      } catch (error) {}
      titlebar.removeEventListener('pointermove', onDragMove);
      titlebar.removeEventListener('pointerup', onDragEnd);
      titlebar.removeEventListener('pointercancel', onDragEnd);
      try {
        const rect = host.getBoundingClientRect();
        const position = clampPanelPosition(rect.left, rect.top, rect.width, rect.height);
        savePanelPosition(position);
      } catch (error) {}
    }

    titlebar.addEventListener('pointerdown', function (event) {
      if (event.button !== 0 || toggleButton.contains(event.target) || closeButton.contains(event.target)) return;
      const rect = host.getBoundingClientRect();
      dragging = true;
      dragPointerId = event.pointerId;
      dragOffsetX = event.clientX - rect.left;
      dragOffsetY = event.clientY - rect.top;
      dragWidth = rect.width;
      dragHeight = rect.height;
      applyPanelPosition({ left: rect.left, top: rect.top });
      try {
        titlebar.setPointerCapture(event.pointerId);
      } catch (error) {}
      event.preventDefault();
      titlebar.addEventListener('pointermove', onDragMove);
      titlebar.addEventListener('pointerup', onDragEnd);
      titlebar.addEventListener('pointercancel', onDragEnd);
    });

    toggleButton.addEventListener('click', function (event) {
      event.stopPropagation();
      const collapsed = panel.classList.toggle('collapsed');
      toggleButton.textContent = collapsed ? '+' : '−';
      toggleButton.title = collapsed ? 'Mở rộng' : 'Thu gọn';
      toggleButton.setAttribute('aria-label', collapsed ? 'Mở rộng' : 'Thu gọn');
      toggleButton.setAttribute('aria-expanded', String(!collapsed));
      clampHostToViewport();
    });

    closeButton.addEventListener('click', function (event) {
      event.stopPropagation();
      if (actionBusy && !saveSubmitted && !batchActive) {
        state.stopRequested = true;
        stopButton.disabled = true;
        appendStatus('Đang dừng...');
      }
      setPanelHidden(true);
    });

    launcherButton.addEventListener('click', function (event) {
      event.stopPropagation();
      setPanelHidden(false);
    });

    window.addEventListener('keydown', function (event) {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const isD = event.code === 'KeyD' || String(event.key || '').toLowerCase() === 'd';
      if (!isD) return;
      event.preventDefault();
      setPanelHidden(!host.classList.contains('panel-hidden'));
    }, true);

    window.addEventListener('resize', clampHostToViewport);

    const savedPosition = loadPanelPosition();
    if (savedPosition) {
      applyPanelPosition(savedPosition);
      clampHostToViewport();
    }

    if (loadPanelHidden()) {
      host.classList.add('panel-hidden');
    }
    autoSaveToggle.checked = loadAutoSavePreference();
    autoSaveToggle.addEventListener('change', function () {
      saveAutoSavePreference(autoSaveToggle.checked);
    });

    function exportFacultyCsv() {
      try {
        const list = loadFacultyEvidenceList();
        const csv = buildFacultyCsv(list);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const urlApi = window.URL || window.webkitURL;
        if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
          setStatus('Trình duyệt không hỗ trợ xuất CSV.');
          return;
        }
        const url = urlApi.createObjectURL(blob);
        const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
        const link = document.createElement('a');
        link.href = url;
        link.download = 'drl-minh-chung-khoa-' + stamp + '.csv';
        link.style.display = 'none';
        (document.body || document.documentElement).appendChild(link);
        link.click();
        window.setTimeout(function () {
          if (link.parentNode) link.parentNode.removeChild(link);
          if (typeof urlApi.revokeObjectURL === 'function') urlApi.revokeObjectURL(url);
        }, 1000);
        const message = 'Đã xuất CSV ' + list.length + ' SV có minh chứng.';
        if (batchActive) {
          appendStatus(message);
        } else {
          setStatus(message);
        }
      } catch (error) {
        setStatus('Lỗi xuất CSV: ' + (error && error.message ? error.message : String(error)));
      }
    }

    function clearFacultyEvidence() {
      if (actionBusy || isSaving || batchActive) return;
      const evidenceList = loadFacultyEvidenceList();
      const reviewList = loadFacultyReviewList();
      if ((evidenceList.length > 0 || reviewList.length > 0) && typeof window.confirm === 'function') {
        const parts = [];
        if (evidenceList.length > 0) parts.push('danh sách ' + evidenceList.length + ' SV có minh chứng');
        if (reviewList.length > 0) parts.push('danh sách ' + reviewList.length + ' mục cần kiểm tra');
        const confirmed = window.confirm('Xóa toàn bộ ' + parts.join(' và ') + ' của phiên này?');
        if (!confirmed) return;
      }
      clearFacultyEvidenceList();
      clearFacultyReviewList();
      renderFacultyEvidenceSummary();
      renderFacultyReviewSummary();
      setStatus('Đã xóa danh sách sinh viên có minh chứng và danh sách cần kiểm tra.');
    }

    function exportFacultyReview() {
      const result = exportFacultyReviewCsv();
      const message = result && result.message ? result.message : 'Lỗi xuất CSV kiểm tra.';
      if (result && result.ok) {
        renderFacultyReviewSummary();
        if (batchActive) {
          appendStatus(message);
        } else {
          setStatus(message);
        }
      } else {
        setStatus(message);
      }
    }

    function persistBatchConfigFromControls(columnKey) {
      const isFaculty = isFacultyColumn(columnKey);
      const rawTarget = String(targetInput.value || '').trim();
      const numericTarget = Number(rawTarget);
      const target = isFaculty
        ? 0
        : (rawTarget && Number.isInteger(numericTarget) && numericTarget >= 0 ? numericTarget : DEFAULT_TARGET);
      batchConfig = {
        mode: isFaculty ? 'faculty' : 'standard',
        target: target,
        columnKey: columnKey
      };
      saveBatchConfig(batchConfig);
    }

    columnSelect.addEventListener('change', function () {
      if (actionBusy || isSaving || batchActive) {
        columnSelect.value = batchConfig && COLS[batchConfig.columnKey] ? batchConfig.columnKey : 'SV';
        syncFacultyControls();
        return;
      }
      const columnKey = String(columnSelect.value || '');
      if (!COLS[columnKey]) {
        columnSelect.value = batchConfig && COLS[batchConfig.columnKey] ? batchConfig.columnKey : 'SV';
        syncFacultyControls();
        return;
      }
      persistBatchConfigFromControls(columnKey);
      if (isFacultyColumn(columnKey)) {
        renderFacultyEvidenceSummary();
        renderFacultyReviewSummary();
      }
      syncFacultyControls();
      refreshReadyState(true);
    });
    facultyExportButton.addEventListener('click', exportFacultyCsv);
    facultyClearButton.addEventListener('click', clearFacultyEvidence);
    facultyExportReviewButton.addEventListener('click', exportFacultyReview);
    syncFacultyControls();
    renderFacultyEvidenceSummary();
    renderFacultyReviewSummary();

    async function runSaveAndBackFlow(options) {
      const batchMode = !!(options && options.batchMode);
      const keepStopEnabled = batchMode && batchActive;
      const flowResult = {
        ok: false,
        saved: false,
        backClicked: false,
        leftDetail: false,
        stopped: false,
        reason: ''
      };
      if (isSaving) return flowResult;
      const alreadyBusy = !!(options && options.alreadyBusy);
      if (actionBusy && !alreadyBusy) return flowResult;
      isSaving = true;
      saveSubmitted = false;
      awaitingListReturn = false;
      actionBusy = true;
      if (!alreadyBusy) setBusy(true);
      runButton.disabled = true;
      if (keepStopEnabled) stopButton.disabled = false;

      let saveClicked = false;
      let backClicked = false;

      try {
        appendStatus('Đang chờ lưu kết quả...');
        await waitWithCancel(1500, 3000);
        if (state.stopRequested) {
          appendStatus('Đã dừng trước khi lưu/quay lại.');
          return flowResult;
        }

        const saveResult = findPageButtonByText('Lưu kết quả');
        if (!saveResult.ok) {
          flowResult.reason = saveResult.reason === 'disabled' ? 'save-disabled' : 'save-not-found';
          if (saveResult.reason === 'disabled') {
            appendStatus('Lỗi: Nút "Lưu kết quả" đang bị disabled, dừng tự động lưu và quay lại.');
          } else {
            appendStatus('Lỗi: Không tìm thấy nút "Lưu kết quả" trên trang, dừng tự động lưu và quay lại.');
          }
          return flowResult;
        }

        lockRunAndStop(keepStopEnabled);
        try {
          saveResult.button.click();
          saveClicked = true;
          flowResult.saved = true;
          saveSubmitted = true;
          awaitingListReturn = true;
        } catch (error) {
          flowResult.reason = 'save-error';
          appendStatus('Lỗi: Không bấm được nút "Lưu kết quả": ' + (error && error.message ? error.message : String(error)));
          return flowResult;
        }
        appendStatus('Đã bấm "Lưu kết quả", đang chờ server xử lý...');

        await waitWithCancel(1500, 2500);
        if (state.stopRequested) {
          appendStatus('Đã dừng sau khi lưu, không tự động quay lại.');
          return flowResult;
        }

        const backResult = findPageButtonByText('Quay lại');
        if (!backResult.ok) {
          flowResult.reason = backResult.reason === 'disabled' ? 'back-disabled' : 'back-not-found';
          if (backResult.reason === 'disabled') {
            appendStatus('Lỗi: Nút "Quay lại" đang bị disabled, không tự động thoát trang.');
          } else {
            appendStatus('Lỗi: Không tìm thấy nút "Quay lại" trên trang, không tự động thoát trang.');
          }
          return flowResult;
        }

        lockRunAndStop(keepStopEnabled);
        try {
          backResult.button.click();
          backClicked = true;
          flowResult.backClicked = true;
        } catch (error) {
          flowResult.reason = 'back-error';
          appendStatus('Lỗi: Không bấm được nút "Quay lại": ' + (error && error.message ? error.message : String(error)));
          return flowResult;
        }
        appendStatus('Đã bấm "Quay lại".');
        await waitForScoreTableToLeave(5000);
      } catch (error) {
        flowResult.reason = 'error';
        console.error(error);
        appendStatus('Lỗi khi lưu và quay lại: ' + (error && error.message ? error.message : String(error)));
      } finally {
        const wasStopped = state.stopRequested;
        state.stopRequested = false;
        isSaving = false;
        saveSubmitted = false;
        actionBusy = false;
        if (saveClicked && !backClicked) {
          awaitingListReturn = true;
        } else {
          awaitingListReturn = false;
        }
        flowResult.stopped = wasStopped;
        flowResult.leftDetail = !hasScoreTable();
        flowResult.ok = !!(saveClicked && backClicked && flowResult.leftDetail && !wasStopped);
        if (host.isConnected) {
          if (batchMode && batchActive) {
            refreshReadyState(false);
          } else {
            stopButton.disabled = true;
            if (awaitingListReturn) {
              runButton.disabled = true;
            } else {
              runButton.disabled = !hasScoreTable();
            }
          }
        }
      }
      return flowResult;
    }

    function refreshReadyState(forceStatus) {
      syncFacultyControls();
      if (actionBusy || isSaving) {
        if (batchActive) {
          runButton.disabled = true;
          stopButton.disabled = false;
        }
        return;
      }
      if (awaitingListReturn) {
        if (hasScoreTable()) {
          stopButton.disabled = !batchActive;
          lockRunAndStop(batchActive);
          return;
        }
        awaitingListReturn = false;
      }
      if (batchActive) {
        runButton.disabled = true;
        stopButton.disabled = false;
        return;
      }
      const detail = hasScoreTable();
      const facultyListInfo = detail ? null : findFacultyListInfo();
      const listInfo = detail || facultyListInfo ? null : findListTable();
      const isFaculty = isFacultyColumn(columnSelect.value);
      if (detail) {
        runButton.disabled = false;
        stopButton.disabled = true;
        if (forceStatus) {
          setStatus(isFaculty
            ? 'Đang ở trang phiếu chi tiết. Chế độ Khoa chạy hàng loạt từ trang danh sách Khoa.'
            : 'Sẵn sàng. Nhập điểm mục tiêu, chọn cột đích và bấm Auto tick.');
        }
        return;
      }
      if (facultyListInfo) {
        runButton.disabled = false;
        stopButton.disabled = true;
        if (forceStatus) {
          setStatus(isFaculty
            ? 'Trang danh sách Khoa: bấm Auto tick để đánh giá hàng loạt cho Khoa.'
            : 'Trang danh sách Khoa: hãy chọn Cột đích là Khoa rồi bấm Auto tick.');
        }
        return;
      }
      if (listInfo) {
        runButton.disabled = false;
        stopButton.disabled = true;
        if (forceStatus) {
          setStatus(isFaculty
            ? 'Cột đích đang là Khoa nhưng trang hiện tại không phải danh sách Khoa.'
            : 'Trang danh sách: bấm Auto tick để tự động mở và xử lý các phiếu chưa hoàn thành.');
        }
        return;
      }
      runButton.disabled = true;
      stopButton.disabled = true;
      if (forceStatus) {
        setStatus('Đang chờ bảng điểm...');
      }
    }

    function scheduleReconcile() {
      if (reconcileTimer !== null) return;
      reconcileTimer = window.setTimeout(function () {
        reconcileTimer = null;
        reconcile();
      }, 80);
    }

    function reconcile() {
      const detail = hasScoreTable();
      const facultyListInfo = detail ? null : findFacultyListInfo();
      const listInfo = detail || facultyListInfo ? null : findListTable();
      const hasListPage = !!(listInfo || facultyListInfo);
      const pageMode = detail
        ? 'detail'
        : (facultyListInfo
          ? 'faculty-list'
          : (listInfo ? 'list' : (hasDetailElement() ? 'detail-loading' : 'other')));
      const modeChanged = pageMode !== lastPageMode;
      lastPageMode = pageMode;

      if (hasListPage) {
        detailAutoHandled = false;
      }

      refreshReadyState(modeChanged);

      if (!batchActive || actionBusy || isSaving) return;

      const cfg = batchConfig || loadBatchConfig();
      if (isFacultyColumn(cfg.columnKey)) {
        if (detail) {
          if (!detailAutoHandled && batchPhase === 'idle') {
            void runFacultyDetailIfNeeded();
          }
          return;
        }
        if (facultyListInfo && batchPhase === 'idle') {
          void runFacultyListStep();
        }
        return;
      }

      if (detail) {
        if (!detailAutoHandled && batchPhase === 'idle') {
          void runDetailBatchIfNeeded();
        }
        return;
      }
      if (listInfo && batchPhase === 'idle') {
        void runListBatchStep();
      }
    }

    const tableObserver = new MutationObserver(function () {
      scheduleReconcile();
    });
    tableObserver.observe(document.documentElement, { childList: true, subtree: true });
    reconcile();

    stopButton.addEventListener('click', function () {
      if (stopButton.disabled) return;
      state.stopRequested = true;
      if (batchActive) {
        const isFacultyBatch = isFacultyColumn(batchConfig && batchConfig.columnKey);
        endBatchMode();
        stopButton.disabled = true;
        setStatus(isFacultyBatch ? 'Đã dừng đánh giá hàng loạt cho Khoa.' : 'Đã dừng tự động xử lý phiếu.');
        refreshReadyState(false);
      } else {
        stopButton.disabled = true;
        appendStatus('Đang dừng...');
      }
    });

    runButton.addEventListener('click', function () {
      if (actionBusy || isSaving || batchActive) return;

      const columnKey = columnSelect.value;
      const colIndex = COLS[columnKey];
      if (!colIndex) {
        setStatus('Cột đích không hợp lệ.');
        return;
      }

      if (isFacultyColumn(columnKey)) {
        const facultyInfo = findFacultyListInfo();
        if (!facultyInfo) {
          if (hasScoreTable()) {
            setStatus('Chế độ Khoa chạy hàng loạt từ trang danh sách Khoa. Hãy quay lại danh sách để bắt đầu.');
          } else {
            setStatus('Không tìm thấy bảng danh sách Khoa để bắt đầu chế độ Khoa.');
          }
          return;
        }
        startFacultyBatch();
        return;
      }

      const rawTarget = String(targetInput.value || '').trim();
      const target = Number(rawTarget);
      if (!rawTarget || !Number.isInteger(target) || target < 0) {
        setStatus('Điểm mục tiêu phải là số nguyên không âm.');
        return;
      }

      if (!hasScoreTable()) {
        if (findFacultyListInfo()) {
          setStatus('Trang danh sách Khoa: hãy chọn Cột đích là Khoa rồi bấm Auto tick.');
          return;
        }
        const listInfo = findListTable();
        if (listInfo) {
          startListBatch(target, columnKey);
          return;
        }
      }

      state.stopRequested = false;
      setBusy(true);
      setStatus('Đang tính toán...');

      window.setTimeout(async function () {
        let autoFlowStarted = false;
        try {
          const rows = Array.from(document.querySelectorAll(ROOT_SELECTOR));
          if (!rows.length) {
            setStatus('Không tìm thấy bảng điểm (client-phieu-danh-gia-detail).');
            return;
          }
          const outcome = await processTable(rows, colIndex, target, columnKey);
          setStatus(outcome.message);
          if (outcome.ok && autoSaveToggle.checked) {
            autoFlowStarted = true;
            void runSaveAndBackFlow({ alreadyBusy: true });
          }
        } catch (error) {
          console.error(error);
          setStatus('Lỗi: ' + (error && error.message ? error.message : String(error)));
        } finally {
          if (!autoFlowStarted) {
            state.stopRequested = false;
            setBusy(false);
          }
        }
      }, 0);
    });
  }

  function init() {
    mountPanel();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
