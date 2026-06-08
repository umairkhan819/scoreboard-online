// ── Cricket Admin (Firebase Edition) ─────────────────────────────────
const FIREBASE_URL = 'https://cricket-scoreboard-360a4-default-rtdb.asia-southeast1.firebasedatabase.app/';
const DB_PATH      = '/cricket_state';

// ─── Default state ────────────────────────────────────────────────────
const DEFAULT_STATE = () => ({
  team1: 'SAN',
  team2: 'SAR',
  score: 0,
  wickets: 0,
  balls: 0,
  partnership: 0,
  inning: 1,
  totalOvers: 0,   // 0 = unlimited
  target: 0,
  batsman1: { name: 'SURESH S',   runs: 0, balls: 0 },
  batsman2: { name: 'KAMLESH S',  runs: 0, balls: 0 },
  activeBatsman: 1,
  bowler: { name: 'PRAVEEN', runs: 0, balls: 0, wickets: 0 },
  ballLog: [],
  // stats logs (not shown on scoreboard, only admin)
  dismissedBatsmen: [],    // {name, runs, balls, over}
  completedBowlers: [],    // {name, wickets, runs, balls (total)}
  bowlerRegistry: {},      // name → cumulative figures across overs
});

let state = DEFAULT_STATE();
let pendingExtra = null;  // { type, label }
let history = [];         // snapshots for undo

// ─── Helpers ──────────────────────────────────────────────────────────
function overs(balls) {
  return Math.floor(balls / 6) + '.' + (balls % 6);
}
function setStatus(msg, color = 'var(--accent)') {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.style.borderLeftColor = color;
  el.style.color = color;
}
function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
function saveSnapshot() { history.push(deepClone(state)); if (history.length > 50) history.shift(); }

