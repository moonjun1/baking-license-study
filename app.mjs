import { chapters, practical, practicalPrecautions, official } from './content.mjs';
import { questions } from './questions.mjs';
import { studyFormulas, textbook, textbookMedia } from './textbook.mjs';
import { pdfStudy, readingSources } from './textbook-readings.mjs';

const app = document.querySelector('#app');
const examClockStatus = document.querySelector('#exam-clock-status');
const questionById = new Map(questions.map(question => [question.id, question]));
const questionsByTopic = new Map();
for (const question of questions) {
  if (!question.topic) continue;
  const topic = `${question.chapter}/${question.topic}`;
  const related = questionsByTopic.get(topic) ?? [];
  related.push(question);
  questionsByTopic.set(topic, related);
}
const chapterById = new Map(chapters.map(chapter => [chapter.id, chapter]));
const lessonsByChapter = new Map(chapters.map(({ id }) => [id, [
  ...textbook[id].sections,
  ...pdfStudy[id].map(({ id, title, body, reading, exercise }) => [id, title, body, reading, exercise]),
]]));
const textbookSectionCount = [...lessonsByChapter.values()].reduce((total, sections) => total + sections.length, 0);
const letters = ['A', 'B', 'C', 'D'];
const nav = [
  ['home', 'home', '학습 홈'], ['concepts', 'menu_book', '개념 학습'],
  ['quiz', 'quiz', '문제 풀기'], ['exam', 'timer', 'CBT 모의고사'],
  ['practical', 'oven_gen', '실기 가이드'], ['review', 'bookmark', '오답 노트'],
];
const sessionTitles = { practice: '문제 풀기', exam: 'CBT 모의고사', review: '오답 다시 풀기' };
const reviewTypeLabels = { incorrect: '오답', unanswered: '미응답', unknown: '선택 기록 없음' };
const storageKey = 'baking-license-study-v1';
const lastSectionKey = `${storageKey}-last-section`;
const savedSectionsKey = `${storageKey}-saved-sections`;
const mockSize = 60;
const mockDuration = 60 * 60 * 1000;
const passPercent = 60;
const practiceSize = 10;
const examDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
const mobileMenuLayout = window.matchMedia('(max-width: 720px)');

function restoreProgress() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function restoreLastSection() {
  try {
    return localStorage.getItem(lastSectionKey) ?? '';
  } catch {
    return '';
  }
}

function textbookPosition(position) {
  const [chapterId, topic] = position.split('/');
  if (position !== `${chapterId}/${topic}`) return;
  const section = lessonsByChapter.get(chapterId)?.find(([id]) => id === topic);
  return section ? { chapter: chapterById.get(chapterId), section } : undefined;
}

function restoreSavedSections() {
  try {
    const positions = JSON.parse(localStorage.getItem(savedSectionsKey));
    return new Set(Array.isArray(positions) ? positions.filter(position =>
      typeof position === 'string' && textbookPosition(position)) : []);
  } catch {
    return new Set();
  }
}

const progress = {
  completed: [], answered: {}, wrong: [], incorrectCounts: {}, practical: [], session: null,
  ...restoreProgress(),
};
if (!Array.isArray(progress.examHistory)) progress.examHistory = [];
if (progress.session?.kind === 'exam' && progress.session.finished) {
  const latest = progress.examHistory[0];
  if (!latest?.result) {
    const recovered = examRecord(progress.session, latest?.submittedAt ?? null, progress.examHistory.length || 1);
    if (!latest) progress.examHistory.push(recovered);
    else if (latest.total === recovered.total && latest.correct === recovered.correct && latest.unanswered === recovered.unanswered) {
      progress.examHistory[0] = { ...latest, id: recovered.id, result: recovered.result };
    }
  }
}
if (!progress.wrongAnswers || typeof progress.wrongAnswers !== 'object' || Array.isArray(progress.wrongAnswers)) {
  progress.wrongAnswers = {};
  const session = progress.session;
  for (const id of session?.ids ?? []) {
    const graded = session.kind === 'exam' ? session.finished : session.checked?.[id];
    const answer = session.answers[id];
    if (graded && answer !== 0 && progress.wrong.includes(id)) progress.wrongAnswers[id] = answer ?? null;
  }
}
let menuOpen = false;
let currentRoute = '';
let lastSection = restoreLastSection();
const savedSections = restoreSavedSections();
let conceptSearch = '';
let quizFilter = 'all';
let quizUnansweredOnly = false;
let practicalSearch = '';
let practicalFilter = 'all';
let practicalPdfUrl = '';
let reviewFilter = 'all';
let reviewType = 'all';
let reviewSearch = '';
let reviewOrder = 'default';
let resultFilter = null;
let clockId;
let storageAvailable = true;
const printDetails = [];

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    storageAvailable = false;
  }
}

function icon(name) {
  return `<span class="symbol" aria-hidden="true">${name}</span>`;
}

function action(label, actionId, variant = 'primary', iconName = 'arrow_forward', value = '') {
  return `<button class="btn ${variant}" data-action="${actionId}" data-value="${value}">${label}${iconName ? icon(iconName) : ''}</button>`;
}

function link(label, route, variant = 'ghost', iconName = 'arrow_forward') {
  return `<a class="btn ${variant}" href="#${route}">${label}${iconName ? icon(iconName) : ''}</a>`;
}

function conceptLink(chapter, label = '관련 개념', topic = '') {
  const route = topic ? `concepts/${chapter}/${topic}` : `concepts/${chapter}`;
  return `<a class="btn ghost" href="#${route}" data-concept="${chapter}" data-concept-topic="${topic}" aria-haspopup="dialog">${label}${icon('arrow_forward')}</a>`;
}

function external(label, href, variant = 'secondary') {
  return `<a class="btn ${variant}" href="${href.replaceAll('&', '&amp;')}" target="_blank" rel="noopener">${label}${icon('arrow_outward')}</a>`;
}

function chip(label) {
  return `<span class="chip">${label}</span>`;
}

function iconTile(name, color) {
  return `<span class="tile ${color}">${icon(name)}</span>`;
}

function intro(title, description) {
  return `<div class="page-intro"><h1>${title}</h1><p>${description}</p></div>`;
}

function emptyState(title, description, iconName, button = '') {
  return `<section class="panel empty">${iconTile(iconName, 'rose')}<h2>${title}</h2><p>${description}</p>${button}</section>`;
}

function chapterCard(chapter) {
  const done = progress.completed.includes(chapter.id);
  return `<a class="chapter-card panel" href="#concepts/${chapter.id}">
    <div class="card-top">${iconTile(chapter.icon, chapter.color)}${done ? chip('학습 완료') : ''}</div>
    <h3>${chapter.title}</h3><p>${chapter.description}</p>
    <div class="card-bottom"><span>핵심 요약 ${chapter.lessons.length}개 · 교재 ${lessonsByChapter.get(chapter.id).length}절</span>${icon('arrow_forward')}</div>
  </a>`;
}

