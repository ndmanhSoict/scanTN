import { FORM } from "./form100.js";
import { findCornerMarkers, readForm, warpPerspective } from "./omr.js";

const STORAGE_KEY = "form100-omr.v1";
const ANSWER_LABELS = ["A", "B", "C", "D"];
const MAX_SOURCE_WIDTH = 1500;
const MAX_SOURCE_HEIGHT = 2400;
const state = {
  keys: [],
  students: [],
  results: [],
  editingAnswers: Array(100).fill(""),
  expandedResultId: null,
  stream: null,
  statusTimer: null,
};

const ui = {
  status: document.querySelector("#status"),
  scanInput: document.querySelector("#scanInput"),
  startCamera: document.querySelector("#startCamera"),
  captureFrame: document.querySelector("#captureFrame"),
  stopCamera: document.querySelector("#stopCamera"),
  cameraFrame: document.querySelector("#cameraFrame"),
  cameraVideo: document.querySelector("#cameraVideo"),
  darkThreshold: document.querySelector("#darkThreshold"),
  thresholdValue: document.querySelector("#thresholdValue"),
  workCanvas: document.querySelector("#workCanvas"),
  resultsBody: document.querySelector("#resultsBody"),
  emptyResults: document.querySelector("#emptyResults"),
  resultCount: document.querySelector("#resultCount"),
  keyForm: document.querySelector("#keyForm"),
  keyCode: document.querySelector("#keyCode"),
  maxScore: document.querySelector("#maxScore"),
  pasteAnswers: document.querySelector("#pasteAnswers"),
  answerGrid: document.querySelector("#answerGrid"),
  answerProgress: document.querySelector("#answerProgress"),
  keysList: document.querySelector("#keysList"),
  studentForm: document.querySelector("#studentForm"),
  studentCsv: document.querySelector("#studentCsv"),
  studentsList: document.querySelector("#studentsList"),
};

loadState();
renderAnswerGrid();
renderKeys();
renderStudents();
renderResults();
bindEvents();

function bindEvents() {
  document.querySelectorAll(".tab").forEach((button) => {
    button.addEventListener("click", () => selectTab(button.dataset.tab));
  });

  ui.scanInput.addEventListener("change", async () => {
    const files = [...ui.scanInput.files];
    ui.scanInput.value = "";
    if (files.length) await scanFiles(files);
  });
  ui.startCamera.addEventListener("click", startCamera);
  ui.captureFrame.addEventListener("click", captureFrame);
  ui.stopCamera.addEventListener("click", stopCamera);
  ui.darkThreshold.addEventListener("input", () => {
    ui.thresholdValue.value = ui.darkThreshold.value;
    ui.thresholdValue.textContent = ui.darkThreshold.value;
  });

  ui.answerGrid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-question][data-answer]");
    if (!button) return;
    const index = Number(button.dataset.question);
    const answer = button.dataset.answer;
    state.editingAnswers[index] =
      state.editingAnswers[index] === answer ? "" : answer;
    updateQuestion(index);
    updateAnswerProgress();
  });
  ui.keyForm.addEventListener("submit", saveKey);
  document.querySelector("#newKey").addEventListener("click", resetKeyEditor);
  document
    .querySelector("#applyPastedAnswers")
    .addEventListener("click", applyPastedAnswers);
  ui.keysList.addEventListener("click", handleKeyAction);

  ui.studentForm.addEventListener("submit", addStudent);
  ui.studentCsv.addEventListener("change", importStudents);
  ui.studentsList.addEventListener("click", handleStudentAction);
  document
    .querySelector("#exportStudents")
    .addEventListener("click", exportStudents);

  document
    .querySelector("#exportResults")
    .addEventListener("click", exportResults);
  document
    .querySelector("#clearResults")
    .addEventListener("click", clearResults);
  ui.resultsBody.addEventListener("click", handleResultAction);

  window.addEventListener("beforeunload", stopCamera);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      showStatus(`Không bật được chế độ cài ngoại tuyến: ${error.message}`, true);
    });
  }
}

function selectTab(name) {
  document.querySelectorAll(".tab").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === name);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `${name}Tab`);
  });
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    state.keys = Array.isArray(saved.keys) ? saved.keys : [];
    state.students = Array.isArray(saved.students) ? saved.students : [];
    state.results = Array.isArray(saved.results) ? saved.results : [];
  } catch (error) {
    showStatus(`Không đọc được dữ liệu đã lưu: ${error.message}`, true);
  }
}

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        keys: state.keys,
        students: state.students,
        results: state.results,
      }),
    );
    return true;
  } catch (error) {
    showStatus(`Không lưu được dữ liệu trên thiết bị: ${error.message}`, true);
    return false;
  }
}