// ─── Firebase push ────────────────────────────────────────────────────
async function pushState() {
  try {
    await fetch(`${FIREBASE_URL}${DB_PATH}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    });
  } catch (e) {
    setStatus('⚠ Firebase error — check connection', 'var(--red)');
  }
}

// ─── Render admin UI from state ───────────────────────────────────────
function syncUI() {
  // settings inputs
  document.querySelector('[data-field="team1"]').value    = state.team1;
  document.querySelector('[data-field="team2"]').value    = state.team2;
  document.querySelector('[data-field="batsman1"]').value = state.batsman1.name;
  document.querySelector('[data-field="batsman2"]').value = state.batsman2.name;
  document.querySelector('[data-field="bowler"]').value   = state.bowler.name;
  document.getElementById('setOversInput').value          = state.totalOvers || '';

  // innings badge
  const inningBadge = document.getElementById('inningBadge');
  if (inningBadge) {
    inningBadge.textContent = state.inning === 2 ? '2nd INNINGS' : '1st INNINGS';
    inningBadge.style.background = state.inning === 2 ? 'rgba(239,68,68,.2)' : 'rgba(34,197,94,.1)';
    inningBadge.style.borderColor = state.inning === 2 ? 'var(--red)' : 'var(--green)';
    inningBadge.style.color = state.inning === 2 ? 'var(--red)' : 'var(--green)';
  }

  // target display in admin
  const targetRow = document.getElementById('targetRow');
  if (targetRow) {
    if (state.inning === 2 && state.target > 0) {
      targetRow.style.display = 'flex';
      document.getElementById('targetDisplay').textContent =
        `Target: ${state.target}  |  Need: ${Math.max(0, state.target - state.score)}  |  Balls left: ${state.totalOvers ? (state.totalOvers * 6 - state.balls) : '—'}`;
    } else {
      targetRow.style.display = 'none';
    }
  }

  // on-strike toggle
  document.querySelectorAll('.bat-toggle').forEach(b => {
    b.classList.toggle('active-bat', +b.dataset.bat === state.activeBatsman);
  });

  // stats tables
  renderDismissedBatsmen();
  renderCompletedBowlers();
}

// ─── Stats rendering ──────────────────────────────────────────────────
function renderDismissedBatsmen() {
  const tbody = document.getElementById('dismissedBody');
  if (!tbody) return;
  const list = state.dismissedBatsmen || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="color:var(--muted);text-align:center;padding:8px;font-size:0.8rem;">No dismissals yet</td></tr>';
    return;
  }
  tbody.innerHTML = list.map(b => {
    const statusColor = b.status === 'Not Out' ? 'var(--green)' : 'var(--red)';
    const statusText  = b.status || 'Out';
    return `
    <tr>
      <td>${b.name}</td>
      <td style="color:var(--accent);font-family:'Barlow Condensed',sans-serif;font-size:1.1rem;">${b.runs}</td>
      <td style="color:var(--muted)">${b.balls}</td>
      <td style="color:var(--muted);font-size:0.8rem;">${b.over}</td>
      <td style="color:${statusColor};font-size:0.8rem;font-weight:700;">${statusText}</td>
    </tr>
  `;
  }).join('');
}

function renderCompletedBowlers() {
  const tbody = document.getElementById('bowlerBody');
  if (!tbody) return;
  const registry = state.bowlerRegistry || {};
  const names = Object.keys(registry);
  if (names.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="color:var(--muted);text-align:center;padding:8px;font-size:0.8rem;">No completed overs yet</td></tr>';
    return;
  }
  // Show all bowlers with at least 1 ball
  tbody.innerHTML = names.filter(n => registry[n].balls > 0).map(n => {
    const b = registry[n];
    const isActive = n === state.bowler.name;
    return `
      <tr style="${isActive ? 'background:rgba(245,197,24,.05);' : ''}">
        <td>${n}${isActive ? ' <span style="color:var(--green);font-size:0.7rem;">●</span>' : ''}</td>
        <td style="color:var(--red);font-family:'Barlow Condensed',sans-serif;font-size:1.1rem;">${b.wickets}-${b.runs}</td>
        <td style="color:var(--muted)">${overs(b.balls)}</td>
        <td style="color:var(--muted);font-size:0.8rem;">${b.economy}</td>
      </tr>
    `;
  }).join('');
}

// ─── Over completion logic ────────────────────────────────────────────
function checkOverComplete() {
  if (state.balls % 6 !== 0 || state.balls === 0) return;

  // Check if total overs reached (end of innings)
  if (state.totalOvers > 0 && state.balls >= state.totalOvers * 6) {
    handleInningsEnd();
    return;
  }

  showNewBowlerOverlay();
}

function handleInningsEnd() {
  // ── Record not-out batsmen before innings transitions ─────────────────
  function recordNotOutBatsmen() {
    const batters = [state.batsman1, state.batsman2];
    batters.forEach(b => {
      if (!b || !b.name) return;
      // Only record if batsman actually took strike (has balls faced, or has runs)
      const alreadyDismissed = (state.dismissedBatsmen || []).some(d => d.name === b.name);
      if (!alreadyDismissed) {
        state.dismissedBatsmen.push({
          name:   b.name,
          runs:   b.runs,
          balls:  b.balls,
          over:   overs(state.balls),
          status: 'Not Out',
        });
      }
    });
  }

  if (state.inning === 1) {
    // Save 1st innings score as target
    const firstInningsScore = state.score;
    recordNotOutBatsmen();
    setStatus(`1st Innings complete — ${firstInningsScore} all done. Starting 2nd innings…`, 'var(--orange)');
    setTimeout(() => {
      startSecondInnings(firstInningsScore + 1);
    }, 1200);
  } else {
    // 2nd innings over-limit reached
    recordNotOutBatsmen();
    const margin = state.target - state.score - 1;
    let result;
    if (state.score >= state.target) {
      result = `${state.team1} won!`;
    } else if (margin === 0) {
      result = 'Match drawn!';
    } else {
      result = `${state.team2} won by ${margin} run${margin !== 1 ? 's' : ''}!`;
    }
    setStatus(`Match over — ${result}`, 'var(--green)');
    pushState();
    syncUI();
  }
}

function showNewBowlerOverlay() {
  document.getElementById('mainButtons').classList.add('dimmed');
  document.getElementById('newBowlerOverlay').classList.remove('hidden');
  document.getElementById('newBowlerInput').focus();
}

function confirmNewBowler() {
  const input = document.getElementById('newBowlerInput');
  const name  = input.value.trim().toUpperCase();
  if (!name) { input.focus(); return; }

  // Archive current bowler figures in registry
  archiveBowler(state.bowler);

  // Rotate strike at end of over
  state.activeBatsman = state.activeBatsman === 1 ? 2 : 1;

  // Check registry for returning bowler
  const reg = state.bowlerRegistry[name];
  if (reg) {
    state.bowler = { name, runs: reg.runs, balls: reg.balls, wickets: reg.wickets };
  } else {
    state.bowler = { name, runs: 0, balls: 0, wickets: 0 };
  }

  input.value = '';
  document.getElementById('newBowlerOverlay').classList.add('hidden');
  document.getElementById('mainButtons').classList.remove('dimmed');

  setStatus(`New bowler: ${name}`, 'var(--green)');
  pushState();
  syncUI();
}

function archiveBowler(bw) {
  if (!bw || !bw.name) return;
  const reg = state.bowlerRegistry[bw.name] || { runs: 0, balls: 0, wickets: 0 };
  reg.runs    = bw.runs;
  reg.balls   = bw.balls;
  reg.wickets = bw.wickets;
  reg.economy = bw.balls > 0 ? ((bw.runs / bw.balls) * 6).toFixed(2) : '0.00';
  state.bowlerRegistry[bw.name] = reg;
}

// ─── 2nd Innings ──────────────────────────────────────────────────────
function startSecondInnings(target) {
  const def = DEFAULT_STATE();
  state.score       = 0;
  state.wickets     = 0;
  state.balls       = 0;
  state.partnership = 0;
  state.inning      = 2;
  state.target      = target;
  state.batsman1    = { name: 'BATSMAN 1', runs: 0, balls: 0 };
  state.batsman2    = { name: 'BATSMAN 2', runs: 0, balls: 0 };
  state.activeBatsman = 1;
  state.bowler      = { name: 'BOWLER', runs: 0, balls: 0, wickets: 0 };
  state.ballLog     = [];
  state.dismissedBatsmen  = [];
  state.completedBowlers  = [];
  state.bowlerRegistry    = {};

  // Update team names display order (batting team flips)
  const t = state.team1;
  state.team1 = state.team2;
  state.team2 = t;

  pushState();
  syncUI();
  showNewBowlerOverlay();
  document.getElementById('newBowlerOverlay').querySelector('div').textContent = '⚡ 2nd Innings — Enter Opening Bowler';
}

// ─── Wicket logic ─────────────────────────────────────────────────────
let pendingWicket = false;

function handleWicket() {
  saveSnapshot();

  // Log ball
  state.ballLog.push({ type: 'wicket', label: 'W' });

  // Dismiss the active batsman
  const slot = state.activeBatsman === 1 ? 'batsman1' : 'batsman2';
  const dismissed = state[slot];
  state.dismissedBatsmen.push({
    name:   dismissed.name,
    runs:   dismissed.runs,
    balls:  dismissed.balls,
    over:   overs(state.balls),
    status: 'Out',
  });

  state.score++;   // 1 run for wicket ball (dot is 0 by default — only add if needed)
  // Actually wickets don't add runs by themselves — remove:
  state.score--;   // correction

  state.wickets++;
  state.balls++;
  state.partnership = 0;
  state.bowler.balls++;
  state.bowler.wickets = (state.bowler.wickets || 0) + 1;

  // Update bowler registry
  archiveBowler(state.bowler);

  setStatus(`WICKET! ${dismissed.name} dismissed — enter new batsman`, 'var(--red)');
  pushState();

  // Check over complete
  const overDone = state.balls % 6 === 0;

  // Show new batsman overlay
  pendingWicket = true;
  document.getElementById('mainButtons').classList.add('dimmed');
  document.getElementById('newBatsmanOverlay').classList.remove('hidden');
  document.getElementById('newBatsmanInput').focus();
  document.getElementById('newBatsmanInput').dataset.overDone = overDone ? '1' : '0';

  syncUI();
}

document.getElementById('btn_confirm_batsman').addEventListener('click', () => {
  const input    = document.getElementById('newBatsmanInput');
  const name     = input.value.trim().toUpperCase();
  if (!name) { input.focus(); return; }
  const overDone = input.dataset.overDone === '1';

  const slot     = state.activeBatsman === 1 ? 'batsman1' : 'batsman2';
  state[slot]    = { name, runs: 0, balls: 0 };

  input.value = '';
  pendingWicket = false;
  document.getElementById('newBatsmanOverlay').classList.add('hidden');

  if (overDone) {
    showNewBowlerOverlay();
  } else {
    document.getElementById('mainButtons').classList.remove('dimmed');
  }

  pushState();
  syncUI();
});

document.getElementById('btn_cancel_batsman').addEventListener('click', () => {
  document.getElementById('newBatsmanOverlay').classList.add('hidden');
  document.getElementById('mainButtons').classList.remove('dimmed');
  pendingWicket = false;
});

// ─── Legal delivery ───────────────────────────────────────────────────
function recordLegalBall(runs) {
  saveSnapshot();

  const batSlot = state.activeBatsman === 1 ? 'batsman1' : 'batsman2';
  state[batSlot].runs  += runs;
  state[batSlot].balls += 1;

  state.score       += runs;
  state.balls       += 1;
  state.partnership += runs;
  state.bowler.runs += runs;
  state.bowler.balls += 1;

  // Rotate strike on odd runs
  if (runs % 2 !== 0) {
    state.activeBatsman = state.activeBatsman === 1 ? 2 : 1;
  }

  const label = runs === 0 ? '·' : String(runs);
  state.ballLog.push({ type: 'run', label });

  // Update registry every ball
  archiveBowler(state.bowler);

  setStatus(`+${runs} run${runs !== 1 ? 's' : ''} — ${state.score}/${state.wickets} (${overs(state.balls)} ov)`, 'var(--green)');
  pushState();
  checkOverComplete();
  syncUI();
}

// ─── Extra delivery ───────────────────────────────────────────────────
function recordExtra(type, extraRuns) {
  saveSnapshot();

  const penaltyRun = 1; // wide/no-ball always adds 1 penalty
  const totalRuns  = penaltyRun + extraRuns;
  state.score       += totalRuns;
  state.partnership += totalRuns;
  state.bowler.runs += totalRuns;
  // Ball not added for wide/no-ball

  const label = type === 'wide' ? `Wd${extraRuns > 0 ? '+'+extraRuns : ''}` : `Nb${extraRuns > 0 ? '+'+extraRuns : ''}`;
  state.ballLog.push({ type, label });

  archiveBowler(state.bowler);
  setStatus(`${type.toUpperCase()} +${totalRuns} — ${state.score}/${state.wickets}`, 'var(--orange)');
  pushState();
  syncUI();
}

function recordByeLegbye(type, runs) {
  saveSnapshot();

  state.score       += runs;
  state.balls       += 1;
  state.partnership += runs;
  state.bowler.balls += 1;
  // Runs not charged to bowler for byes/leg byes

  if (runs % 2 !== 0) {
    state.activeBatsman = state.activeBatsman === 1 ? 2 : 1;
  }

  const label = `${type === 'bye' ? 'B' : 'Lb'}${runs}`;
  state.ballLog.push({ type: 'extra', label });

  archiveBowler(state.bowler);
  setStatus(`${type.replace('_', ' ').toUpperCase()} +${runs} — ${state.score}/${state.wickets}`, 'var(--blue)');
  pushState();
  checkOverComplete();
  syncUI();
}

// ─── Extra run picker ─────────────────────────────────────────────────
function showExtraPicker(type, labelPrefix) {
  pendingExtra = { type, labelPrefix };
  document.getElementById('extraLabel').textContent = `${labelPrefix} — select runs:`;
  document.getElementById('extraRunPicker').classList.remove('hidden');
  document.getElementById('mainButtons').classList.add('dimmed');
}

document.getElementById('extraRunPicker').querySelectorAll('.extra-run-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const runs = +btn.dataset.runs;
    if (!pendingExtra) return;
    const { type } = pendingExtra;
    document.getElementById('extraRunPicker').classList.add('hidden');
    document.getElementById('mainButtons').classList.remove('dimmed');
    pendingExtra = null;

    if (type === 'wide' || type === 'noball') recordExtra(type, runs);
    else if (type === 'bye' || type === 'leg_bye') recordByeLegbye(type, runs);
  });
});

document.getElementById('btn_cancel_extra').addEventListener('click', () => {
  document.getElementById('extraRunPicker').classList.add('hidden');
  document.getElementById('mainButtons').classList.remove('dimmed');
  pendingExtra = null;
});

// ─── Undo ─────────────────────────────────────────────────────────────
function undoLast() {
  if (!history.length) { setStatus('Nothing to undo', 'var(--muted)'); return; }
  state = history.pop();
  pushState();
  syncUI();
  setStatus('↩ Undone', 'var(--muted)');
}

// ─── Reset ────────────────────────────────────────────────────────────
function resetMatch() {
  if (!confirm('Reset the entire match? This cannot be undone.')) return;
  history = [];
  state = DEFAULT_STATE();
  // Keep team names from settings
  state.team1 = document.querySelector('[data-field="team1"]').value.trim().toUpperCase() || 'SAN';
  state.team2 = document.querySelector('[data-field="team2"]').value.trim().toUpperCase() || 'SAR';
  pushState();
  syncUI();
  setStatus('Match reset', 'var(--muted)');
}

// ─── Settings (editable names) ────────────────────────────────────────
document.querySelectorAll('.editable-name').forEach(input => {
  input.addEventListener('change', () => {
    const field = input.dataset.field;
    const val   = input.value.trim().toUpperCase();
    if (!val) return;

    if (field === 'team1')    state.team1 = val;
    if (field === 'team2')    state.team2 = val;
    if (field === 'batsman1') state.batsman1.name = val;
    if (field === 'batsman2') state.batsman2.name = val;
    if (field === 'bowler')   state.bowler.name = val;

    pushState();
    setStatus(`Updated ${field}`, 'var(--accent)');
  });
});

// ─── Set Overs ────────────────────────────────────────────────────────
document.getElementById('btn_set_overs').addEventListener('click', () => {
  const val = parseInt(document.getElementById('setOversInput').value, 10);
  if (isNaN(val) || val < 1) {
    state.totalOvers = 0;
    setStatus('Overs limit removed (unlimited)', 'var(--muted)');
  } else {
    state.totalOvers = val;
    setStatus(`Overs set to ${val}`, 'var(--accent)');
  }
  pushState();
  syncUI();
});

// ─── On-strike toggle ─────────────────────────────────────────────────
document.querySelectorAll('.bat-toggle').forEach(btn => {
  btn.addEventListener('click', () => {
    state.activeBatsman = +btn.dataset.bat;
    pushState();
    syncUI();
  });
});

// ─── Run buttons ──────────────────────────────────────────────────────
document.querySelectorAll('.run-btn').forEach(btn => {
  btn.addEventListener('click', () => recordLegalBall(+btn.dataset.runs));
});

// ─── Extra/special buttons ────────────────────────────────────────────
document.getElementById('btn_WIDE').addEventListener('click',    () => showExtraPicker('wide',    'WIDE'));
document.getElementById('btn_NOBALL').addEventListener('click',  () => showExtraPicker('noball',  'NO BALL'));
document.getElementById('btn_LEG_BYE').addEventListener('click', () => showExtraPicker('leg_bye', 'LEG BYE'));
document.getElementById('btn_BYE').addEventListener('click',     () => showExtraPicker('bye',     'BYE'));
document.getElementById('btn_WICKET').addEventListener('click',  () => handleWicket());
document.getElementById('btn_UNDO').addEventListener('click',    () => undoLast());
document.getElementById('btn_RESET').addEventListener('click',   () => resetMatch());

// ─── New bowler overlay ───────────────────────────────────────────────
document.getElementById('newBowlerInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') confirmNewBowler();
});

// ─── Boot ─────────────────────────────────────────────────────────────
(async () => {
  try {
    const res  = await fetch(`${FIREBASE_URL}${DB_PATH}.json`);
    const data = await res.json();
    if (data && typeof data === 'object') {
      state = { ...DEFAULT_STATE(), ...data };
      // ensure new fields exist
      if (!state.dismissedBatsmen)  state.dismissedBatsmen  = [];
      if (!state.completedBowlers)  state.completedBowlers  = [];
      if (!state.bowlerRegistry)    state.bowlerRegistry    = {};
      if (!state.inning)            state.inning            = 1;
      if (!state.totalOvers)        state.totalOvers        = 0;
      if (!state.target)            state.target            = 0;
    }
  } catch {}
  syncUI();
  setStatus('Connected — ready', 'var(--green)');
})();
