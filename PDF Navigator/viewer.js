import * as pdfjsLib from "./pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL(
  "pdf.worker.min.mjs"
);

const params = new URLSearchParams(location.search);
const fileUrl = params.get("file");

const statusEl = document.getElementById("status");
const viewerEl = document.getElementById("viewer");
const titleEl = document.getElementById("title");
const counterEl = document.getElementById("counter");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");

const RENDER_SCALE = 1.5;

/** @type {{spans: HTMLElement[]}[]} */
let sentences = [];
let currentIndex = -1;

function setStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.remove("hidden");
}

function clearStatus() {
  statusEl.classList.add("hidden");
}

function updateCounter() {
  counterEl.textContent = sentences.length
    ? `${currentIndex + 1} / ${sentences.length}`
    : "0 / 0";
}

function highlightSentence(index) {
  if (currentIndex >= 0 && sentences[currentIndex]) {
    for (const span of sentences[currentIndex].spans) {
      span.classList.remove("active-sentence");
    }
  }
  currentIndex = index;
  if (currentIndex >= 0 && sentences[currentIndex]) {
    const spans = sentences[currentIndex].spans;
    for (const span of spans) {
      span.classList.add("active-sentence");
    }
    spans[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  updateCounter();
}

function goNext() {
  if (!sentences.length) return;
  highlightSentence(Math.min(currentIndex + 1, sentences.length - 1));
}

function goPrev() {
  if (!sentences.length) return;
  highlightSentence(Math.max(currentIndex - 1, 0));
}

document.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey) {
      goPrev();
    } else {
      goNext();
    }
  },
  true
);

prevBtn.addEventListener("click", goPrev);
nextBtn.addEventListener("click", goNext);

/**
 * Builds a sentence-level segmentation over the whole document from the
 * per-page text items, and figures out which DOM span(s) belong to each
 * sentence so they can be highlighted later.
 *
 * @param {{str: string, div: HTMLElement}[]} flatItems all text items in
 *   reading order across the whole document
 */
function buildSentences(flatItems) {
  let fullText = "";
  const ranges = []; // {start, end} per item, in fullText coordinates

  for (const item of flatItems) {
    const start = fullText.length;
    fullText += item.str;
    const end = fullText.length;
    ranges.push({ start, end });
    fullText += " "; // separator between items
  }

  const segmenterLocales = [undefined, "ka"]; // browser default, then Georgian
  let segments;
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(segmenterLocales[0], {
      granularity: "sentence",
    });
    segments = [...segmenter.segment(fullText)];
  } else {
    segments = fallbackSentenceSegment(fullText);
  }

  const result = [];
  let itemCursor = 0;

  for (const seg of segments) {
    const segStart = seg.index;
    const segEnd = seg.index + seg.segment.length;
    if (!seg.segment.trim()) continue; 

    const spans = [];
    let i = itemCursor;
    while (i < ranges.length && ranges[i].start < segEnd) {
      const r = ranges[i];
      const overlaps = r.end > segStart && r.start < segEnd;
      if (overlaps && flatItems[i].div && flatItems[i].str.trim()) {
        flatItems[i].div.classList.add("sentence-span");
        spans.push(flatItems[i].div);
      }
      if (r.end <= segEnd) {
        i++;
      } else {
        break;
      }
    }
    itemCursor = i;

    if (spans.length) {
      result.push({ spans });
    }
  }

  return result;
}

function fallbackSentenceSegment(text) {
  const out = [];
  const re = /[^.!?]+[.!?]*\s*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({ segment: m[0], index: m.index });
  }
  return out;
}

async function renderPdf(url) {
  const loadingTask = pdfjsLib.getDocument({ url });
  const pdf = await loadingTask.promise;

  titleEl.textContent = decodeURIComponent(
    url.split("/").pop() || "PDF Sentence Navigator"
  );

  const flatItems = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    setStatus(`იტვირთება გვერდი ${pageNum} / ${pdf.numPages}…`);

    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: RENDER_SCALE });

    const pageDiv = document.createElement("div");
    pageDiv.className = "page";
    pageDiv.style.width = `${viewport.width}px`;
    pageDiv.style.height = `${viewport.height}px`;

    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    pageDiv.appendChild(canvas);

    const textLayerDiv = document.createElement("div");
    textLayerDiv.className = "textLayer";
    pageDiv.appendChild(textLayerDiv);

    viewerEl.appendChild(pageDiv);

    await page.render({ canvasContext: ctx, viewport }).promise;

    const textContent = await page.getTextContent();
    const textLayer = new pdfjsLib.TextLayer({
      textContentSource: textContent,
      container: textLayerDiv,
      viewport,
    });
    await textLayer.render();

    const divs = textLayer.textDivs;
    const strs = textLayer.textContentItemsStr;
    for (let i = 0; i < divs.length; i++) {
      flatItems.push({ str: strs[i] ?? "", div: divs[i] });
    }
  }

  sentences = buildSentences(flatItems);
  clearStatus();
  updateCounter();

  if (sentences.length) {
    viewerEl.addEventListener(
      "click",
      () => {
      },
      { once: true }
    );
    highlightSentence(0);
  } else {
    setStatus(
      "ტექსტი ვერ მოიძებნა ამ დოკუმენტში."
    );
  }
}

if (!fileUrl) {
  setStatus("PDF ფაილი არ არის მითითებული.");
} else {
  renderPdf(fileUrl).catch((err) => {
    console.error(err);
    setStatus("PDF-ის ჩატვირთვა ვერ მოხერხდა: " + err.message);
  });
}