function renderAnswerGrid() {
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < 100; index += 1) {
    const item = document.createElement("div");
    item.className = "question";
    item.dataset.questionCard = String(index);
    item.innerHTML = `
      <div class="question-number">${index + 1}</div>
      <div class="answer-options">
        ${ANSWER_LABELS.map(
          (answer) => `
            <button class="answer-choice" type="button" data-question="${index}" data-answer="${answer}" aria-label="Câu ${index + 1}: ${answer}">${answer}</button>
          `,
        ).join("")}
      </div>
    `;
    fragment.append(item);
  }
  ui.answerGrid.replaceChildren(fragment);
  updateAnswerProgress();
}

function updateQuestion(index) {
  const card = ui.answerGrid.querySelector(`[data-question-card="${index}"]`);
  card.querySelectorAll("[data-answer]").forEach((button) => {
    button.classList.toggle(
      "selected",
      button.dataset.answer === state.editingAnswers[index],
    );
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.answer === state.editingAnswers[index]),
    );
  });
}

function updateAnswerProgress() {
  const count = state.editingAnswers.filter(Boolean).length;
  ui.answerProgress.textContent = `${count}/100 câu đã nhập`;
}

function saveKey(event) {
  event.preventDefault();
  const code = ui.keyCode.value.trim();
  const maxScore = Number(ui.maxScore.value);
  const answers = [...state.editingAnswers];
  if (!/^\d{3}$/.test(code)) {
    showStatus("Mã đề phải gồm đúng 3 chữ số.", true);
    ui.keyCode.focus();
    return;
  }
  if (!Number.isFinite(maxScore) || maxScore <= 0) {
    showStatus("Tổng điểm phải lớn hơn 0.", true);
    ui.maxScore.focus();
    return;
  }
  if (!answers.some(Boolean)) {
    showStatus("Hãy nhập ít nhất một đáp án trước khi lưu.", true);
    return;
  }

  const key = { code, maxScore, answers, updatedAt: new Date().toISOString() };
  const existingIndex = state.keys.findIndex((item) => item.code === code);
  if (existingIndex === -1) state.keys.push(key);
  else state.keys[existingIndex] = key;
  state.keys.sort((a, b) => a.code.localeCompare(b.code));
  persist();
  renderKeys();
  showStatus(`Đã lưu đáp án mã đề ${code}.`);
}

function applyPastedAnswers() {
  const answers = ui.pasteAnswers.value.toUpperCase().replace(/[^A-D]/g, "");
  if (answers.length !== 100) {
    showStatus(
      `Cần đúng 100 ký tự A–D sau khi bỏ dấu cách/ký tự phân cách; hiện có ${answers.length}.`,
      true,
    );
    return;
  }
  state.editingAnswers = [...answers];
  renderAnswerGrid();
  showStatus("Đã nạp 100 đáp án vào bảng. Kiểm tra lại trước khi lưu.");
}

function renderKeys() {
  if (!state.keys.length) {
    ui.keysList.innerHTML = '<p class="muted">Chưa có bộ đáp án.</p>';
    return;
  }
  ui.keysList.innerHTML = state.keys
    .map(
      (key) => `
        <div class="saved-item">
          <div>
            <strong>Mã đề ${escapeHtml(key.code)}</strong>
            <small>${key.answers.filter(Boolean).length}/100 câu · ${formatScore(key.maxScore)} điểm</small>
          </div>
          <div class="item-actions">
            <button type="button" data-key-action="edit" data-code="${escapeHtml(key.code)}">Sửa</button>
            <button type="button" data-key-action="delete" data-code="${escapeHtml(key.code)}">Xóa</button>
          </div>
        </div>
      `,
    )
    .join("");
}

function handleKeyAction(event) {
  const button = event.target.closest("[data-key-action]");
  if (!button) return;
  const { code, keyAction } = button.dataset;
  const index = state.keys.findIndex((key) => key.code === code);
  if (index < 0) return;
  if (keyAction === "edit") {
    const key = state.keys[index];
    ui.keyCode.value = key.code;
    ui.maxScore.value = String(key.maxScore);
    state.editingAnswers = Array.from(
      { length: 100 },
      (_, answerIndex) => key.answers[answerIndex] || "",
    );
    renderAnswerGrid();
    selectTab("manage");
    document.querySelector("#keyForm").scrollIntoView({ behavior: "smooth" });
    return;
  }
  if (keyAction === "delete" && window.confirm(`Xóa bộ đáp án mã đề ${code}?`)) {
    state.keys.splice(index, 1);
    persist();
    renderKeys();
    showStatus(`Đã xóa bộ đáp án mã đề ${code}.`);
  }
}

