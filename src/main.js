// Invitation landing interactions: countdown, calendar (.ics), lightbox, music box, golden dust.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Toast ---
const toastEl = document.getElementById('toast');
let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3400);
}

// --- Countdown ---
const TARGET = Date.parse('2027-02-27T19:00:00+03:00');
const cd = {
  days: document.getElementById('cdDays'),
  hours: document.getElementById('cdHours'),
  minutes: document.getElementById('cdMinutes'),
  seconds: document.getElementById('cdSeconds'),
  daysLabel: document.getElementById('cdDaysLabel'),
  hoursLabel: document.getElementById('cdHoursLabel'),
  minLabel: document.getElementById('cdMinLabel'),
  secLabel: document.getElementById('cdSecLabel'),
};

function plural(n, forms) {
  const n10 = Math.abs(n) % 10;
  const n100 = Math.abs(n) % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
}

function updateCountdown() {
  const diff = TARGET - Date.now();
  const box = document.querySelector('.countdown-box');
  if (diff <= 0) {
    cd.days.textContent = '0';
    cd.hours.textContent = '00';
    cd.minutes.textContent = '00';
    cd.seconds.textContent = '00';
    box.querySelector('.cd-title').textContent = 'Наш вечер наступил — добро пожаловать!';
    return;
  }
  const sec = Math.floor(diff / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  cd.days.textContent = String(d);
  cd.hours.textContent = String(h).padStart(2, '0');
  cd.minutes.textContent = String(m).padStart(2, '0');
  cd.seconds.textContent = String(s).padStart(2, '0');
  cd.daysLabel.textContent = plural(d, ['день', 'дня', 'дней']);
  cd.hoursLabel.textContent = plural(h, ['час', 'часа', 'часов']);
  cd.minLabel.textContent = plural(m, ['минута', 'минуты', 'минут']);
  cd.secLabel.textContent = plural(s, ['секунда', 'секунды', 'секунд']);
}
updateCountdown();
setInterval(updateCountdown, 1000);

// --- Add to calendar (.ics, 19:00 MSK = 16:00 UTC) ---
document.getElementById('calendarBtn').addEventListener('click', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Teatr Invitation//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:teatr-2027-02-27@graybrick.github.io',
    'DTSTAMP:20261231T110000Z',
    'DTSTART:20270227T160000Z',
    'DTEND:20270227T183000Z',
    'SUMMARY:Два билета в театр — «Идиот»',
    'LOCATION:Театр имени Евгения Вахтангова\\, Москва\\, Арбат\\, 26',
    'DESCRIPTION:27 февраля 2027 в 19:00 (МСК). Спектакль «Идиот» (16+)\\, основная сцена. 5 ряд\\, 5 и 6 место. Проведём этот вечер вместе!',
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Через 2 часа — театр! 5 ряд, места 5 и 6',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dva-bileta-v-teatr.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  showToast('Приглашение для календаря сохранено ♥');
});

// --- Poster lightbox ---
const dialog = document.getElementById('posterDialog');
const openBtn = document.getElementById('openPoster');
const closeBtn = document.getElementById('closePoster');
openBtn.addEventListener('click', () => dialog.showModal());
closeBtn.addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    const inDialog = event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inDialog) dialog.close();
  }
});

// --- Gentle music box (Web Audio API, starts only on user tap) ---
let audioCtx = null;
let masterGain = null;
let musicPlaying = false;
let schedulerId = null;
let nextNoteTime = 0;
let step = 0;