function conceptExcerpt(paragraphs, terms) {
  let excerpt;
  for (const paragraph of paragraphs) {
    const text = paragraph.normalize('NFKC');
    const normalized = text.toLowerCase();
    const hits = terms.map(term => [normalized.indexOf(term), term.length]).filter(([index]) => index >= 0);
    if (hits.length <= (excerpt?.count ?? 0)) continue;
    const [index, length] = hits.sort(([first, firstLength], [second, secondLength]) => first - second || secondLength - firstLength)[0];
    excerpt = { text, index, length, count: hits.length };
  }
  if (!excerpt) return '';
  const { text, index, length } = excerpt;
  const start = Math.max(0, index - 18);
  const end = Math.min(text.length, index + length + 44);
  const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<p class="concept-excerpt">${start ? '…' : ''}${escape(text.slice(start, index))}<mark>${escape(text.slice(index, index + length))}</mark>${escape(text.slice(index + length, end))}${end < text.length ? '…' : ''}</p>`;
}

function chapterGrid(query = '') {
  const terms = [...new Set(query.normalize('NFKC').toLowerCase().match(/\S+/g) ?? [])];
  if (!terms.length) return { count: '', html: `<div class="chapter-grid">${chapters.map(chapterCard).join('')}</div>` };
  function matches(text) {
    const normalized = text.normalize('NFKC').toLowerCase();
    return terms.every(term => normalized.includes(term));
  }
  let chapterCount = 0;
  let sectionCount = 0;
  const results = chapters.map(chapter => {
    const sections = lessonsByChapter.get(chapter.id).filter(([id, title, body]) => matches([title, textbookMedia[id]?.title, ...body].join(' ')));
    const summary = [chapter.description, ...chapter.lessons.flat(2)];
    if (!sections.length && !matches([chapter.title, ...summary].join(' '))) return '';
    chapterCount += 1;
    sectionCount += sections.length;
    return `<div class="chapter-search-group">${chapterCard(chapter)}
      ${sections.length ? `<ul aria-label="${chapter.title}에서 찾은 교재 절">${sections.map(([id, title, body]) => {
        const mediaTitle = textbookMedia[id]?.title;
        return `<li><a href="#concepts/${chapter.id}/${id}">${title}</a>${conceptExcerpt(mediaTitle ? [...body, mediaTitle] : body, terms)}</li>`;
      }).join('')}</ul>` : conceptExcerpt(summary, terms)}
    </div>`;
  }).join('');
  return {
    count: `검색 결과 ${chapterCount}개 단원${sectionCount ? ` · 교재 ${sectionCount}절` : ''}`,
    html: results ? `<div class="chapter-grid chapter-search-grid">${results}</div>`
      : emptyState('일치하는 개념이 없어요', '검색어를 줄이거나 다른 단어를 입력해 보세요.', 'search'),
  };
}

function statCard(label, value, detail, iconName, color) {
  return `<div class="stat panel">${iconTile(iconName, color)}<div><div class="stat-label">${label}</div><div class="stat-value">${value}<small>${detail}</small></div></div></div>`;
}

function studyTotals() {
  const byChapter = new Map(chapters.map(chapter => [chapter.id, { total: 0, answered: 0, review: 0, applied: 0 }]));
  const reviewIds = new Set(progress.wrong);
  let answered = 0;
  let correct = 0;
  let review = 0;
  for (const question of questions) {
    const totals = byChapter.get(question.chapter);
    const answer = progress.answered[question.id];
    totals.total += 1;
    if (question.applied) totals.applied += 1;
    if (typeof answer === 'boolean') {
      totals.answered += 1;
      answered += 1;
      if (answer) correct += 1;
    }
    if (reviewIds.has(question.id)) {
      totals.review += 1;
      review += 1;
    }
  }
  return { byChapter, answered, correct, review };
}

function chapterProgressCard(chapter, { total, answered, review }) {
  const done = progress.completed.includes(chapter.id);
  const remaining = total - answered;
  return `<article class="chapter-progress-card panel">
    <div class="card-top">${iconTile(chapter.icon, chapter.color)}${done ? chip('학습 완료') : ''}</div>
    <h3><a href="#concepts/${chapter.id}">${chapter.title}${icon('arrow_forward')}</a></h3>
    <p>풀이 ${answered} / ${total}문항</p>
    <progress value="${answered}" max="${total}" aria-label="${chapter.title} 문제 풀이 진행률"></progress>
    <div class="button-row chapter-progress-actions">
      ${remaining ? `<button class="btn ghost" data-action="unanswered-chapter" data-value="${chapter.id}" aria-label="${chapter.title} 남은 ${remaining}문항 연습">남은 문제</button>` : ''}
      ${review ? `<button class="btn secondary" data-action="review-chapter" data-value="${chapter.id}" aria-label="${chapter.title} 복습 ${review}문항 보기">복습 ${review}문항</button>` : '<p>복습 0문항</p>'}
    </div>
  </article>`;
}

function lastSectionCard() {
  const recent = textbookPosition(lastSection);
  if (!recent) return '';
  const { chapter, section } = recent;
  return `<section class="panel resume-section" aria-labelledby="last-section-title">
    ${iconTile('menu_book', 'sage')}
    <div>
      <p>최근 읽은 절 · ${chapter.title}</p>
      <h2 id="last-section-title">${section[1]}</h2>
    </div>
    ${link('이어서 읽기', `concepts/${chapter.id}/${section[0]}`, 'secondary')}
  </section>`;
}

function home() {
  const { byChapter, answered, correct, review } = studyTotals();
  const accuracy = answered ? Math.round(correct / answered * 100) : 0;
  return `
    <div class="top-context"><span>${icon('home')} 학습 홈</span><span class="qualification">${icon('school')} 국가기술자격 · 제빵기능사</span></div>
    ${intro('제빵기능사 대시보드', '개념을 익히고, 문제를 풀며, 제빵기능사 시험을 준비하세요.')}
    <section class="hero">
      <div class="hero-picture" aria-hidden="true"></div>
      <div class="hero-copy">
        <span class="hero-tag"><span></span> 2026~2027년 출제기준</span>
        <h2>제빵기능사 필기,<br> 개념부터 실전까지</h2>
        <p>출제기준에 맞춘 핵심 개념과 실전 연습문제를<br class="desktop-break"> 한곳에서 공부하세요.</p>
        <div class="button-row">${link('개념 학습 시작', 'concepts', 'primary')}${link('모의고사 보기', 'exam', 'secondary', '')}</div>
      </div>
    </section>
    ${lastSectionCard()}
    <section class="home-section" aria-labelledby="progress-title">
      <div class="section-head"><div><h2 id="progress-title">나의 학습 현황</h2><p>학습은 이 브라우저에 자동으로 저장돼요.</p></div></div>
      <div class="stat-grid">
        ${statCard('완료한 개념 단원', progress.completed.length, ` / ${chapters.length}개`, 'menu_book', 'rose')}
        ${statCard('풀어본 문제', answered, ` / ${questions.length}문항`, 'quiz', 'gold')}
        ${statCard('최근 답안 정답률', `${accuracy}%`, '', 'task_alt', 'sage')}
        ${statCard('오답 노트', review, '문항', 'bookmark', 'rose')}
      </div>
    </section>
    <section class="home-section" aria-labelledby="topics-title">
      <div class="section-head"><h2 id="topics-title">단원별 학습 현황</h2>${link('전체 개념', 'concepts')}</div>
      <div class="chapter-grid">${chapters.map(chapter => chapterProgressCard(chapter, byChapter.get(chapter.id))).join('')}</div>
    </section>
    ${sources()}
  `;
}

function sources() {
  return `<footer class="sources"><span>Q-Net 공식 자료</span><div>
    ${external('종목 정보', official.exam, 'ghost')}
    ${external('출제기준', official.criteria, 'ghost')}
    ${external('실기 공개문제', official.practical['2027'], 'ghost')}
  </div></footer>`;
}

function concepts(chapter, topic) {
  if (!chapter) {
    const results = chapterGrid(conceptSearch);
    return `${intro('개념 학습', `8개 단원, 교재 ${textbookSectionCount}절에서 재료 원리부터 공정 진단과 생산 계산까지 공부하세요.`)}
      ${lastSectionCard()}
      <div class="toolbar">
        <label class="search">${icon('search')}<input type="search" id="concept-search" placeholder="개념이나 용어 검색" aria-label="개념이나 용어 검색"></label>
        <div class="button-row concept-tools"><span class="toolbar-note">${progress.completed.length} / ${chapters.length}개 단원 완료</span>
          ${link(savedSections.size ? `저장한 절 ${savedSections.size}개` : '저장한 절', 'concepts/saved', 'secondary', '')}
          ${link('계산 공식', 'concepts/formulas', 'secondary', '')}
          ${link('PDF 자료실', 'concepts/library', 'secondary', '')}</div>
      </div>
      <p id="concept-count" class="toolbar-note filter-count" role="status">${results.count}</p>
      <div id="concept-results">${results.html}</div>${sources()}`;
  }
  const done = progress.completed.includes(chapter.id);
  const next = chapters[chapters.indexOf(chapter) + 1];
  const { applied, review } = studyTotals().byChapter.get(chapter.id);
  return `
    ${link('전체 개념', 'concepts', 'back', 'arrow_back')}
    <header class="panel detail-intro">${iconTile(chapter.icon, chapter.color)}${intro(chapter.title, chapter.description)}${done ? chip('학습 완료') : ''}</header>
    <div class="button-row chapter-study-actions">
      ${applied ? action(`응용 ${applied}문항 풀기`, 'start-applied-chapter', 'primary', '', chapter.id) : ''}
      ${review ? action(`복습할 ${review}문항 보기`, 'review-chapter', 'secondary', '', chapter.id) : ''}
      ${action('인쇄·PDF 저장', 'print-chapter', 'secondary', '')}
    </div>
    ${chapterTextbook(chapter, topic)}
    <div class="panel detail-actions">
      <div class="button-row">${action(done ? '학습 완료 취소' : '학습 완료', 'complete', done ? 'secondary' : 'primary', done ? '' : 'check', chapter.id)}${action('이 단원 문제 풀기', 'start-chapter', 'secondary', 'arrow_forward', chapter.id)}</div>
      ${next ? link('다음 단원', `concepts/${next.id}`) : link('전체 단원', 'concepts')}
    </div>${sources()}`;
}

function chapterTextbook(chapter, topic) {
  const { check, sources } = textbook[chapter.id];
  const sections = lessonsByChapter.get(chapter.id);
  const topics = [['summary', '핵심 요약'], ...sections, ['check', '단원 확인'], ['sources', '참고 자료']];
  return `<nav class="panel textbook-contents" aria-labelledby="textbook-contents">
      <h2 id="textbook-contents" tabindex="-1">차례</h2>
      <ul>${topics.map(([id, title, , reading]) => `<li><a href="#concepts/${chapter.id}/${id}"${topic === id ? ' aria-current="location"' : ''}>
        <span>${title}</span>${textbookMedia[id] ? '<small>사진·영상</small>' : reading ? '<small>PDF</small>' : ''}</a></li>`).join('')}</ul>
    </nav>
    <section class="textbook-summary" aria-labelledby="textbook-summary">
      <h2 id="textbook-summary" tabindex="-1">핵심 요약</h2>
      ${chapterLessons(chapter, 'h3')}
      ${textbookReadingNavigation(chapter.id, topics, 'summary')}
    </section>
    <div class="textbook-body">
      ${sections.map(section => {
        const [id, title] = section;
        const position = `${chapter.id}/${id}`;
        const saved = savedSections.has(position);
        const related = questionsByTopic.get(position);
        return `<section class="panel textbook-section" aria-labelledby="textbook-${id}">
          <div class="textbook-section-heading">
            <h2 id="textbook-${id}" tabindex="-1">${title}</h2>
            <button class="btn ghost section-bookmark" data-action="toggle-saved-section" data-value="${position}" aria-label="${title} 절 저장" aria-pressed="${saved}">절 저장${icon(saved ? 'check' : 'bookmark')}</button>
          </div>
          ${textbookSectionBody(section)}
          ${related?.length ? `<div class="textbook-practice">${action(`이 절 문제 ${related.length}문항 풀기`, 'start-topic-practice', 'secondary', '', position)}</div>` : ''}
          ${textbookReadingNavigation(chapter.id, topics, id)}
        </section>`;
      }).join('')}
    </div>
    <section class="panel textbook-section" aria-labelledby="textbook-check">
      <h2 id="textbook-check" tabindex="-1">단원 확인</h2>
      <div class="textbook-check">${check.map(([prompt, answer]) => `<details><summary>${prompt}</summary><p>${answer}</p></details>`).join('')}</div>
      ${textbookReadingNavigation(chapter.id, topics, 'check')}
    </section>
    <section class="panel textbook-section" aria-labelledby="textbook-sources">
      <h2 id="textbook-sources" tabindex="-1">참고 자료</h2>
      <ul class="textbook-sources"><li>${external('Q-Net · 제빵기능사 출제기준', official.criteria, 'ghost')}</li>
        ${sources.map(([title, href]) => `<li>${external(title, href, 'ghost')}</li>`).join('')}
        <li>${link('공개 PDF 자료실', 'concepts/library')}</li>
      </ul>
      ${textbookReadingNavigation(chapter.id, topics, 'sources')}
    </section>`;
}

function textbookReadingNavigation(chapterId, topics, id) {
  const index = topics.findIndex(([topicId]) => topicId === id);
  const previous = topics[index - 1];
  const next = topics[index + 1];
  const route = `concepts/${chapterId}`;
  return `<div class="button-row textbook-navigation">
    ${previous ? link(`이전 · ${previous[1]}`, `${route}/${previous[0]}`, 'ghost', '') : ''}
    ${link('차례로 이동', `${route}/contents`, 'ghost', '')}
    ${next ? link(`다음 · ${next[1]}`, `${route}/${next[0]}`, 'secondary') : ''}
  </div>`;
}

function savedConcepts() {
  const heading = link('전체 개념', 'concepts', 'back', 'arrow_back')
    + intro('저장한 절', '다시 읽고 싶은 교재 절을 이 브라우저에 모아 둡니다.');
  if (!savedSections.size) {
    return heading + emptyState('저장한 절이 없어요', '교재 절의 절 저장 버튼을 누르면 여기에 표시돼요.', 'bookmark', link('개념 학습', 'concepts', 'secondary'));
  }
  return heading + `<div class="lesson-stack saved-concepts">${[...savedSections].reverse().map(position => {
    const { chapter, section: [, title] } = textbookPosition(position);
    return `<article class="panel saved-concept">
      <div><p>${chapter.title}</p><h2><a href="#concepts/${position}">${title}${icon('arrow_forward')}</a></h2></div>
      <button class="btn secondary" data-action="toggle-saved-section" data-value="${position}" aria-label="${title} 저장 해제">저장 해제</button>
    </article>`;
  }).join('')}</div>`;
}

function formulaGuide() {
  return `${link('전체 개념', 'concepts', 'back', 'arrow_back')}
    ${intro('계산 공식', '제빵률, 반죽 온도, 손실률, 열량 계산에서 분모와 단위를 확인하세요.')}
    <div class="formula-grid">${studyFormulas.map(({ title, topic, formulas, note, example }) => `<article class="panel formula-card">
      <h2>${title}</h2>
      <ul class="formula-lines">${formulas.map(formula => `<li>${formula}</li>`).join('')}</ul>
      <p>${note}</p>
      <details class="lesson-example"><summary>계산 예시</summary><p>${example}</p></details>
      ${topic === 'production/reverse-formula' ? batchCalculator() : ''}
      <a class="btn ghost" href="#concepts/${topic}" aria-label="${title} 교재에서 더 읽기">교재에서 더 읽기${icon('arrow_forward')}</a>
    </article>`).join('')}</div>${sources()}`;
}

function batchCalculator() {
  return `<details class="lesson-example">
    <summary>내 배합으로 계산하기</summary>
    <p id="batch-guide">굽기 전 목표 반죽량과 기준 가루 100%를 포함한 총 제빵률을 입력하세요. 물이나 소금처럼 기준 가루에 포함되지 않는 재료 한 가지의 중량을 구해요.</p>
    <form id="batch-calculator" aria-describedby="batch-guide">
      <div class="batch-fields">
        <label for="batch-weight">목표 반죽량(g)<input id="batch-weight" name="weight" type="number" inputmode="decimal" min="0" step="any" value="3120" required></label>
        <label for="batch-total">총 제빵률(%)<input id="batch-total" name="total" type="number" inputmode="decimal" min="100" step="any" value="156" required></label>
        <label for="batch-ingredient">재료 제빵률(%)<input id="batch-ingredient" name="ingredient" type="number" inputmode="decimal" min="0" step="any" value="55" required></label>
      </div>
      <button class="btn secondary" type="submit">배합 환산하기</button>
      <output for="batch-weight batch-total batch-ingredient" aria-label="배합 환산 결과" aria-atomic="true"></output>
    </form>
  </details>`;
}

function calculateBatch(form) {
  const { weight, total, ingredient } = form.elements;
  const doughWeight = weight.valueAsNumber;
  const totalRate = total.valueAsNumber;
  const ingredientRate = ingredient.valueAsNumber;
  if (doughWeight <= 0) {
    weight.setCustomValidity('목표 반죽량은 0g보다 커야 해요.');
    weight.reportValidity();
    return;
  }
  if (ingredientRate + 100 > totalRate) {
    ingredient.setCustomValidity('재료 제빵률은 총 제빵률에서 기준 가루 100%를 뺀 값보다 클 수 없어요.');
    ingredient.reportValidity();
    return;
  }
  const flourWeight = doughWeight / (totalRate / 100);
  const ingredientWeight = doughWeight * (ingredientRate / totalRate);
  const format = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 8 }).format;
  form.querySelector('output').textContent = [
    `기준 가루 ${format(doughWeight)} ÷ (${format(totalRate)} ÷ 100) = ${format(flourWeight)}g`,
    `재료 ${format(flourWeight)} × (${format(ingredientRate)} ÷ 100) = ${format(ingredientWeight)}g`,
  ].join('\n');
}

function textbookSectionBody([id, , body, reading, exercise]) {
  return `
    ${body.slice(0, 2).map(paragraph => `<p>${paragraph}</p>`).join('')}
    ${textbookMedia[id] ? textbookVisual(textbookMedia[id]) : ''}
    ${body.slice(2).map(paragraph => `<p>${paragraph}</p>`).join('')}
    ${exercise ? `<div class="textbook-check pdf-exercise"><details><summary>${exercise[0]}</summary><p>${exercise[1]}</p></details></div>` : ''}
    ${reading ? textbookReading(reading) : ''}`;
}

function textbookReading(reading) {
  return `<div class="textbook-reading">
    <strong>원문에서 더 읽기</strong>
    <ul>${reading.map(([key, start, end]) => {
      const source = readingSources[key];
      const page = start === end ? start : `${start}~${end}`;
      return `<li>${external(`${source.title} · PDF ${page}쪽${source.access ? ` · ${source.access}` : ''}`, source.href, 'ghost')}</li>`;
    }).join('')}</ul>
  </div>`;
}

function conceptLibrary() {
  return `
    ${link('전체 개념', 'concepts', 'back', 'arrow_back')}
    ${intro('PDF 자료실', '기관이 공개한 원문을 모았습니다. 교재에 표시한 쪽수는 PDF 뷰어에서 첫 장을 1쪽으로 센 번호입니다.')}
    <div class="pdf-library">${Object.entries(readingSources).map(([key, source]) => {
      const related = chapters.flatMap(chapter => {
        const first = pdfStudy[chapter.id].find(section => section.reading.some(([doc]) => doc === key));
        return first ? [[chapter, first.id]] : [];
      });
      const access = source.access ?? '원본 PDF 열기';
      return `<article class="panel pdf-card">
        <p class="pdf-card-meta">${source.publisher} · ${source.language} · ${source.pages}쪽</p>
        <h2>${source.title}</h2>
        ${source.original ? `<p class="pdf-card-original" lang="en">${source.original}</p>` : ''}
        <p>${source.overview}</p>
        ${related.length ? `<ul class="pdf-card-topics" aria-label="관련 교재 절">${related.map(([chapter, id]) => `<li><a href="#concepts/${chapter.id}/${id}">${chapter.title}</a></li>`).join('')}</ul>` : ''}
        <div class="pdf-card-action"><a class="btn secondary" href="${source.href.replaceAll('&', '&amp;')}" target="_blank" rel="noopener" aria-label="${access} · ${source.title}">${access}${icon('arrow_outward')}</a></div>
      </article>`;
    }).join('')}</div>${sources()}`;
}

function textbookVisual({ image, alt, caption, title, href, cue }) {
  return `<div class="textbook-visual">
    <figure>
      <img src="./assets/textbook/${image}.webp" alt="${alt}" width="960" height="640" loading="lazy" decoding="async">
      <figcaption>${caption} <small>AI 생성 학습 이미지</small></figcaption>
    </figure>
    <aside class="textbook-video" aria-labelledby="video-${image}">
      <span class="textbook-video-source">King Arthur Baking · 영어</span>
      <h3 id="video-${image}">${title}</h3>
      <p>${cue}</p>
      <a class="btn secondary" href="${href}" target="_blank" rel="noopener" aria-label="시연 영상 보기 · ${title} (새 탭)">시연 영상 보기 ${icon('arrow_outward')}</a>
    </aside>
  </div>`;
}

function chapterLessons(chapter, headingTag = 'h2') {
  return `<div class="lesson-stack">${chapter.lessons.map(([title, explanation, example]) => `<section class="panel lesson"><${headingTag}>${title}</${headingTag}><p>${explanation}</p>
    ${example ? `<details class="lesson-example"><summary>${example[0]}</summary><ol>${example.slice(1).map(step => `<li>${step}</li>`).join('')}</ol></details>` : ''}
  </section>`).join('')}</div>`;
}

function showConcept(linkElement, chapter, topic) {
  const dialog = document.querySelector('#concept-preview');
  const section = lessonsByChapter.get(chapter.id).find(([id]) => id === topic);
  dialog.innerHTML = `<header class="concept-preview-head"><h2 id="concept-preview-title">${section?.[1] ?? chapter.title}</h2>
    <form method="dialog"><button class="btn secondary" autofocus>닫기${icon('close')}</button></form></header>
    <div class="concept-preview-body" tabindex="0" role="region" aria-label="단원 내용">
      ${section ? `<div class="textbook-section concept-preview-section">${textbookSectionBody(section)}</div>` : chapterLessons(chapter, 'h3')}
    </div>
    <footer class="concept-preview-foot">
      ${section ? link('교재에서 이 절 보기', `concepts/${chapter.id}/${topic}`) : ''}
      ${link('단원 전체 보기', `concepts/${chapter.id}`)}
    </footer>`;
  linkElement.focus({ preventScroll: true });
  dialog.showModal();
}

function chapterSelect(selected, name) {
  return `<label class="select-label">학습 단원<select id="${name}"><option value="all">전체 단원</option>
    ${chapters.map(chapter => `<option value="${chapter.id}" ${selected === chapter.id ? 'selected' : ''}>${chapter.title}</option>`).join('')}</select></label>`;
}

function quizCandidates() {
  return questions.filter(question => (quizFilter === 'all' || question.chapter === quizFilter)
    && (!quizUnansweredOnly || typeof progress.answered[question.id] !== 'boolean'));
}

function quiz() {
  const pool = quizCandidates();
  const count = pool.length;
  const applied = pool.filter(question => question.applied).length;
  const label = quizFilter === 'all' ? '전체 단원' : chapterById.get(quizFilter).title;
  const header = `${intro('문제 풀기', '2026~2027년 출제기준을 바탕으로 만든 연습문제를 풀어 보세요.')}
    <div class="toolbar">${chapterSelect(quizFilter, 'quiz-filter')}
      <label class="select-label">풀이 상태<select id="quiz-status">
        <option value="all">전체 문제</option><option value="unanswered" ${quizUnansweredOnly ? 'selected' : ''}>아직 안 푼 문제만</option>
      </select></label>
    </div>`;
  if (!count) {
    return header + emptyState('선택한 범위의 문제를 모두 풀었어요', '같은 단원의 전체 문제를 다시 풀 수 있어요.', 'task_alt', action('전체 문제 보기', 'show-all-quiz')) + sources();
  }
  return `${header}
    <div class="mode-grid">
      ${count > practiceSize ? `<section class="panel mode-card">${iconTile('quiz', 'rose')}<h2>빠른 학습</h2><p>10문항을 풀고 문항마다 정답과 해설을 확인해요.</p>
        <p class="selection-summary">${label} · ${practiceSize}문항</p>
        ${action('10문항 시작', 'start-quick')}
      </section>` : ''}
      <section class="panel mode-card">${iconTile('library_books', 'gold')}<h2>${quizUnansweredOnly ? '남은 문제 풀기' : '문제은행 전체 풀기'}</h2><p>선택한 범위의 모든 문제를 풀이해요. 시간 제한은 없어요.</p>
        <p class="selection-summary">${label} · ${count}문항</p>
        ${action(quizUnansweredOnly ? `남은 ${count}문항 시작` : `${count}문항 시작`, 'start-all', count <= practiceSize ? 'primary' : 'secondary')}
      </section>
      ${applied && applied < count ? `<section class="panel mode-card">${iconTile('calculate', 'sage')}<h2>응용 문제</h2><p>배합 계산과 작업 상황을 바탕으로 판단하는 문제를 풀어요.</p>
        <p class="selection-summary">${label} · ${applied}문항</p>
        ${action(`응용 ${applied}문항 시작`, 'start-applied', 'secondary')}
      </section>` : ''}
    </div>
    <p class="fine-print">수록 문항은 학습용 창작 문제입니다.</p>${sources()}`;
}

function exam() {
  const latest = progress.session;
  const examSession = latest?.kind === 'exam';
  return `${intro('CBT 모의고사', '필기시험과 같은 문항 수와 시간으로 실력을 점검하세요.')}
    <section class="panel exam-start">
      ${iconTile('timer', 'rose')}<h2>제빵기능사 필기 모의고사</h2>
      <p>4지선다 연습문항을 풀고 제출 후 점수와 해설을 확인할 수 있어요.</p>
      <div class="exam-facts"><div><strong>60문항</strong><span>4지선다</span></div><div><strong>60분</strong><span>제한 시간</span></div><div><strong>36문항</strong><span>합격 기준 · 60점</span></div></div>
      <div class="button-row exam-actions">
        ${action('모의고사 시작', 'start-exam')}
        ${examSession ? link(latest.finished ? '최근 결과 보기' : '시험 이어서 풀기', 'session', 'secondary', '') : ''}
      </div>
    </section>${examHistory()}${sources()}`;
}

function examRecord(session, submittedAt, attempt) {
  return {
    id: `attempt-${submittedAt ?? 'previous'}-${attempt}`,
    total: session.ids.length,
    correct: session.ids.filter(id => session.answers[id] === 0).length,
    unanswered: session.ids.filter(id => session.answers[id] === undefined).length,
    submittedAt,
    result: { ids: [...session.ids], answers: { ...session.answers }, marked: [...(session.marked ?? [])] },
  };
}

function scorePercent(correct, total) {
  return Math.round(correct * 100 / total);
}

function passed(correct, total) {
  return correct * 100 >= total * passPercent;
}

function examTrend(scores) {
  if (scores.length < 2) return '';
  const recent = scores.slice(0, 6).reverse();
  const firstAttempt = scores.length - recent.length + 1;
  const change = scores[0] - scores[1];
  const comparison = change === 0 ? '직전 응시와 같은 점수' : `직전 응시보다 ${Math.abs(change)}점 ${change > 0 ? '상승' : '하락'}`;
  return `<figure class="panel exam-trend" aria-labelledby="exam-trend-title">
    <figcaption class="exam-trend-caption"><div><h3 id="exam-trend-title">최근 ${recent.length}회 점수 변화</h3><p>${comparison}</p></div>
      <p class="exam-trend-legend">합격 기준 ${passPercent}점</p></figcaption>
    <ol class="exam-trend-bars" role="list" style="--trend-target:${passPercent}%">
      ${recent.map((score, index) => `<li><strong>${score}점</strong><span class="exam-trend-track" aria-hidden="true">
        <span class="exam-trend-bar" style="--trend-score:${score}%"></span></span><span>${firstAttempt + index}회</span></li>`).join('')}
    </ol>
  </figure>`;
}

function examHistory() {
  const history = progress.examHistory;
  if (!history.length) return '';
  const scores = history.map(({ correct, total }) => scorePercent(correct, total));
  return `<section class="result-topics" aria-labelledby="exam-history-title">
    <div class="section-head"><div><h2 id="exam-history-title">모의고사 기록</h2><p>응시할 때마다 이 브라우저에 결과가 저장돼요.</p></div></div>
    <dl class="exam-history-totals">
      <div><dt>응시 횟수</dt><dd>${history.length}회</dd></div>
      <div><dt>최근 점수</dt><dd>${scores[0]}점</dd></div>
      <div><dt>최고 점수</dt><dd>${Math.max(...scores)}점</dd></div>
    </dl>
    ${examTrend(scores)}
    <ol class="panel exam-history-list">${history.map(({ id, total, correct, unanswered, submittedAt, result }, index) => `<li>
      <div>${submittedAt ? `<time datetime="${new Date(submittedAt).toISOString()}">${examDate.format(submittedAt)}</time>` : '<strong>이전 모의고사</strong>'}
        <p>정답 ${correct} / ${total}문항 · 미응답 ${unanswered}문항</p></div>
      <div class="exam-history-score"><strong>${scores[index]}점</strong><span class="chip ${passed(correct, total) ? 'positive' : ''}">${passed(correct, total) ? '기준 달성' : '기준 미달'}</span>
        ${result ? `<a class="btn secondary" href="#exam/${encodeURIComponent(id)}" aria-label="${history.length - index}회 모의고사 해설 보기">해설 보기</a>` : ''}</div>
    </li>`).join('')}</ol>
  </section>`;
}

function archivedExamResult(id) {
  const index = progress.examHistory.findIndex(record => record.id && encodeURIComponent(record.id) === id);
  const record = progress.examHistory[index];
  const back = link('모의고사 기록', 'exam', 'back', 'arrow_back');
  if (!record?.result) return back + emptyState('해당 시험의 해설 기록을 찾을 수 없어요', '모의고사 기록으로 돌아가 다른 시험을 선택하세요.', 'history');
  const attempt = progress.examHistory.length - index;
  const date = record.submittedAt ? ` · ${examDate.format(record.submittedAt)}` : '';
  return back + result({ kind: 'exam', ...record.result }, `CBT 모의고사 ${attempt}회${date}`);
}

function practicalCandidates() {
  const terms = practicalSearch.normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  return practical.filter(task => {
    const done = progress.practical.includes(task.name);
    if ((practicalFilter === 'done' && !done) || (practicalFilter === 'pending' && done)) return false;
    const label = `${task.name} ${task.type} 과제`;
    return terms.every(term => {
      const number = term.match(/^(?:과제)?(\d+)(?:번)?$/);
      return number ? task.number === Number(number[1]) : label.includes(term);
    });
  });
}

function practicalProgress(visible) {
  const complete = practical.filter(task => progress.practical.includes(task.name)).length;
  return `${complete} / ${practical.length}개 연습 완료${practicalFilter !== 'all' || practicalSearch.trim() ? ` · ${visible}개 표시` : ''}`;
}

function practicalResults(tasks) {
  if (!tasks.length) return emptyState('조건에 맞는 과제가 없어요', '품목 검색어 또는 연습 상태를 바꿔 보세요.', 'search');
  return `<div class="practical-grid">${tasks.map(task => {
    const key = task.name;
    const checked = progress.practical.includes(key);
    return `<article class="panel practical-card"><div class="card-top">${iconTile('bakery_dining', 'gold')}${chip(`과제 ${task.number} · ${task.type}`)}</div>
      <h2>${task.name}</h2><span class="task-duration">${icon('schedule')} ${task.duration}</span>
      <dl class="task-specs"><div><dt>반죽 온도</dt><dd>${task.temperature}℃</dd></div>
        ${task.portion ? `<div><dt>분할 중량</dt><dd>${task.portion}</dd></div>` : ''}
        <div><dt>성형·제출</dt><dd>${task.quantity}</dd></div>
        <div><dt>개별 PDF</dt><dd>${task.number}.${task.name}.pdf</dd></div>
        <div><dt>통합본</dt><dd>${task.documentPage}쪽</dd></div></dl>
      <p>${task.tip}</p>
      <div class="button-row practical-card-actions">
        <label class="check-label"><input type="checkbox" data-practical="${key}" aria-label="${key} 연습 완료" ${checked ? 'checked' : ''}> 연습 완료</label>
        ${practicalPdfUrl ? `<a class="btn secondary" href="${practicalPdfUrl}#page=${task.documentPage}" target="_blank" rel="noopener" aria-label="${key} 문제지 열기, ${task.documentPage}쪽">문제지 열기${icon('arrow_outward')}</a>` : ''}
      </div></article>`;
  }).join('')}</div>`;
}

function practicalPage() {
  const tasks = practicalCandidates();
  return `${intro('실기 가이드', '공식 공개과제를 확인하고 연습한 품목을 기록하세요.')}
    <section class="panel practical-top">
      <div><h2>Q-Net 실기 공개과제</h2><p>과제별 배합, 제출 수량, 작업 시간은 응시 연도의 공식 문제지에서 확인하세요.</p></div>
      <div class="button-row">
        ${external('제빵 문제지 ZIP', official.practicalDocuments.archive)}
        ${external('실기 변경사항 PDF', official.practicalDocuments.changes)}
        ${external('2027년 공식 자료', official.practical['2027'], 'ghost')}
      </div>
    </section>
    <details class="panel practical-precautions">
      <summary><strong>2027년 실기 공통 유의사항</strong><span>제출 시각 · 오븐 장갑 · 내 작품 확인 · 달걀 계량</span></summary>
      <dl>${practicalPrecautions.map(([title, description]) => `<div><dt>${title}</dt><dd>${description}</dd></div>`).join('')}</dl>
      ${external('Q-Net 변경사항 PDF · 1~2쪽', official.practicalDocuments.changes, 'ghost')}
    </details>
    <section class="panel practical-document">
      <div><h2>통합 문제지 열기</h2><p>내려받은 공식 ZIP을 풀고 ${official.practicalDocuments.merged.name}를 선택하면 각 과제의 첫 페이지를 열 수 있어요.</p></div>
      <label for="practical-document" class="select-label">통합 PDF 선택</label>
      <input type="file" id="practical-document" accept="application/pdf,.pdf" aria-describedby="practical-document-status">
      <p id="practical-document-status" aria-live="polite">${practicalPdfUrl ? '공식 2027년 통합본이 연결됐어요.' : '선택한 파일은 이 브라우저 안에서만 열어요.'}</p>
    </section>
    <div class="section-head practical-head"><div><h2>2027년 공개 과제 ${practical.length}개</h2><p>2027년부터 빵도넛은 공개 과제에서 제외됩니다.</p></div></div>
    <div class="toolbar practical-toolbar">
      <label class="search">${icon('search')}<input type="search" id="practical-search" placeholder="품목명, 분류 또는 과제 번호" aria-label="실기 과제 검색"></label>
      <label class="select-label">연습 상태<select id="practical-filter">
        <option value="all">전체 과제</option>
        <option value="pending" ${practicalFilter === 'pending' ? 'selected' : ''}>아직 연습하지 않음</option>
        <option value="done" ${practicalFilter === 'done' ? 'selected' : ''}>연습 완료</option>
      </select></label>
    </div>
    <p class="toolbar-note filter-count" id="practical-progress" role="status">${practicalProgress(tasks.length)}</p>
    <div id="practical-results">${practicalResults(tasks)}</div>${sources()}`;
}

function refreshPracticalList(updateCards = true) {
  const tasks = practicalCandidates();
  const status = document.querySelector('#practical-progress');
  const message = practicalProgress(tasks.length);
  if (status.textContent !== message) status.textContent = message;
  if (updateCards) document.querySelector('#practical-results').innerHTML = practicalResults(tasks);
}

async function connectPracticalDocument(input) {
  const file = input.files[0];
  if (!file) return;
  const source = official.practicalDocuments.merged;
  const status = document.querySelector('#practical-document-status');
  status.textContent = '공식 통합본인지 확인 중이에요.';
  try {
    if (file.size !== source.bytes) throw new Error('Unexpected PDF size');
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    if (!input.isConnected || input.files[0] !== file) return;
    const checksum = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (checksum !== source.sha256) throw new Error('Unexpected PDF checksum');
    if (practicalPdfUrl) URL.revokeObjectURL(practicalPdfUrl);
    practicalPdfUrl = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
    status.textContent = '공식 2027년 통합본이 연결됐어요.';
    refreshPracticalList();
  } catch {
    if (input.isConnected && input.files[0] === file) {
      status.textContent = '통합본을 확인하지 못했어요. 2027년 공식 ZIP의 merged.pdf를 선택하거나 개별 PDF를 열어 주세요.';
      input.value = '';
    }
  }
}

function updatePracticalSearch(value) {
  if (value === practicalSearch) return;
  practicalSearch = value;
  refreshPracticalList();
}

function reviewAnswerType(id) {
  const answer = progress.wrongAnswers[id];
  if (answer === null) return 'unanswered';
  return Number.isInteger(answer) ? 'incorrect' : 'unknown';
}

function reviewCandidates() {
  const terms = reviewSearch.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = progress.wrong.map(id => questionById.get(id)).filter(question => {
    if (!question || (reviewFilter !== 'all' && question.chapter !== reviewFilter)) return false;
    if (reviewType !== 'all' && reviewAnswerType(question.id) !== reviewType) return false;
    const text = `${question.prompt} ${question.choices.join(' ')} ${question.explanation}`.normalize('NFKC').toLowerCase();
    return terms.every(term => text.includes(term));
  });
  if (reviewOrder === 'frequent') matches.sort((a, b) => (progress.incorrectCounts[b.id] ?? 0) - (progress.incorrectCounts[a.id] ?? 0));
  return matches;
}

function answerComparison(question, answer) {
  const selected = answer === null ? '미응답' : question.choices[answer] ?? '선택 기록 없음';
  return `<dl class="answer-comparison">
    <div><dt>선택한 답</dt><dd>${selected}</dd></div>
    <div><dt>정답</dt><dd>${question.choices[0]}</dd></div>
  </dl>`;
}

function reviewResults(matches) {
  if (!matches.length) {
    return emptyState('조건에 맞는 오답이 없어요', '검색어, 단원 또는 응답 구분을 바꿔 보세요.', 'search', action('전체 오답 보기', 'reset-review-filters', 'secondary', ''));
  }
  return `<div class="button-row review-actions">
      ${action(`${matches.length}문항 다시 풀기`, 'start-review')}
      ${matches.length > practiceSize ? action(reviewOrder === 'frequent' ? `목록 앞 ${practiceSize}문항 복습` : `${practiceSize}문항 빠른 복습`, 'start-review-quick', 'secondary', '') : ''}
    </div>
    <div class="lesson-stack">${matches.map(question => {
      const answer = progress.wrongAnswers[question.id];
      const type = reviewAnswerType(question.id);
      const incorrectCount = progress.incorrectCounts[question.id];
      return `<details class="panel wrong"><summary><span>${chip(chapterById.get(question.chapter).title)} ${chip(reviewTypeLabels[type])} ${incorrectCount ? chip(`${incorrectCount}회 틀림`) : ''} <strong>${question.prompt}</strong></span>${icon('chevron_right')}</summary>
        <div>${answerComparison(question, answer)}<p>${question.explanation}</p>
          <div class="button-row">
            ${conceptLink(question.chapter, '관련 개념', question.topic)}
            ${action('이 문항 다시 풀기', 'retry-questions', 'secondary', '', question.id)}
          </div>
        </div></details>`;
    }).join('')}</div>`;
}

function review() {
  const heading = intro('오답 노트', '틀린 문제와 미응답 모의고사 문항을 다시 풀고, 맞히면 목록에서 정리할 수 있어요.');
  if (!progress.wrong.some(id => questionById.has(id))) {
    return heading + emptyState('아직 저장된 오답이 없어요', '문제를 풀면 복습할 문항이 여기에 표시돼요.', 'bookmark', link('문제 풀기', 'quiz', 'secondary'));
  }
  const matches = reviewCandidates();
  const showUnknown = reviewType === 'unknown' || progress.wrong.some(id => questionById.has(id) && reviewAnswerType(id) === 'unknown');
  return `${heading}
    <div class="toolbar">
      <label class="search">${icon('search')}<input type="search" id="review-search" placeholder="문제나 해설 검색" aria-label="오답 검색"></label>
      ${chapterSelect(reviewFilter, 'review-filter')}
      <label class="select-label">응답 구분<select id="review-type">
        <option value="all">전체</option>
        <option value="incorrect" ${reviewType === 'incorrect' ? 'selected' : ''}>틀린 문항</option>
        <option value="unanswered" ${reviewType === 'unanswered' ? 'selected' : ''}>미응답 문항</option>
        ${showUnknown ? `<option value="unknown" ${reviewType === 'unknown' ? 'selected' : ''}>선택 기록 없음</option>` : ''}
      </select></label>
      <label class="select-label"><span id="review-order-label">정렬</span><select id="review-order" aria-labelledby="review-order-label" aria-describedby="review-order-note">
        <option value="default">기본 순서</option>
        <option value="frequent" ${reviewOrder === 'frequent' ? 'selected' : ''}>틀린 횟수 많은 순</option>
      </select></label>
    </div>
    <p class="toolbar-note" id="review-order-note">오답 횟수는 기록 기능이 추가된 뒤의 풀이부터 누적돼요.</p>
    <p class="toolbar-note filter-count" id="review-count" role="status">복습할 문제 ${matches.length}문항</p>
    <div id="review-results">${reviewResults(matches)}</div>`;
}

function updateReviewSearch(value) {
  if (value === reviewSearch) return;
  reviewSearch = value;
  const matches = reviewCandidates();
  const count = document.querySelector('#review-count');
  const label = `복습할 문제 ${matches.length}문항`;
  if (count.textContent !== label) count.textContent = label;
  document.querySelector('#review-results').innerHTML = reviewResults(matches);
}

function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function start(kind, pool, size = pool.length) {
  const session = progress.session;
  if (session && !session.finished) {
    const proceed = window.confirm('진행 중인 풀이가 있어요. 새 풀이로 바꿀까요?');
    if (!proceed) return;
  }
  const selected = shuffle(pool).slice(0, size);
  if (!selected.length) return;
  resultFilter = null;
  examClockStatus.textContent = '';
  progress.session = {
    kind, ids: selected.map(question => question.id),
    orders: Object.fromEntries(selected.map(question => [question.id, shuffle([0, 1, 2, 3])])),
    answers: {}, checked: {}, index: 0, finished: false,
    endsAt: kind === 'exam' ? Date.now() + mockDuration : null,
  };
  save();
  go('session');
}

function mockPool() {
  const pools = shuffle(chapters).map(chapter => shuffle(questions.filter(question => question.chapter === chapter.id)));
  const selected = [];
  for (let index = 0; selected.length < mockSize; index += 1) {
    for (const pool of pools) {
      if (pool[index]) selected.push(pool[index]);
      if (selected.length === mockSize) break;
    }
  }
  return selected;
}

function record(id, answer) {
  if (answer === undefined) {
    if (!progress.wrong.includes(id)) progress.wrong.unshift(id);
    progress.wrongAnswers[id] = null;
    return;
  }
  const correct = answer === 0;
  progress.answered[id] = correct;
  progress.wrong = progress.wrong.filter(item => item !== id);
  if (correct) {
    delete progress.wrongAnswers[id];
  } else {
    progress.wrong.unshift(id);
    progress.wrongAnswers[id] = answer;
    progress.incorrectCounts[id] = (progress.incorrectCounts[id] ?? 0) + 1;
  }
}

function finish(timedOut = false) {
  const session = progress.session;
  if (!session || session.finished) return;
  if (session.kind === 'exam') {
    for (const id of session.ids) record(id, session.answers[id]);
    const submittedAt = Math.min(Date.now(), session.endsAt ?? Infinity);
    progress.examHistory.unshift(examRecord(session, submittedAt, progress.examHistory.length + 1));
    examClockStatus.textContent = timedOut ? '제한 시간이 끝나 답안이 자동으로 제출됐어요.' : '';
  }
  session.finished = true;
  save();
  const preview = document.querySelector('#concept-preview');
  if (preview?.open) preview.addEventListener('close', () => render(true), { once: true });
  else render(true);
}

function showExamSubmission(trigger, session) {
  const unanswered = session.ids.reduce((indices, id, index) => {
    if (session.answers[id] === undefined) indices.push(index);
    return indices;
  }, []);
  const description = unanswered.length
    ? `아직 답하지 않은 문항이 ${unanswered.length}개 있어요. 제출하면 채점이 시작됩니다.`
    : '모든 문항에 답했어요. 제출하면 채점이 시작됩니다.';
  const dialog = document.querySelector('#exam-submit');
  if (typeof dialog.showModal !== 'function') {
    if (window.confirm(description + ' 시험을 제출할까요?')) finish();
    return;
  }
  const time = document.querySelector('#countdown')?.textContent;
  dialog.innerHTML = `
    <h2 id="exam-submit-title">시험을 제출할까요?</h2>
    <p id="exam-submit-description">${description}</p>
    ${time ? `<p class="exam-submit-time" role="timer" aria-label="남은 시간">남은 시간 <strong id="exam-submit-countdown">${time}</strong></p>` : ''}
    <div class="button-row">
      <form method="dialog"><button class="btn secondary" autofocus>계속 풀기</button></form>
      ${unanswered.length ? action(`첫 미응답 ${unanswered[0] + 1}번으로 이동`, 'jump-question', 'secondary', '', unanswered[0]) : ''}
      ${action('최종 제출', 'confirm-exam-submit', 'primary', '')}
    </div>`;
  trigger.focus({ preventScroll: true });
  dialog.showModal();
}

function chapterResults(results) {
  const ordered = [...results.entries()].sort(([, first], [, second]) =>
    first.correct * second.total - second.correct * first.total);
  return `<section class="result-topics" aria-labelledby="result-topics-title">
    <div class="section-head"><div><h2 id="result-topics-title">단원별 결과</h2><p>정답률이 낮은 단원부터 확인할 수 있어요.</p></div></div>
    <div class="result-topic-grid">${ordered.map(([chapterId, { total, correct, unanswered }]) => {
      const chapter = chapterById.get(chapterId);
      const wrong = total - correct - unanswered;
      const needsReview = wrong + unanswered;
      return `<article class="panel result-topic">
        <div class="result-topic-head"><h3>${chapter.title}</h3><strong>${correct} / ${total} 정답</strong></div>
        <meter min="0" max="${total}" value="${correct}" aria-label="${chapter.title} 정답 수"></meter>
        <p>오답 ${wrong}문항 · 미응답 ${unanswered}문항</p>
        <div class="button-row">
          ${needsReview ? `<button class="btn secondary" data-action="filter-result" data-value="${chapterId}" aria-label="${chapter.title} 복습할 ${needsReview}문항 보기">복습할 ${needsReview}문항</button>` : ''}
          ${conceptLink(chapterId, '개념 보기')}
        </div>
      </article>`;
    }).join('')}</div>
  </section>`;
}

function result(session, subtitle = sessionTitles[session.kind]) {
  const examResult = session.kind === 'exam';
  const markedIds = new Set(examResult ? session.marked : []);
  const rows = session.ids.map((id, index) => ({ question: questionById.get(id), answer: session.answers[id], index, marked: markedIds.has(id) }));
  const chapterTotals = new Map();
  let good = 0;
  let unanswered = 0;
  for (const { question, answer } of rows) {
    if (answer === 0) good += 1;
    else if (answer === undefined) unanswered += 1;
    if (!question) continue;
    if (!chapterTotals.has(question.chapter)) chapterTotals.set(question.chapter, { total: 0, correct: 0, unanswered: 0 });
    const totals = chapterTotals.get(question.chapter);
    totals.total += 1;
    if (answer === 0) totals.correct += 1;
    else if (answer === undefined) totals.unanswered += 1;
  }
  const wrong = rows.length - good - unanswered;
  const score = scorePercent(good, rows.length);
  const chapter = examResult ? chapterById.get(resultFilter) : undefined;
  const availableRows = rows.filter(row => row.question);
  const markedRows = availableRows.filter(row => row.marked);
  const markedOnly = resultFilter === 'marked' && markedRows.length > 0;
  const responseFilters = examResult ? [
    { id: 'incorrect', label: '오답', rows: availableRows.filter(({ answer }) => answer !== 0 && answer !== undefined) },
    { id: 'unanswered', label: '미응답', rows: availableRows.filter(({ answer }) => answer === undefined) },
  ].filter(filter => filter.rows.length) : [];
  const responseFilter = responseFilters.find(filter => filter.id === resultFilter);
  let explanations = availableRows;
  let explanationTitle = '정답 및 해설';
  let explanationNote = '문항을 펼치면 선택한 답과 해설을 볼 수 있어요.';
  if (chapter) {
    explanations = availableRows.filter(({ question, answer }) => question.chapter === chapter.id && answer !== 0);
    explanationTitle = `${chapter.title} 해설`;
    explanationNote = `오답과 미응답 ${explanations.length}문항`;
  } else if (markedOnly) {
    explanations = markedRows;
    explanationTitle = '표시한 문항 해설';
    explanationNote = `시험 중 나중에 보기로 표시한 ${markedRows.length}문항`;
  } else if (responseFilter) {
    explanations = responseFilter.rows;
    explanationTitle = `${responseFilter.label} 문항 해설`;
    explanationNote = `${responseFilter.label} ${explanations.length}문항`;
  }
  const filtered = Boolean(chapter || markedOnly || responseFilter);
  const retryRows = markedOnly ? explanations : explanations.filter(row => row.answer !== 0);
  const retryLabel = responseFilter?.label ?? (markedOnly ? '표시한' : examResult || unanswered ? '오답·미응답' : '오답');
  const retry = retryRows.length
    ? action(`${retryLabel} ${retryRows.length}문항 다시 풀기`, 'retry-questions', 'secondary', '', retryRows.map(row => row.question.id).join(','))
    : '';
  return `${intro('풀이 결과', subtitle)}
    <section class="panel result">
      ${iconTile('trophy', passed(good, rows.length) ? 'sage' : 'gold')}
      <h2>${examResult ? (passed(good, rows.length) ? '합격 기준 달성' : '합격 기준까지 조금 더 연습해요') : '풀이를 마쳤어요'}</h2>
      <div class="score">${score}<small>점</small></div>
      <p>정답 ${good}개 · 오답 ${wrong}개${unanswered ? ` · 미응답 ${unanswered}개` : ''}</p>
      <div class="button-row">${link('오답 노트', 'review', 'primary')}
        ${filtered ? '' : retry}
        ${markedRows.length ? action(`표시한 ${markedRows.length}문항 보기`, 'filter-result', 'secondary', 'bookmark', 'marked') : ''}
        ${link('학습 홈', 'home', 'secondary', '')}</div>
      ${responseFilters.length ? `<div class="button-row result-filter-actions" role="group" aria-label="응답 유형별 해설">
        ${responseFilters.map(({ id, label, rows }) => {
          const active = responseFilter?.id === id;
          return `<button class="btn ${active ? 'secondary' : 'ghost'}" data-action="filter-result" data-value="${active ? '' : id}" aria-pressed="${active}">${label} ${rows.length}문항 보기</button>`;
        }).join('')}
      </div>` : ''}
    </section>
    ${examResult && chapterTotals.size ? chapterResults(chapterTotals) : ''}
    <div class="section-head session-review"><div><h2 id="result-explanations" tabindex="-1">${explanationTitle}</h2><p>${explanationNote}</p></div>
      ${filtered ? action('전체 해설 보기', 'filter-result', 'secondary', '') : ''}
    </div>
    ${filtered && retry ? `<div class="button-row review-actions">${retry}</div>` : ''}
    <div class="lesson-stack result-explanations">${!explanations.length ? '<p>저장된 문항의 해설을 찾을 수 없어요.</p>' : ''}${explanations.map(({ question, answer, index, marked }) => {
      const status = answer === 0 ? '정답' : answer === undefined ? '미응답' : '오답';
      return `<details class="panel wrong"><summary><span><span class="chip ${answer === 0 ? 'positive' : ''}">${status}</span>${marked ? '<span class="chip result-bookmark">나중에 보기</span>' : ''} <strong>${index + 1}. ${question.prompt}</strong></span>${icon('chevron_right')}</summary>
        <div>${answerComparison(question, answer ?? null)}<p>${question.explanation}</p>${conceptLink(question.chapter, '관련 개념', question.topic)}</div></details>`;
    }).join('')}</div>`;
}

function answerMap(session, done) {
  const { ids, answers, index: current } = session;
  const marked = session.marked ?? [];
  const filters = [
    ['all', `전체 (${ids.length})`],
    ['unanswered', `미응답 (${ids.length - done})`],
    ['marked', `표시한 문항 (${marked.length})`],
  ];
  const filter = filters.find(([id]) => id === session.answerMapFilter)?.[0] ?? 'all';
  const entries = ids.map((id, index) => ({ index, answered: answers[id] !== undefined, flagged: marked.includes(id) }));
  const visible = entries.filter(({ answered, flagged }) => filter === 'all' || (filter === 'unanswered' ? !answered : flagged));
  const tabStop = visible.find(({ index }) => index === current)?.index ?? visible[0]?.index;
  return `<aside class="panel answer-map" aria-labelledby="answer-map-title">
    <div><h2 id="answer-map-title" tabindex="-1">답안 목록</h2><p>${done} / ${ids.length}문항 응답${marked.length ? ` · 나중에 보기 ${marked.length}개` : ''}</p></div>
    <label class="select-label map-filter">문항 보기<select id="answer-map-filter" aria-controls="answer-map-questions">
      ${filters.map(([id, label]) => `<option value="${id}"${filter === id ? ' selected' : ''}>${label}</option>`).join('')}
    </select></label>
    <div id="answer-map-questions">
      ${visible.length ? `<p id="answer-map-keyboard">방향키로 번호를 탐색하고 Enter로 문항을 열 수 있어요.</p>
      <div class="map-grid" role="group" aria-label="문항 번호" aria-describedby="answer-map-keyboard">${visible.map(({ index, answered, flagged }) =>
        `<button class="${current === index ? 'current' : ''} ${answered ? 'filled' : ''} ${flagged ? 'marked' : ''}" tabindex="${tabStop === index ? 0 : -1}" data-action="jump-question" data-value="${index}" aria-label="${index + 1}번 ${answered ? '응답' : '미응답'}${flagged ? ', 나중에 보기' : ''}" ${current === index ? 'aria-current="true"' : ''}>${index + 1}</button>`
      ).join('')}</div>` : `<p class="map-empty">${filter === 'marked' ? '표시한 문항이 없어요.' : '미응답 문항이 없어요.'}</p>`}
    </div>
    <div class="map-actions">
      <button class="btn secondary" data-action="next-unanswered" ${done === ids.length ? 'disabled' : ''}>미응답 문항 찾기</button>
      <button class="btn secondary" data-action="next-marked" ${marked.length ? '' : 'disabled'}>표시한 문항 찾기</button>
      ${action('시험 제출', 'submit-exam', 'secondary', 'check')}
    </div></aside>`;
}

function moveAnswerMapFocus(event) {
  const button = event.target.closest?.('.map-grid button');
  if (!button || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
  const grid = button.parentElement;
  const buttons = [...grid.querySelectorAll('button')];
  const index = buttons.indexOf(button);
  let next;
  switch (event.key) {
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    case 'ArrowLeft': next = index - 1; break;
    case 'ArrowRight': next = index + 1; break;
    case 'ArrowUp':
    case 'ArrowDown': {
      const columns = getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
      next = index + (event.key === 'ArrowUp' ? -columns : columns);
      break;
    }
    default: return;
  }
  event.preventDefault();
  const target = buttons[next];
  if (!target || target === button) return;
  grid.querySelector('[tabindex="0"]').tabIndex = -1;
  target.tabIndex = 0;
  target.focus();
}

function activeSession(session) {
  if (!session) return emptyState('새 문제풀이를 시작해 보세요', '연습문제 또는 CBT 모의고사를 선택할 수 있어요.', 'quiz', link('문제 풀기', 'quiz', 'primary'));
  if (session.finished) return result(session);
  const isExam = session.kind === 'exam';
  const id = session.ids[session.index];
  const question = questionById.get(id);
  const picked = session.answers[id];
  const checked = Boolean(session.checked[id]);
  const total = session.ids.length;
  const done = Object.keys(isExam ? session.answers : session.checked).length;
  const atEnd = session.index === total - 1;
  const marked = session.marked ?? [];
  return `
    ${intro(sessionTitles[session.kind], isExam ? '제출 전까지 답을 자유롭게 바꿀 수 있어요.' : '답을 선택한 뒤 정답과 해설을 확인하세요.')}
    <div class="session-grid ${isExam ? 'exam-session' : ''}">
      <div>
        <div class="session-status"><strong>문항 ${session.index + 1} / ${total}</strong>${isExam ? `<span class="clock" role="timer" aria-label="남은 시간">
          ${icon('schedule')}<span id="countdown"></span><span id="clock-warning" aria-hidden="true" hidden></span>
        </span>` : `<span>${done}문항 완료</span>`}</div>
        <progress value="${done}" max="${total}" aria-label="풀이 진행률"></progress>
        ${isExam ? `<div class="exam-tools">
          <button class="btn secondary exam-mark" data-action="mark-question" aria-pressed="${marked.includes(id)}">${icon('bookmark')} 나중에 보기</button>
          ${action('답안 목록 보기', 'open-answer-map', 'secondary', '')}
        </div>` : ''}
        <section class="panel question">
          ${chip(chapterById.get(question.chapter).title)}<h2 tabindex="-1" id="question-title">${question.prompt}</h2>
          <div class="options">${session.orders[id].map((choice, index) => {
            const style = checked ? (choice === 0 ? 'correct' : picked === choice ? 'incorrect' : '') : '';
            return `<button class="option ${style}" data-action="option" data-value="${choice}" aria-pressed="${picked === choice}" ${checked ? 'disabled' : ''}>
              <span class="letter">${letters[index]}</span><span${style === 'correct' ? ' id="correct-choice"' : ''}>${question.choices[choice]}</span>${style ? `<span class="option-status">${choice === 0 ? '정답' : '선택한 답'}</span>` : ''}</button>`;
          }).join('')}</div>
          ${isExam && picked !== undefined ? `<div class="question-clear">${action('선택한 답 지우기', 'clear-exam-answer', 'ghost', '')}</div>` : ''}
          ${checked ? `<div id="answer-feedback" class="explanation ${picked === 0 ? 'correct-explanation' : ''}" role="group" tabindex="-1" aria-labelledby="answer-feedback-title" aria-describedby="correct-choice answer-feedback-description">
            <strong id="answer-feedback-title">${picked === 0 ? '정답이에요' : '정답을 확인해 보세요'}</strong>
            <p id="answer-feedback-description">${question.explanation}</p>${conceptLink(question.chapter, '관련 개념', question.topic)}
          </div>` : ''}
          <div class="question-actions">
            ${session.index > 0 ? action('이전 문항', 'previous-question', 'secondary', 'chevron_left') : '<span></span>'}
            ${isExam ? (atEnd ? action('제출하기', 'submit-exam') : action('다음 문항', 'next-question')) :
              checked ? action(atEnd ? '결과 보기' : '다음 문항', atEnd ? 'finish' : 'next-question') :
              `<button class="btn primary" data-action="check-answer" ${picked === undefined ? 'disabled' : ''}>정답 확인 ${icon('check')}</button>`}
          </div>
        </section>
      </div>
      ${isExam ? answerMap(session, done) : ''}
    </div>`;
}

function view(page, id, topic) {
  switch (page) {
    case 'concepts':
      if (id === 'library') return conceptLibrary();
      if (id === 'saved') return savedConcepts();
      if (id === 'formulas') return formulaGuide();
      return concepts(chapterById.get(id), topic);
    case 'quiz': return quiz();
    case 'exam': return id ? archivedExamResult(id) : exam();
    case 'practical': return practicalPage();
    case 'review': return review();
    case 'session': return activeSession(progress.session);
    default: return home();
  }
}

function sessionSection() {
  return { practice: 'quiz', exam: 'exam', review: 'review' }[progress.session?.kind] ?? 'quiz';
}

function updateClock() {
  const session = progress.session;
  if (!session || session.finished || !session.endsAt) return;
  const seconds = Math.max(0, Math.ceil((session.endsAt - Date.now()) / 1000));
  if (!seconds) {
    finish(true);
    return;
  }
  const timer = document.querySelector('#countdown');
  if (!timer) return;
  const time = [Math.floor(seconds / 60), seconds % 60].map(number => String(number).padStart(2, '0')).join(':');
  timer.textContent = time;
  const confirmationTimer = document.querySelector('#exam-submit-countdown');
  if (confirmationTimer) confirmationTimer.textContent = time;
  const limit = seconds <= 60 ? 1 : seconds <= 300 ? 5 : 0;
  const warning = document.querySelector('#clock-warning');
  const message = limit ? `${limit}분 이하` : '';
  if (warning.textContent !== message) warning.textContent = message;
  warning.hidden = !limit;
  const announcement = limit ? `모의고사 남은 시간이 ${limit}분 이하예요.` : '';
  if (examClockStatus.textContent !== announcement) examClockStatus.textContent = announcement;
}

function render(moveFocus = false) {
  clearInterval(clockId);
  const [page = 'home', id, topic] = currentRoute.split('/');
  const section = page === 'session' ? sessionSection() : page;
  const chapter = page === 'concepts' ? chapterById.get(id) : undefined;
  const session = progress.session;
  const progressPercent = Math.round(progress.completed.length / chapters.length * 100);
  app.innerHTML = `
    <div class="mobile-header"><a href="#home" class="mobile-brand">${iconTile('bakery_dining', 'brand-tile')}빵굽는 노트</a>
      <button class="menu-toggle" data-action="menu" aria-controls="sidebar"></button></div>
    <div class="menu-shade" aria-hidden="true" hidden></div>
    <aside id="sidebar" class="sidebar">
      <a class="brand" href="#home">${iconTile('bakery_dining', 'brand-tile')}<span><strong>빵굽는 노트</strong><small>제빵기능사 공부 기록</small></span></a>
      <nav class="navigation" aria-label="학습 메뉴">
        ${nav.map(([route, symbol, label]) => `<a href="#${route}" class="${section === route ? 'active' : ''}" ${section === route ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span>${section === route ? '<i></i>' : ''}</a>`).join('')}
      </nav>
      ${session && !session.finished ? link('진행 중인 풀이', 'session', 'secondary', 'history') : ''}
      <div class="sidebar-progress"><strong>개념 학습률</strong><span>${progressPercent}%</span><progress max="${chapters.length}" value="${progress.completed.length}" aria-label="개념 학습률"></progress></div>
    </aside>
    <main id="main" class="content${chapter ? ' printable-chapter' : ''}" tabindex="-1">
      ${view(page, id, topic)}
      ${!storageAvailable ? '<p class="fine-print" role="status">이 브라우저에서는 학습 기록을 저장할 수 없어 페이지를 닫으면 기록이 사라질 수 있어요.</p>' : ''}
    </main>
    <dialog id="concept-preview" aria-labelledby="concept-preview-title"></dialog>
    <dialog id="exam-submit" aria-labelledby="exam-submit-title" aria-describedby="exam-submit-description"></dialog>`;
  syncMobileMenu();
  document.title = `${chapter?.title ?? nav.find(([route]) => route === section)?.[2] ?? '학습 홈'} · 빵굽는 노트`;
  const search = document.querySelector('#concept-search');
  if (search) search.value = conceptSearch;
  const wrongSearch = document.querySelector('#review-search');
  if (wrongSearch) wrongSearch.value = reviewSearch;
  const taskSearch = document.querySelector('#practical-search');
  if (taskSearch) taskSearch.value = practicalSearch;
  if (session && !session.finished && session.endsAt) {
    clockId = setInterval(updateClock, 1000);
    updateClock();
  }
  if (moveFocus && menuOpen) {
    focusMenuLink();
  } else if (moveFocus) {
    const heading = page === 'concepts' && topic ? document.getElementById(`textbook-${topic}`) : null;
    if (heading) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
      (document.querySelector('#question-title') ?? document.querySelector('#main')).focus({ preventScroll: true });
    }
  }
}

function go(route) {
  if (location.hash === `#${route}`) render(true);
  else location.hash = route;
}