function resetKeyEditor() {
  ui.keyForm.reset();
  ui.keyCode.value = "";
  ui.maxScore.value = "10";
  ui.pasteAnswers.value = "";
  state.editingAnswers = Array(100).fill("");
  renderAnswerGrid();
  ui.keyCode.focus();
}

function addStudent(event) {
  event.preventDefault();
  const id = ui.studentForm.querySelector("#studentId").value.trim();
  const name = ui.studentForm.querySelector("#studentName").value.trim();
  const studentClass = ui.studentForm.querySelector("#studentClass").value.trim();
  if (!/^\d{6}$/.test(id)) {
    showStatus("SBD phải gồm đúng 6 chữ số.", true);
    return;
  }
  if (!name) {
    showStatus("Hãy nhập họ tên học sinh.", true);
    return;
  }
  upsertStudent({ id, name, className: studentClass });
  persist();
  renderStudents();
  ui.studentForm.reset();
  showStatus(`Đã lưu học sinh ${name}.`);
}

function upsertStudent(student) {
  const index = state.students.findIndex((item) => item.id === student.id);
  if (index === -1) state.students.push(student);
  else state.students[index] = student;
  state.students.sort((a, b) => a.id.localeCompare(b.id));
}

function renderStudents() {
  if (!state.students.length) {
    ui.studentsList.innerHTML = '<p class="muted">Chưa có học sinh trong danh sách.</p>';
    return;
  }
  ui.studentsList.innerHTML = state.students
    .map(
      (student) => `
        <div class="saved-item">
          <div>
            <strong>${escapeHtml(student.id)} · ${escapeHtml(student.name)}</strong>
            <small>${escapeHtml(student.className || "Chưa có lớp")}</small>
          </div>
          <div class="item-actions">
            <button type="button" data-student-delete="${escapeHtml(student.id)}">Xóa</button>
          </div>
        </div>
      `,
    )
    .join("");
}

function handleStudentAction(event) {
  const button = event.target.closest("[data-student-delete]");
  if (!button) return;
  state.students = state.students.filter(
    (student) => student.id !== button.dataset.studentDelete,
  );
  persist();
  renderStudents();
  renderResults();
}

async function importStudents() {
  const file = ui.studentCsv.files[0];
  ui.studentCsv.value = "";
  if (!file) return;
  try {
    const rows = parseCsv(await file.text());
    if (rows.length < 2) throw new Error("CSV không có dòng dữ liệu học sinh.");
    const headers = rows[0].map((header) => header.trim().toLowerCase());
    const idIndex = findHeader(headers, ["sbd", "số báo danh", "so bao danh"]);
    const nameIndex = findHeader(headers, ["name", "họ và tên", "ho va ten", "họ tên"]);
    const classIndex = findHeader(headers, ["class", "lớp", "lop"]);
    if (idIndex < 0 || nameIndex < 0) {
      throw new Error("Không tìm thấy cột SBD và họ tên trong dòng tiêu đề CSV.");
    }

    let imported = 0;
    for (const row of rows.slice(1)) {
      const rawId = (row[idIndex] || "").trim();
      const name = (row[nameIndex] || "").trim();
      const className = classIndex < 0 ? "" : (row[classIndex] || "").trim();
      if (!rawId && !name) continue;
      if (!/^\d{1,6}$/.test(rawId) || !name) {
        throw new Error(`Dòng ${imported + 2}: SBD phải có 1–6 chữ số và họ tên không được trống.`);
      }
      upsertStudent({ id: rawId.padStart(6, "0"), name, className });
      imported += 1;
    }
    if (imported === 0) throw new Error("Không có dòng học sinh hợp lệ để nhập.");
    persist();
    renderStudents();
    renderResults();
    showStatus(`Đã nhập/cập nhật ${imported} học sinh từ CSV.`);
  } catch (error) {
    showStatus(`Không nhập được CSV: ${error.message}`, true);
  }
}

function findHeader(headers, candidates) {
  return headers.findIndex((header) => candidates.includes(header));
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("CSV có dấu ngoặc kép chưa đóng.");
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

async function scanFiles(files) {
  let successCount = 0;
  const failures = [];
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    showStatus(`Đang xử lý ${index + 1}/${files.length}: ${file.name}`);
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
      await processSource(bitmap, file.name);
      successCount += 1;
    } catch (error) {
      failures.push(`${file.name}: ${error.message}`);
    } finally {
      bitmap?.close();
    }
  }

  if (failures.length) {
    const summary = failures.slice(0, 3).join(" · ");
    showStatus(
      `Đã chấm ${successCount}/${files.length} ảnh. ${summary}${failures.length > 3 ? ` · Còn ${failures.length - 3} ảnh lỗi.` : ""}`,
      successCount === 0,
      9000,
    );
  } else {
    showStatus(`Đã chấm xong ${successCount} phiếu.`);
  }
}