// Original soft waltz arpeggio in D major (MIDI notes), 3/4 feel
const MELODY = [
  62, 66, 69, 74, 69, 66,  // D major
  59, 62, 67, 71, 67, 62,  // G major
  57, 61, 64, 69, 64, 61,  // A major
  62, 66, 69, 76, 74, 69,  // D major
  66, 70, 74, 78, 74, 70,  // Bm -> warm color
  64, 67, 71, 76, 71, 67,  // Em/G color
  61, 64, 69, 73, 69, 64,  // A/C# shimmer
  62, 66, 69, 74, 78, 74,  // resolve high D
];
const STEP_DURATION = 60 / 96 / 2; // eighth notes at 96 BPM

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scheduleNote(midi, time, accent) {
  const osc = audioCtx.createOscillator();
  const osc2 = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = midiToFreq(midi);
  osc2.type = 'triangle';
  osc2.frequency.value = midiToFreq(midi) * 2;
  const harmonic = audioCtx.createGain();
  harmonic.gain.value = 0.12;

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.16 : 0.11, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.4);

  osc.connect(gain);
  osc2.connect(harmonic);
  harmonic.connect(gain);
  gain.connect(masterGain);
  osc.start(time);
  osc2.start(time);
  osc.stop(time + 2.5);
  osc2.stop(time + 2.5);
}

function schedulerTick() {
  if (!musicPlaying || !audioCtx) return;
  while (nextNoteTime < audioCtx.currentTime + 0.4) {
    scheduleNote(MELODY[step % MELODY.length], nextNoteTime, step % 6 === 0);
    nextNoteTime += STEP_DURATION;
    step += 1;
  }
}

const musicBtn = document.getElementById('musicToggle');
const musicLabel = document.getElementById('musicLabel');
musicBtn.addEventListener('click', async () => {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.7;
    const delay = audioCtx.createDelay();
    delay.delayTime.value = 0.32;
    const feedback = audioCtx.createGain();
    feedback.gain.value = 0.22;
    const wet = audioCtx.createGain();
    wet.gain.value = 0.25;
    masterGain.connect(audioCtx.destination);
    masterGain.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(audioCtx.destination);
  }
  if (!musicPlaying) {
    await audioCtx.resume();
    musicPlaying = true;
    step = 0;
    nextNoteTime = audioCtx.currentTime + 0.08;
    schedulerTick();
    schedulerId = setInterval(schedulerTick, 100);
    musicBtn.setAttribute('aria-pressed', 'true');
    musicLabel.textContent = 'Выключить музыку';
  } else {
    musicPlaying = false;
    clearInterval(schedulerId);
    schedulerId = null;
    await audioCtx.suspend();
    musicBtn.setAttribute('aria-pressed', 'false');
    musicLabel.textContent = 'Включить музыку';
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && musicPlaying && audioCtx && audioCtx.state === 'running') {
    audioCtx.suspend();
  } else if (!document.hidden && musicPlaying && audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
});

// --- Floating golden dust (canvas, lightweight, reduced-motion aware) ---
const canvas = document.getElementById('dust');
const ctx = canvas.getContext('2d');
let particles = [];
let rafId = null;

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const count = Math.min(42, Math.floor(window.innerWidth / 12));
  particles = Array.from({ length: count }, () => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: 0.6 + Math.random() * 1.6,
    vy: 0.12 + Math.random() * 0.28,
    vx: (Math.random() - 0.5) * 0.14,
    phase: Math.random() * Math.PI * 2,
  }));
}

function drawDust(time) {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (const p of particles) {
    p.y -= p.vy;
    p.x += p.vx + Math.sin(time / 2500 + p.phase) * 0.12;
    if (p.y < -10) { p.y = window.innerHeight + 10; p.x = Math.random() * window.innerWidth; }
    if (p.x < -10) p.x = window.innerWidth + 10;
    if (p.x > window.innerWidth + 10) p.x = -10;
    const alpha = 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(time / 1300 + p.phase));
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(232, 198, 125, ${alpha.toFixed(3)})`;
    ctx.fill();
  }
  rafId = requestAnimationFrame(drawDust);
}

if (!reducedMotion && ctx) {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas, { passive: true });
  rafId = requestAnimationFrame(drawDust);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden && !rafId) {
      rafId = requestAnimationFrame(drawDust);
    }
  });
}
