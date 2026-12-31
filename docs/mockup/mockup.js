// Clickable mockup only. Nothing here is extension code: it fakes reading, saving and failing.
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const LONG_CHAT = 105;

const messages = $$(".msg");
const lastAnswer = $("#last-answer .body");
const lastAnswerHtml = lastAnswer.innerHTML;
const bar = $("#bar"), launch = $("#launch"), thread = $("#thread");

const state = { choosing: false, chosen: new Set(), extra: 0, lastTick: null, withQuestion: true, situation: "normal", missing: false, doc: [] };
let collecting = null, toastTimer;

const isWriting = i => state.situation === "writing" && i === messages.length - 1;
const questionFor = i => messages[i].dataset.role === "answer" && messages[i - 1]?.dataset.role === "prompt" ? i - 1 : null;
const count = () => state.chosen.size + state.extra;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const picturesIn = list => list.flatMap(i => $$("[data-picture]", messages[i]));
const inOrder = set => [...set].sort((a, b) => a - b);
const announce = text => { $("#announce").textContent = text; };

function toast(text) {
  const box = $("#toast");
  box.textContent = text; box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

/* ---------- Menus ---------- */
function closeMenus(returnFocus = false) {
  $$("[aria-haspopup][aria-expanded='true']").forEach(button => {
    button.setAttribute("aria-expanded", "false");
    button.nextElementSibling.hidden = true;
    if (returnFocus) button.focus();
  });
}
function toggleMenu(button) {
  const wasOpen = button.getAttribute("aria-expanded") === "true";
  closeMenus();
  if (wasOpen) return;
  button.setAttribute("aria-expanded", "true");
  button.nextElementSibling.hidden = false;
  $("button", button.nextElementSibling).focus();
}
document.addEventListener("click", e => { if (!e.target.closest(".menu, [aria-haspopup]")) closeMenus(); });
document.addEventListener("keydown", e => {
  const menu = e.target.closest?.(".menu");
  if (menu && ["ArrowDown", "ArrowUp"].includes(e.key)) {
    const items = $$("button", menu), step = e.key === "ArrowDown" ? 1 : -1;
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    e.preventDefault();
  } else if (e.key === "Escape") {
    if ($("[aria-haspopup][aria-expanded='true']")) closeMenus(true);
    else if (collecting) stopCollecting();
    else if (state.choosing && !$("#chat").hidden) stopChoosing();
  } else if (e.altKey && e.shiftKey && e.code === "KeyS" && !$("#chat").hidden) {
    e.preventDefault();
    state.choosing ? stopChoosing() : startChoosing();
  }
});

/* ---------- Screen 1: on the page ---------- */
function drawMessageControls() {
  messages.forEach((msg, i) => {
    $$(".save-one, .tick, .frame", msg).forEach(el => el.remove());
    const broken = state.situation === "changed";
    if (state.choosing && !broken) {
      const who = msg.dataset.role === "prompt" ? "your question" : "answer";
      const about = $("p", msg)?.textContent.slice(0, 50) ?? "";
      msg.insertAdjacentHTML("afterbegin", `<span class="frame"></span><div class="cl tick"><label><input type="checkbox" ${isWriting(i) ? "disabled" : ""}></label></div>`);
      const box = $(".tick input", msg);
      box.setAttribute("aria-label", `Save ${who}: ${about}`);
      if (isWriting(i)) {
        box.setAttribute("aria-describedby", "wait");
        $(".tick", msg).insertAdjacentHTML("beforeend", `<span class="wait" id="wait" style="width:max-content">Wait for this answer to finish</span>`);
      }
      box.addEventListener("click", e => tick(i, box.checked, e.shiftKey));
    } else if (!state.choosing && msg.dataset.role === "answer" && !isWriting(i) && !broken) {
      msg.insertAdjacentHTML("beforeend", `<div class="cl save-one"><div>
        <button type="button" class="open" aria-haspopup="true" aria-expanded="false" aria-label="Save this answer" title="Save this answer">${$(".mark").outerHTML}</button>
        <div class="menu" hidden><button type="button" data-do="pdf">Preview PDF</button><button type="button" data-do="md">Save Markdown</button></div></div></div>`);
      $(".open", msg).addEventListener("click", e => toggleMenu(e.currentTarget));
      $$(".menu button", msg).forEach(b => b.addEventListener("click", () => { closeMenus(true); saveOne(i, b.dataset.do); }));
    }
  });
  showChosen();
}

function saveOne(i, kind) {
  const list = new Set([i]);
  if (state.withQuestion && questionFor(i) !== null) list.add(questionFor(i));
  finish(kind, inOrder(list));
}

/* ---------- Screen 2: choosing ---------- */
function startChoosing() {
  closeMenus();
  Object.assign(state, { choosing: true, extra: 0, lastTick: null });
  state.chosen.clear();
  launch.hidden = true; bar.hidden = false;
  drawMessageControls(); drawBar();
  const top = thread.getBoundingClientRect().top;
  const inView = $$(".tick input").find(b => b.closest(".msg").getBoundingClientRect().bottom > top + 60);
  (inView ?? $("button", bar)).focus({ preventScroll: true });
}
function stopChoosing() {
  stopCollecting();
  state.choosing = false; state.chosen.clear(); state.extra = 0;
  bar.hidden = true; launch.hidden = false;
  drawMessageControls(); launch.focus();
}
function tick(i, on, range) {
  const from = range && state.lastTick !== null ? Math.min(i, state.lastTick) : i;
  const to = range && state.lastTick !== null ? Math.max(i, state.lastTick) : i;
  for (let n = from; n <= to; n++) {
    if (isWriting(n)) continue;
    if (on) {
      state.chosen.add(n);
      if (state.withQuestion && questionFor(n) !== null) state.chosen.add(questionFor(n));
    } else state.chosen.delete(n);
  }
  state.lastTick = i;
  showChosen(); drawBar();
}
function showChosen() {
  messages.forEach((msg, i) => {
    const on = state.choosing && state.chosen.has(i);
    msg.classList.toggle("chosen", on);
    const box = $(".tick input", msg);
    if (box) box.checked = on;
  });
}

function drawBar() {
  if (state.situation === "changed") {
    bar.innerHTML = `<span class="problem" role="alert">ChatGPT's page has changed and ChatLeaf cannot read it yet.</span>
      <button type="button" class="second" data-act="report">Report this</button><button type="button" data-act="cancel">Close</button>`;
    return;
  }
  const n = count(), off = n === 0 ? `aria-disabled="true"` : "";
  const all = messages.filter((_, i) => !isWriting(i)).length;
  const full = state.chosen.size === all && (state.situation !== "long" || n === LONG_CHAT);
  bar.innerHTML = `<span class="count">${n ? `${plural(n, "message")} selected` : "Tick the messages you want to save."}</span>
    <button type="button" data-act="${full ? "none" : "all"}">${full ? "Clear all" : "Select all"}</button>
    <button type="button" class="primary" data-act="pdf" ${off}>Preview PDF</button>
    <button type="button" class="second" data-act="md" ${off}>Save Markdown</button>
    <span class="more"><button type="button" class="square" data-act="more" aria-haspopup="true" aria-expanded="false" aria-label="More options" title="More options">⋯</button>
      <span class="menu" hidden><button type="button" data-act="copy" ${off}><span class="check"></span>Copy as Markdown</button>
      <button type="button" role="switch" aria-checked="${state.withQuestion}" data-act="question"><span class="check">${state.withQuestion ? "✓" : ""}</span>Tick the question with each answer</button></span></span>
    <button type="button" data-act="cancel">Cancel</button>`;
  announce(n ? `${plural(n, "message")} selected` : "");
}

bar.addEventListener("click", e => {
  const button = e.target.closest("button");
  if (!button || button.getAttribute("aria-disabled") === "true") return;
  const refocus = act => $(`[data-act="${act}"]`, bar)?.focus();
  const act = button.dataset.act;
  if (act === "more") toggleMenu(button);
  if (act === "cancel") stopChoosing();
  if (act === "all") selectAll();
  if (act === "none") { state.chosen.clear(); state.extra = 0; showChosen(); drawBar(); refocus("all"); }
  if (act === "stop") stopCollecting();
  if (act === "question") { state.withQuestion = !state.withQuestion; drawBar(); refocus("more"); }
  if (act === "copy") { closeMenus(true); const p = picturesIn(inOrder(state.chosen)).length; toast(p ? `Copied as Markdown. ${plural(p, "picture")} left out.` : "Copied as Markdown."); }
  if (act === "report") toast("The extension would open a GitHub issue form here.");
  if (act === "pdf" || act === "md") finish(act, inOrder(state.chosen));
});

function selectAll() {
  const ready = messages.map((_, i) => i).filter(i => !isWriting(i));
  const total = state.situation === "long" ? LONG_CHAT : ready.length;
  const startedAt = thread.scrollTop;
  state.chosen.clear(); state.extra = 0; showChosen();
  bar.innerHTML = `<span class="count" id="progress-text"></span><progress max="${total}" value="0" aria-label="Collecting messages"></progress>
    <button type="button" class="second" data-act="stop">Stop</button>`;
  $("[data-act='stop']", bar).focus();
  announce("Collecting messages");
  let n = 0;
  const step = () => {
    n++;
    const real = Math.ceil(n / total * ready.length);
    ready.slice(0, real).forEach(i => state.chosen.add(i));
    state.extra = n - state.chosen.size;
    showChosen();
    $("#progress-text").textContent = `Collecting ${n} of ${total}`;
    $("progress", bar).value = n;
    messages[ready[real - 1]].scrollIntoView({ block: "center", behavior: "instant" });
    if (n >= total) stopCollecting();
  };
  collecting = { timer: setInterval(step, total > 20 ? 45 : 150), startedAt };
  step();
}
function stopCollecting() {
  if (!collecting) return;
  clearInterval(collecting.timer);
  thread.scrollTop = collecting.startedAt;
  collecting = null;
  drawBar();
  $("[data-act='pdf']", bar)?.focus();
}

/* ---------- Saving ---------- */
function finish(kind, list, skipCheck = false) {
  const pictures = picturesIn(list);
  if (state.situation === "picture" && pictures.length && !skipCheck) return askAboutPicture(kind, list);
  if (!skipCheck) state.missing = false;
  if (kind === "pdf") return openPreview(list);
  const saved = pictures.length - (state.missing ? 1 : 0);
  if (state.choosing) stopChoosing();
  toast(saved > 0 ? `Saved Rain-tank-size.zip with ${plural(saved, "picture")}.` : "Saved Rain-tank-size.md");
}
function askAboutPicture(kind, list) {
  bar.hidden = false; launch.hidden = true;
  bar.innerHTML = `<span class="problem" role="alert">1 picture could not be saved.</span>
    <button type="button" class="primary" id="again">Try again</button>
    <button type="button" class="second" id="without">${kind === "pdf" ? "Preview without it" : "Save without it"}</button>
    <button type="button" id="back">Cancel</button>`;
  const close = () => { if (state.choosing) drawBar(); else { bar.hidden = true; launch.hidden = false; } };
  $("#again").onclick = () => { close(); state.missing = false; finish(kind, list, true); };
  $("#without").onclick = () => { close(); state.missing = true; finish(kind, list, true); };
  $("#back").onclick = () => { close(); (state.choosing ? $("[data-act='pdf']", bar) : launch).focus(); };
  $("#again").focus();
}

/* ---------- Screen 3: preview ---------- */
function showTab(name) {
  for (const t of ["chat", "preview"]) {
    $(`#${t}`).hidden = t !== name;
    $(`#tab-${t}`).setAttribute("aria-selected", t === name);
  }
  if (name === "preview") drawDocument();
}
function openPreview(list) {
  state.doc = list;
  $("#tab-preview").hidden = false;
  const notes = [];
  if (state.situation === "long" && state.extra) notes.push(`Mockup note: the real preview would show all ${count()} messages. These are ${list.length} of them.`);
  if (state.missing) notes.push("1 picture is missing. The document marks where it was.");
  $("#notice").hidden = !notes.length; $("#notice").textContent = notes.join(" ");
  showTab("preview");
  $("#desk").scrollTop = 0;
  $("#title").focus({ preventScroll: true });
}

function documentBlocks() {
  const head = document.createElement("header");
  head.className = "doc-head";
  const h1 = document.createElement("h1");
  h1.textContent = $("#title").value.trim() || "Untitled";
  head.append(h1);
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const line = text => { const p = document.createElement("p"); p.textContent = text; head.append(p); };
  if ($("#show-date").checked) line(`Saved on ${today}`);
  if ($("#show-link").checked) line("chatgpt.com/c/example-link");
  const blocks = [head];
  for (const i of state.doc) {
    const body = $(".body", messages[i]).cloneNode(true);
    if (state.missing) {
      const last = picturesIn(state.doc).at(-1).dataset.picture;
      const figure = $(`[data-picture="${last}"]`, body);
      if (figure) { figure.className = "missing"; figure.textContent = `Picture not saved: ${last}`; }
    }
    if (messages[i].dataset.role === "prompt") {
      const q = document.createElement("section");
      q.className = "question"; q.append(...body.children);
      blocks.push(q);
    } else blocks.push(...body.children);
  }
  return blocks;
}

function drawDocument() {
  const sheets = $("#sheets"), size = $("[name=size]:checked").value;
  sheets.className = `as-${$("[name=style]:checked").value}`;
  sheets.style.zoom = 1; sheets.replaceChildren();
  $("#page-rule").textContent = `@page { size: ${size}; margin: 0; }`;
  const newPage = () => {
    const sheet = document.createElement("section");
    sheet.className = "sheet"; sheet.dataset.size = size;
    sheet.innerHTML = `<div class="flow"></div><footer><span></span><span></span></footer>`;
    sheets.append(sheet);
    return sheet.firstElementChild;
  };
  let flow = newPage();
  for (const block of documentBlocks()) {
    flow.append(block);
    if (flow.scrollHeight <= flow.clientHeight || flow.children.length === 1) continue;
    // Too long: move it to a new page, and take along a heading, question or line that introduces it.
    const before = block.previousElementSibling;
    const introduces = before?.matches("h3, .question") || (before?.tagName === "P" && before.textContent.trim().endsWith(":"));
    const carry = introduces && flow.children.length > 2 ? [before, block] : [block];
    flow = newPage();
    flow.append(...carry);
  }
  const pages = $$(".sheet", sheets);
  pages.forEach((sheet, i) => {
    const [name, number] = $$("footer span", sheet);
    name.textContent = i ? $("#title").value.trim() || "Untitled" : "";
    number.textContent = `${i + 1} of ${pages.length}`;
  });
  $("#page-count").textContent = plural(pages.length, "page");
  fitPages();
}
function fitPages() {
  const sheets = $("#sheets"), desk = $("#desk"), sheet = $(".sheet");
  if (!sheet || $("#preview").hidden) return;
  const pad = parseFloat(getComputedStyle(desk).paddingLeft) * 2 + 8;
  const width = sheet.dataset.size === "A4" ? 794 : 816;
  sheets.style.zoom = Math.min(1, (desk.clientWidth - pad) / width);
}
addEventListener("resize", fitPages);
$(".settings").addEventListener("input", drawDocument);
$("#print").addEventListener("click", () => {
  const old = document.title;
  document.title = $("#title").value.trim() || "Untitled"; // becomes the suggested file name
  print();
  document.title = old;
});

/* ---------- Mockup controls ---------- */
function reset() {
  stopCollecting();
  Object.assign(state, { choosing: false, extra: 0, lastTick: null, missing: false, doc: [], situation: $("#situation").value });
  state.chosen.clear();
  lastAnswer.innerHTML = state.situation === "writing" ? `<p class="writing">Check these four things in the shop. The base must be flat and </p>` : lastAnswerHtml;
  bar.hidden = true; launch.hidden = false; $("#toast").hidden = true; $("#tab-preview").hidden = true;
  drawMessageControls(); showTab("chat");
  thread.scrollTop = state.situation === "writing" ? thread.scrollHeight : 0;
}
$("#situation").addEventListener("change", reset);
$("#reset").addEventListener("click", reset);
$("#dark").addEventListener("change", e => { document.documentElement.dataset.theme = e.target.checked ? "dark" : "light"; });
$("#tab-chat").addEventListener("click", () => showTab("chat"));
$("#tab-preview").addEventListener("click", () => showTab("preview"));
launch.addEventListener("click", startChoosing);
reset();

// Open a screen directly: index.html#choose, #preview or #report
if (location.hash === "#choose") startChoosing();
if (["#preview", "#report"].includes(location.hash)) {
  if (location.hash === "#report") $("[name=style][value=report]").checked = true;
  openPreview(messages.map((_, i) => i));
}