async function processSource(source, fileName) {
  const canvas = ui.workCanvas;
  const sourceWidth = source.videoWidth || source.width;
  const sourceHeight = source.videoHeight || source.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error("Không đọc được kích thước ảnh nguồn.");
  }
  const scale = Math.min(
    1,
    MAX_SOURCE_WIDTH / sourceWidth,
    MAX_SOURCE_HEIGHT / sourceHeight,
  );
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);

  const original = context.getImageData(0, 0, canvas.width, canvas.height);
  const corners = findCornerMarkers(original);
  const aligned = warpPerspective(
    original,
    corners.map(({ x, y }) => [x, y]),
  );
  const reading = readForm(aligned, {
    threshold: Number(ui.darkThreshold.value),
  });
  const result = gradeReading(reading, fileName);
  state.results.unshift(result);
  renderResults();
  if (!persist()) {
    throw new Error("Kết quả đã hiển thị nhưng chưa lưu được vào bộ nhớ trình duyệt.");
  }
}

function gradeReading(reading, fileName) {
  const student = state.students.find((item) => item.id === reading.studentId);
  const key = state.keys.find((item) => item.code === reading.examCode);
  const warnings = [...reading.warnings];
  const blankCount = reading.answers.filter((answer) => answer.status === "blank").length;
  if (blankCount) warnings.push(`${blankCount} câu chưa tô`);

  let correct = null;
  let scoredQuestions = 0;
  let score = null;
  let maxScore = null;
  if (!key) {
    warnings.push(`Chưa có đáp án cho mã đề ${reading.examCode}`);
  } else {
    maxScore = Number(key.maxScore);
    correct = 0;
    key.answers.forEach((expected, index) => {
      if (!expected) return;
      scoredQuestions += 1;
      if (
        reading.answers[index].status === "marked" &&
        reading.answers[index].value === expected
      ) {
        correct += 1;
      }
    });
    if (scoredQuestions) {
      score = (correct / scoredQuestions) * maxScore;
    } else {
      warnings.push("Bộ đáp án đang lưu chưa có câu trả lời.");
    }
  }

  return {
    id: makeId(),
    scannedAt: new Date().toISOString(),
    fileName,
    studentId: reading.studentId,
    name: student?.name || "",
    className: student?.className || "",
    examCode: reading.examCode,
    score,
    maxScore,
    correct,
    scoredQuestions,
    answers: reading.answers.map((answer) => answer.value),
    answerStatuses: reading.answers.map((answer) => answer.status),
    warnings,
  };
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showStatus("Trình duyệt này không hỗ trợ camera. Mở ứng dụng qua localhost hoặc HTTPS.", true);
    return;
  }
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    ui.cameraVideo.srcObject = state.stream;
    ui.cameraFrame.hidden = false;
    ui.captureFrame.disabled = false;
    ui.stopCamera.hidden = false;
    ui.startCamera.disabled = true;
    await ui.cameraVideo.play();
    showStatus("Camera đã sẵn sàng.");
  } catch (error) {
    showStatus(`Không mở được camera: ${error.message}`, true);
  }
}

function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
  if (ui.cameraVideo) ui.cameraVideo.srcObject = null;
  if (ui.cameraFrame) ui.cameraFrame.hidden = true;
  if (ui.captureFrame) ui.captureFrame.disabled = true;
  if (ui.stopCamera) ui.stopCamera.hidden = true;
  if (ui.startCamera) ui.startCamera.disabled = false;
}

async function captureFrame() {
  if (!state.stream || !ui.cameraVideo.videoWidth) {
    showStatus("Camera chưa phát hình. Hãy đợi một chút rồi thử lại.", true);
    return;
  }
  ui.captureFrame.disabled = true;
  showStatus("Đang căn chỉnh và chấm ảnh camera...");
  try {
    await processSource(
      ui.cameraVideo,
      `camera-${new Date().toLocaleString("vi-VN")}`,
    );
    showStatus("Đã chấm xong phiếu từ camera.");
  } catch (error) {
    showStatus(`Không đọc được phiếu: ${error.message}`, true);
  } finally {
    ui.captureFrame.disabled = false;
  }
}