function onRoute() {
  const route = location.hash.slice(1) || 'home';
  const [page, chapterId, topic] = route.split('/');
  if (route !== currentRoute && (page === 'exam' || page === 'session')) resultFilter = null;
  currentRoute = nav.some(([key]) => key === page) || page === 'session' ? route : 'home';
  if (page === 'concepts' && lessonsByChapter.get(chapterId)?.some(([id]) => id === topic)) {
    const position = `${chapterId}/${topic}`;
    if (position !== lastSection) {
      lastSection = position;
      try {
        localStorage.setItem(lastSectionKey, lastSection);
      } catch {
        storageAvailable = false;
      }
    }
  }
  menuOpen = false;
  render(true);
}

function syncMobileMenu() {
  const toggle = document.querySelector('.menu-toggle');
  toggle.setAttribute('aria-expanded', String(menuOpen));
  toggle.setAttribute('aria-label', menuOpen ? '메뉴 닫기' : '메뉴 열기');
  toggle.innerHTML = icon(menuOpen ? 'close' : 'menu');
  document.querySelector('#sidebar').classList.toggle('open', menuOpen);
  document.querySelector('.menu-shade').hidden = !menuOpen;
  for (const element of document.querySelectorAll('#main, .mobile-brand, .skip')) {
    element.inert = menuOpen;
    if (menuOpen) element.setAttribute('aria-hidden', 'true');
    else element.removeAttribute('aria-hidden');
  }
  document.body.classList.toggle('mobile-menu-open', menuOpen);
}

