// ── Cricket Scoreboard (Firebase Edition) ────────────────────────────
// Must match the same values set in admin.js
const FIREBASE_URL = 'https://cricket-scoreboard-360a4-default-rtdb.asia-southeast1.firebasedatabase.app/';
const DB_PATH      = '/cricket_state';

// ─────────────────────────────────────────────────────────────────────

function overs(balls) {
  return Math.floor(balls / 6) + '.' + (balls % 6);
}
function runRate(score, balls) {
  if (!balls) return '0.00';
  return ((score / balls) * 6).toFixed(2);
}

let lastScore = null;

function render(s) {
  if (!s) return;

  document.getElementById('team1').textContent = s.team1;
  document.getElementById('team2').textContent = s.team2;

  // Team side panel names
  const sideA = document.getElementById('teamSideAName');
  const sideB = document.getElementById('teamSideBName');
  if (sideA) sideA.textContent = s.team1;
  if (sideB) sideB.textContent = s.team2;

  const scoreEl  = document.getElementById('totalScore');
  const newScore = `${s.score}-${s.wickets}`;
  if (newScore !== lastScore && lastScore !== null) {
    scoreEl.classList.remove('score-flash');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('score-flash');
  }
  lastScore = newScore;
  scoreEl.textContent = newScore;

  document.getElementById('oversDisplay').textContent = `${overs(s.balls)} OVERS`;
  document.getElementById('partnership').textContent  = `P${s.partnership}`;
  document.getElementById('runRate').textContent      = `RUN RATE ${runRate(s.score, s.balls)}`;

  // ── Target banner (2nd innings) ──────────────────────────────────
  const targetBanner = document.getElementById('targetBanner');
  const targetNum    = document.getElementById('targetNum');
  const targetNeed   = document.getElementById('targetNeed');
  if (targetBanner && s.target && s.target > 0 && s.inning === 2) {
    const need = s.target - s.score;
    targetNum.textContent  = s.target;
    targetNeed.textContent = need > 0 ? need : 'WON!';
    targetBanner.classList.add('visible');
  } else if (targetBanner) {
    targetBanner.classList.remove('visible');
  }

  const b1 = s.batsman1, b2 = s.batsman2;
  const active = s.activeBatsman;

  document.getElementById('bat1Name').textContent  = b1.name;
  document.getElementById('bat1Runs').textContent  = String(b1.runs).padStart(2, '0');
  document.getElementById('bat1Balls').textContent = b1.balls;
  document.getElementById('bat1Row').classList.toggle('on-strike', active === 1);

  document.getElementById('bat2Name').textContent  = b2.name;
  document.getElementById('bat2Runs').textContent  = String(b2.runs).padStart(2, '0');
  document.getElementById('bat2Balls').textContent = b2.balls;
  document.getElementById('bat2Row').classList.toggle('on-strike', active === 2);

  const bw = s.bowler;
  document.getElementById('bowlerName').textContent    = bw.name;
  document.getElementById('bowlerFigures').textContent =
    `${bw.wickets ?? 0}-${bw.runs} (${overs(bw.balls)})`;

  renderBallDots(s);
  showConnected();
}

// ── Ball dots ────────────────────────────────────────────────────────
function renderBallDots(s) {
  const container = document.getElementById('ballDots');
  if (!container) return;

  const ballLog            = s.ballLog || [];
  const legalInCurrentOver = s.balls % 6;
  const currentOverBalls   = [];

  if (legalInCurrentOver > 0) {
    let legalSeen = 0;
    for (let i = ballLog.length - 1; i >= 0; i--) {
      const entry   = ballLog[i];
      const isLegal = entry.type !== 'wide' && entry.type !== 'noball';
      if (isLegal) legalSeen++;
      currentOverBalls.unshift(entry);
      if (legalSeen >= legalInCurrentOver) break;
    }
  }

  const SLOTS = Math.max(6, currentOverBalls.length + 1);
  container.innerHTML = '';

  for (let i = 0; i < SLOTS; i++) {
    const span     = document.createElement('span');
    span.className = 'ball-dot';

    if (i < currentOverBalls.length) {
      const d         = currentOverBalls[i];
      span.textContent = d.label;
      if      (d.type === 'wicket')                           span.classList.add('ball-wicket');
      else if (d.label === '6')                               span.classList.add('ball-six');
      else if (d.label === '4')                               span.classList.add('ball-four');
      else if (d.type === 'wide' || d.type === 'noball')      span.classList.add('ball-extra');
      else if (d.type === 'extra')                            span.classList.add('ball-extra');
    } else {
      span.classList.add('ball-empty');
      span.textContent = '';
    }

    container.appendChild(span);
  }
}

// ── Connection status indicator ──────────────────────────────────────
function showConnected() {
  const el = document.getElementById('connectionDot');
  if (el) { el.style.background = '#22c55e'; el.title = 'Live'; }
}
function showDisconnected() {
  const el = document.getElementById('connectionDot');
  if (el) { el.style.background = '#ef4444'; el.title = 'Disconnected — reconnecting…'; }
}

// ── Firebase SSE real-time listener ──────────────────────────────────
function startListener() {
  const url = `${FIREBASE_URL}${DB_PATH}.json?stream=true`;

  function connect() {
    const evtSource = new EventSource(url);

    evtSource.addEventListener('put', (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg && msg.data) render(msg.data);
      } catch {}
    });

    evtSource.addEventListener('patch', (e) => {
      // partial update — do a full fetch to stay consistent
      fetchOnce();
    });

    evtSource.onerror = () => {
      showDisconnected();
      evtSource.close();
      setTimeout(connect, 3000);
    };
  }

  connect();
}

// ── One-shot fetch (initial load + patch fallback) ───────────────────
async function fetchOnce() {
  try {
    const res  = await fetch(`${FIREBASE_URL}${DB_PATH}.json`);
    const data = await res.json();
    if (data) render(data);
  } catch {}
}

// ── Boot ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await fetchOnce();
  startListener();
});