function renderResults() {
  ui.resultCount.textContent = String(state.results.length);
  ui.emptyResults.hidden = state.results.length > 0;
  ui.resultsBody.innerHTML = state.results
    .map((result) => {
      const expanded = state.expandedResultId === result.id;
      const answerDetails = expanded
        ? `
          <tr class="details-row">
            <td colspan="7">
              <div class="answer-details">
                <b>Đáp án đã đọc trên phiếu</b>
                <div class="answer-review-grid">
                  ${result.answers
                    .map((answer, index) => {
                      const status =
                        result.answerStatuses?.[index] ||
                        (answer ? "marked" : "blank");
                      const value =
                        status === "multiple" ? "Nhiều" : answer || "—";
                      return `<span class="answer-review ${status}" title="Câu ${index + 1}"><small>${index + 1}</small><b>${value}</b></span>`;
                    })
                    .join("")}
                </div>
              </div>
            </td>
          </tr>
        `
        : "";
      return `
        <tr>
          <td><b>${escapeHtml(result.studentId)}</b></td>
          <td>${escapeHtml(result.name || "—")}${result.className ? `<small class="row-subtitle">${escapeHtml(result.className)}</small>` : ""}</td>
          <td>${escapeHtml(result.examCode)}</td>
          <td class="score-cell">${result.score === null ? "—" : `${formatScore(result.score)} / ${formatScore(result.maxScore)}`}</td>
          <td>${result.correct === null ? "—" : `${result.correct}/${result.scoredQuestions}`}</td>
          <td class="warning-cell">${escapeHtml(result.warnings.join(" · ") || "—")}</td>
          <td class="result-row-actions">
            <button class="table-detail" type="button" data-result-detail="${escapeHtml(result.id)}">${expanded ? "Ẩn câu" : "Câu trả lời"}</button>
            <button class="table-delete" type="button" data-result-delete="${escapeHtml(result.id)}" aria-label="Xóa kết quả này">×</button>
          </td>
        </tr>
        ${answerDetails}
      `;
    })
    .join("");
}

function handleResultAction(event) {
  const detailButton = event.target.closest("[data-result-detail]");
  if (detailButton) {
    const id = detailButton.dataset.resultDetail;
    state.expandedResultId = state.expandedResultId === id ? null : id;
    renderResults();
    return;
  }
  const button = event.target.closest("[data-result-delete]");
  if (!button) return;
  state.results = state.results.filter((item) => item.id !== button.dataset.resultDelete);
  if (state.expandedResultId === button.dataset.resultDelete) {
    state.expandedResultId = null;
  }
  persist();
  renderResults();
}

function clearResults() {
  if (!state.results.length) {
    showStatus("Danh sách kết quả đang trống.");
    return;
  }
  if (!window.confirm(`Xóa toàn bộ ${state.results.length} kết quả đã quét?`)) return;
  state.results = [];
  persist();
  renderResults();
  showStatus("Đã xóa toàn bộ kết quả.");
}

function exportResults() {
  if (!state.results.length) {
    showStatus("Chưa có kết quả để xuất.", true);
    return;
  }
  const rows = [
    [
      "sbd",
      "name",
      "class",
      "exam_code",
      "score",
      "max_score",
      "correct",
      "scored_questions",
      "warnings",
      "image",
      ...Array.from({ length: 100 }, (_, index) => `q${index + 1}`),
    ],
    ...state.results.map((result) => [
      result.studentId,
      result.name,
      result.className,
      result.examCode,
      result.score === null ? "" : formatScore(result.score),
      result.maxScore === null ? "" : formatScore(result.maxScore),
      result.correct ?? "",
      result.scoredQuestions,
      result.warnings.join("; "),
      result.fileName,
      ...result.answers,
    ]),
  ];
  downloadCsv(rows, "form100-ket-qua.csv");
  showStatus("Đã xuất kết quả CSV.");
}

function exportStudents() {
  if (!state.students.length) {
    showStatus("Chưa có học sinh để xuất.", true);
    return;
  }
  const rows = [
    ["sbd", "name", "class"],
    ...state.students.map((student) => [
      student.id,
      student.name,
      student.className,
    ]),
  ];
  downloadCsv(rows, "form100-hoc-sinh.csv");
  showStatus("Đã xuất danh sách học sinh CSV.");
}

function downloadCsv(rows, filename) {
  const contents =
    "\uFEFF" +
    rows
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function showStatus(message, isError = false, duration = 4500) {
  ui.status.textContent = message;
  ui.status.classList.toggle("error", isError);
  ui.status.classList.add("visible");
  clearTimeout(state.statusTimer);
  state.statusTimer = setTimeout(() => {
    ui.status.classList.remove("visible");
  }, duration);
}

function formatScore(value) {
  return Number(value).toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
  });
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}