function focusMenuLink() {
  (document.querySelector('#sidebar .navigation [aria-current="page"]')
    ?? document.querySelector('#sidebar .navigation a'))?.focus();
}

function toggleMenu() {
  if (!mobileMenuLayout.matches) return;
  menuOpen = !menuOpen;
  syncMobileMenu();
  if (menuOpen) focusMenuLink();
  else restoreControl('.menu-toggle');
}

function restoreControl(selector) {
  document.querySelector(selector)?.focus({ preventScroll: true });
}

async function printChapter() {
  const chapter = document.querySelector('.printable-chapter');
  if (!chapter) return;
  const images = [...chapter.querySelectorAll('img')];
  await Promise.allSettled(images.map(image => {
    image.loading = 'eager';
    return image.decode();
  }));
  if (chapter.isConnected) window.print();
}

document.addEventListener('click', event => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    document.querySelector('#main').focus();
    return;
  }
  const menuLink = event.target.closest('.sidebar a, .mobile-brand');
  if (menuOpen && (event.target.closest('.menu-shade') || menuLink?.hash === location.hash)) {
    toggleMenu();
    return;
  }
  const related = event.target.closest('a[data-concept]');
  if (related && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    const chapter = chapterById.get(related.dataset.concept);
    if (chapter && typeof document.querySelector('#concept-preview').showModal === 'function') {
      event.preventDefault();
      showConcept(related, chapter, related.dataset.conceptTopic);
      return;
    }
  }
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action: type, value } = button.dataset;
  const session = progress.session;
  const id = session?.ids[session.index];
  if (currentRoute === 'session' && session?.endsAt && !session.finished && Date.now() >= session.endsAt) {
    finish(true);
    return;
  }
  switch (type) {
    case 'menu': toggleMenu(); break;
    case 'print-chapter': void printChapter(); break;
    case 'toggle-saved-section': {
      if (!textbookPosition(value)) break;
      const saved = !savedSections.delete(value);
      if (saved) savedSections.add(value);
      try {
        localStorage.setItem(savedSectionsKey, JSON.stringify([...savedSections]));
      } catch {
        storageAvailable = false;
      }
      if (currentRoute === 'concepts/saved') {
        const index = [...document.querySelectorAll('.saved-concept button')].indexOf(button);
        render();
        const remaining = document.querySelectorAll('.saved-concept button');
        (remaining[Math.min(index, remaining.length - 1)] ?? document.querySelector('#main')).focus();
      } else {
        button.setAttribute('aria-pressed', String(saved));
        button.innerHTML = `절 저장${icon(saved ? 'check' : 'bookmark')}`;
      }
      break;
    }
    case 'complete':
      progress.completed = progress.completed.includes(value)
        ? progress.completed.filter(chapterId => chapterId !== value)
        : [...progress.completed, value];
      save();
      render();
      restoreControl('[data-action="complete"]');
      break;
    case 'start-chapter':
    case 'start-applied-chapter':
      start('practice', questions.filter(question => question.chapter === value && (type === 'start-chapter' || question.applied)));
      break;
    case 'start-topic-practice': {
      const related = questionsByTopic.get(value);
      if (related?.length) start('practice', related);
      break;
    }
    case 'start-quick':
    case 'start-all':
    case 'start-applied': {
      const available = quizCandidates();
      const pool = type === 'start-applied' ? available.filter(question => question.applied) : available;
      start('practice', pool, type === 'start-quick' ? practiceSize : undefined);
      break;
    }
    case 'unanswered-chapter':
      quizFilter = value;
      quizUnansweredOnly = true;
      go('quiz');
      break;
    case 'show-all-quiz':
      quizUnansweredOnly = false;
      render();
      restoreControl('#quiz-status');
      break;
    case 'start-exam': start('exam', mockPool()); break;
    case 'review-chapter':
      reviewFilter = value;
      reviewType = 'all';
      reviewSearch = '';
      go('review');
      break;
    case 'reset-review-filters':
      reviewFilter = 'all';
      reviewType = 'all';
      reviewSearch = '';
      render();
      restoreControl('#review-search');
      break;
    case 'start-review':
      start('review', reviewCandidates());
      break;
    case 'start-review-quick': {
      const matches = reviewCandidates();
      start('review', reviewOrder === 'frequent' ? matches.slice(0, practiceSize) : matches, practiceSize);
      break;
    }
    case 'retry-questions':
      start('review', value.split(',').map(questionId => questionById.get(questionId)).filter(Boolean));
      break;
    case 'option':
      if (session.checked[id]) break;
      session.answers[id] = Number(value);
      save();
      render();
      restoreControl(`[data-action="option"][data-value="${value}"]`);
      break;
    case 'clear-exam-answer':
      if (session.kind !== 'exam' || session.finished) break;
      delete session.answers[id];
      save();
      render();
      document.querySelector('.options .option')?.focus();
      break;
    case 'check-answer':
      if (session.answers[id] === undefined || session.checked[id]) break;
      session.checked[id] = true;
      record(id, session.answers[id]);
      save();
      render();
      document.querySelector('#answer-feedback')?.scrollIntoView({ block: 'nearest' });
      restoreControl('#answer-feedback');
      break;
    case 'mark-question': {
      const marked = session.marked ?? [];
      session.marked = marked.includes(id) ? marked.filter(item => item !== id) : [...marked, id];
      save();
      render();
      restoreControl('[data-action="mark-question"]');
      break;
    }
    case 'open-answer-map': document.querySelector('#answer-map-title')?.focus(); break;
    case 'next-unanswered':
    case 'next-marked': {
      const matches = type === 'next-marked'
        ? questionId => session.marked?.includes(questionId)
        : questionId => session.answers[questionId] === undefined;
      const next = session.ids.findIndex((item, index) => index > session.index && matches(item));
      const first = next < 0 ? session.ids.findIndex(matches) : next;
      if (first < 0) break;
      session.index = first;
      save();
      render(true);
      break;
    }
    case 'previous-question':
    case 'next-question':
    case 'jump-question':
      session.index = type === 'jump-question' ? Number(value) : session.index + (type === 'next-question' ? 1 : -1);
      save();
      render(true);
      break;
    case 'submit-exam':
      if (session.kind === 'exam' && !session.finished) showExamSubmission(button, session);
      break;
    case 'confirm-exam-submit':
      if (document.querySelector('#exam-submit').open) finish();
      break;
    case 'filter-result':
      resultFilter = value || null;
      render();
      document.querySelector('#result-explanations')?.focus();
      break;
    case 'finish': finish(); break;
  }
});

function updateConceptSearch(value) {
  if (value === conceptSearch) return;
  conceptSearch = value;
  const results = chapterGrid(value);
  document.querySelector('#concept-count').textContent = results.count;
  document.querySelector('#concept-results').innerHTML = results.html;
}

document.addEventListener('input', event => {
  const form = event.target.form;
  if (form?.id === 'batch-calculator') {
    form.elements.weight.setCustomValidity('');
    form.elements.ingredient.setCustomValidity('');
    form.querySelector('output').textContent = '';
  }
  if (event.target.id === 'concept-search' && !event.isComposing) updateConceptSearch(event.target.value);
  if (event.target.id === 'review-search' && !event.isComposing) updateReviewSearch(event.target.value);
  if (event.target.id === 'practical-search' && !event.isComposing) updatePracticalSearch(event.target.value);
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'batch-calculator') return;
  event.preventDefault();
  calculateBatch(event.target);
});

document.addEventListener('compositionend', event => {
  if (event.target.id === 'concept-search') updateConceptSearch(event.target.value);
  if (event.target.id === 'review-search') updateReviewSearch(event.target.value);
  if (event.target.id === 'practical-search') updatePracticalSearch(event.target.value);
});

document.addEventListener('change', event => {
  const control = event.target;
  const key = control.dataset.practical;
  if (key) {
    progress.practical = control.checked ? [...new Set([...progress.practical, key])] : progress.practical.filter(item => item !== key);
    save();
    if (practicalFilter === 'all') {
      refreshPracticalList(false);
      return;
    }
    const index = [...document.querySelectorAll('#practical-results [data-practical]')].indexOf(control);
    refreshPracticalList();
    const visible = document.querySelectorAll('#practical-results [data-practical]');
    const target = visible[Math.min(index, visible.length - 1)] ?? document.querySelector('#practical-filter');
    target.focus();
    return;
  }
  if (control.id === 'practical-filter') {
    practicalFilter = control.value;
    refreshPracticalList();
    return;
  }
  if (control.id === 'practical-document') {
    void connectPracticalDocument(control);
    return;
  }
  if (control.id === 'answer-map-filter') {
    const session = progress.session;
    if (session?.kind !== 'exam' || session.finished) return;
    session.answerMapFilter = control.value;
    save();
    render();
    restoreControl('#answer-map-filter');
    return;
  }
  if (control.id === 'quiz-filter') quizFilter = control.value;
  else if (control.id === 'quiz-status') quizUnansweredOnly = control.value === 'unanswered';
  else if (control.id === 'review-filter') reviewFilter = control.value;
  else if (control.id === 'review-type') reviewType = control.value;
  else if (control.id === 'review-order') reviewOrder = control.value;
  else return;
  render();
  document.getElementById(control.id)?.focus();
});

document.addEventListener('keydown', event => {
  moveAnswerMapFocus(event);
  if (!menuOpen || document.querySelector('#concept-preview').open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    toggleMenu();
  }
  if (event.key === 'Tab') {
    const toggle = document.querySelector('.menu-toggle');
    const links = document.querySelectorAll('#sidebar .navigation a, #sidebar > a.btn');
    const last = links[links.length - 1];
    const active = document.activeElement;
    if (event.shiftKey ? active === toggle : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : toggle)?.focus();
    }
  }
});
mobileMenuLayout.addEventListener('change', event => {
  if (event.matches || !menuOpen) return;
  menuOpen = false;
  syncMobileMenu();
  if (!document.querySelector('#sidebar').contains(document.activeElement)) focusMenuLink();
});
window.addEventListener('hashchange', onRoute);
window.addEventListener('beforeprint', () => {
  for (const detail of document.querySelectorAll('.printable-chapter details:not([open])')) {
    printDetails.push(detail);
    detail.open = true;
  }
});
window.addEventListener('afterprint', () => {
  for (const detail of printDetails) detail.open = false;
  printDetails.length = 0;
});
onRoute();
