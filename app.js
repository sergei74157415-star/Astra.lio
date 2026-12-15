(() => {
  'use strict';

  const SAVE_KEY = 'astra-star-runner-save-v1';
  const DAILY_GOAL = 20;
  const RUN_LENGTH = 82;
  const BOSS_ARRIVAL = 49;
  const DASH_COOLDOWN = 4.2;
  const SECTORS = [
    { name: 'Тихая орбита', tint: 221 },
    { name: 'Синий разлом', tint: 201 },
    { name: 'Пыльная бухта', tint: 278 },
    { name: 'Кристальная мгла', tint: 186 },
    { name: 'Солнечный шторм', tint: 34 },
    { name: 'Затерянный спутник', tint: 242 },
    { name: 'Чернильный путь', tint: 266 },
    { name: 'Сад комет', tint: 159 },
    { name: 'Рубеж туманности', tint: 303 },
    { name: 'Сердце галактики', tint: 48 },
  ];
  const MODULES = [
    { id: 'reactor', icon: 'ϟ', title: 'Звёздный импульс', description: '+12% к скорострельности за уровень', baseCost: 28, step: 19, max: 6 },
    { id: 'plasma', icon: '✳', title: 'Плазменный сердечник', description: '+3 к урону орудия за уровень', baseCost: 34, step: 22, max: 6 },
    { id: 'hull', icon: '⬡', title: 'Керамический панцирь', description: '+1 дополнительная единица корпуса', baseCost: 38, step: 24, max: 3 },
    { id: 'thruster', icon: '⌁', title: 'Ионный разгон', description: '+7% к скорости корабля за уровень', baseCost: 27, step: 20, max: 5 },
    { id: 'magnet', icon: '⌖', title: 'Пылевой магнит', description: '+20 к радиусу сбора искр за уровень', baseCost: 25, step: 18, max: 5 },
  ];
  const RUN_UPGRADES = [
    { id: 'rapid', icon: 'ϟ', title: 'Разогнать импульс', description: 'Орудие стреляет на 18% быстрее.', available: () => true },
    { id: 'plasma', icon: '✳', title: 'Горячая плазма', description: 'Каждый заряд наносит больше урона.', available: () => true },
    { id: 'magnet', icon: '⌖', title: 'Искровой магнит', description: 'Подтягивает осколки издалека.', available: () => true },
    { id: 'thruster', icon: '⌁', title: 'Лёгкий корпус', description: 'Корабль быстрее уходит от опасности.', available: () => true },
    { id: 'split', icon: '⋈', title: 'Раздвоенный луч', description: 'Добавляет ещё один заряд за выстрел.', available: (run) => run.player.shots < 3 },
    { id: 'repair', icon: '✚', title: 'Ремонтный рой', description: 'Восстанови корпус. Если он цел — увеличь его запас.', available: () => true },
  ];

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const randomBetween = (min, max) => min + Math.random() * (max - min);
  const pad2 = (value) => String(value).padStart(2, '0');
  const distance = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const todayKey = () => {
    const date = new Date();
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  };

  const defaultSave = () => ({
    credits: 35,
    selectedStage: 1,
    unlockedStage: 1,
    clearedStages: [],
    modules: { reactor: 0, plasma: 0, hull: 0, thruster: 0, magnet: 0 },
    totalKills: 0,
    cleared: 0,
    runs: 0,
    bestStage: 1,
    sound: false,
    daily: { date: todayKey(), progress: 0, claimed: false },
  });

  function readSave() {
    const initial = defaultSave();
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return initial;
      const result = { ...initial, ...parsed };
      result.credits = Math.max(0, Number(result.credits) || 0);
      result.selectedStage = clamp(Number(result.selectedStage) || 1, 1, SECTORS.length);
      result.unlockedStage = clamp(Number(result.unlockedStage) || 1, 1, SECTORS.length);
      result.clearedStages = Array.isArray(result.clearedStages) ? result.clearedStages.filter((stage) => Number.isInteger(stage) && stage >= 1 && stage <= SECTORS.length) : [];
      result.modules = { ...initial.modules, ...(result.modules || {}) };
      result.daily = { ...initial.daily, ...(result.daily || {}) };
      result.daily.progress = Math.max(0, Math.min(DAILY_GOAL, Number(result.daily.progress) || 0));
      result.daily.claimed = Boolean(result.daily.claimed);
      result.sound = Boolean(result.sound);
      result.totalKills = Number(result.totalKills) || 0;
      result.cleared = Number(result.cleared) || 0;
      result.runs = Number(result.runs) || 0;
      result.bestStage = clamp(Number(result.bestStage) || 1, 1, SECTORS.length);
      if (result.daily.date !== todayKey()) result.daily = { date: todayKey(), progress: 0, claimed: false };
      return result;
    } catch (error) {
      console.warn('Не удалось прочитать сохранение ASTRA:', error);
      return initial;
    }
  }

  let save = readSave();
  let activeScreen = 'home-screen';
  let toastTimeout = 0;
  let hintTimeout = 0;
  let audioContext = null;
  let game = null;
  let lastFrameTime = 0;
  let canvasWidth = 0;
  let canvasHeight = 0;
  let pixelRatio = 1;

  const canvas = $('#game-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const joystickZone = $('#joystick-zone');
  const joystickKnob = $('#joystick-knob');
  const joystick = { active: false, pointerId: null, dx: 0, dy: 0 };
  const heldKeys = new Set();

  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (error) {
      console.warn('Не удалось сохранить прогресс ASTRA:', error);
    }
  }

  function normalizeDaily() {
    if (!save.daily || save.daily.date !== todayKey()) save.daily = { date: todayKey(), progress: 0, claimed: false };
  }

  function stageInfo(stage = save.selectedStage) {
    return SECTORS[clamp(stage, 1, SECTORS.length) - 1];
  }

  function renderHeaderCounters() {
    ['credit-count', 'hangar-credit-count', 'map-credit-count'].forEach((id) => {
      const element = document.getElementById(id);
      if (element) element.textContent = String(save.credits);
    });
  }

  function renderHome() {
    const info = stageInfo();
    $('#hero-chapter').innerHTML = `СЕКТОР ${pad2(save.selectedStage)} <span>·</span> ЗОНА ИССЛЕДОВАНИЯ`;
    $('#stage-title').innerHTML = info.name.replace(' ', '<br />');
    $('#stage-caption').textContent = `ЭПИЗОД ${pad2(save.selectedStage)} / ${SECTORS.length}`;
    const cleared = save.clearedStages.includes(save.selectedStage);
    $('#stage-progress-fill').style.width = cleared ? '100%' : '8%';
    $('#stat-clears').textContent = String(save.cleared);
    $('#stat-best').textContent = pad2(save.bestStage);
    $('#pilot-rank').textContent = pad2(Math.min(99, Math.floor(save.cleared / 3) + 1));
  }

  function renderDaily() {
    normalizeDaily();
    const progress = Math.min(DAILY_GOAL, save.daily.progress);
    $('#daily-progress-fill').style.width = `${(progress / DAILY_GOAL) * 100}%`;
    $('#daily-progress-text').textContent = `${progress} / ${DAILY_GOAL}`;
    const status = $('#daily-status');
    const claim = $('#claim-daily');
    if (save.daily.claimed) {
      status.textContent = 'ВЫПОЛНЕН';
      claim.textContent = '✓';
      claim.classList.add('claimed');
      claim.disabled = true;
      claim.setAttribute('aria-label', 'Контракт уже выполнен');
    } else if (progress >= DAILY_GOAL) {
      status.textContent = 'НАГРАДА ГОТОВА';
      claim.textContent = '✦';
      claim.classList.remove('claimed');
      claim.disabled = false;
      claim.setAttribute('aria-label', 'Забрать 25 искр');
    } else {
      status.textContent = 'ЕЖЕДНЕВНО';
      claim.textContent = '↗';
      claim.classList.remove('claimed');
      claim.disabled = true;
      claim.setAttribute('aria-label', `Собери ещё ${DAILY_GOAL - progress} искр`);
    }
  }

  function renderModules() {
    const grid = $('#module-grid');
    const power = MODULES.reduce((sum, module) => sum + (Number(save.modules[module.id]) || 0), 0);
    $('#ship-power').textContent = String(100 + power * 8);
    $('#ship-power-fill').style.width = `${Math.min(100, 48 + power * 5)}%`;
    grid.innerHTML = MODULES.map((module) => {
      const level = Math.min(module.max, Number(save.modules[module.id]) || 0);
      const cost = module.baseCost + level * module.step;
      const maxed = level >= module.max;
      const canBuy = !maxed && save.credits >= cost;
      return `<article class="module-card">
        <span class="module-card-icon" aria-hidden="true">${module.icon}</span>
        <div class="module-info"><h3>${module.title}</h3><p>${module.description}</p></div>
        <span class="module-level">УР. ${level}/${module.max}</span>
        <button class="module-action" data-buy-module="${module.id}" type="button" ${canBuy ? '' : 'disabled'}>${maxed ? 'МАКС' : `<b>✦ ${cost}</b>`}</button>
      </article>`;
    }).join('');
  }

  function renderMap() {
    const grid = $('#sector-grid');
    $('#map-unlocked-count').textContent = `${save.unlockedStage} из ${SECTORS.length}`;
    grid.innerHTML = SECTORS.map((sector, index) => {
      const number = index + 1;
      const unlocked = number <= save.unlockedStage;
      const cleared = save.clearedStages.includes(number);
      const selected = save.selectedStage === number;
      const status = !unlocked ? 'ЗАПЕРТО' : cleared ? 'ПРОЙДЕНО' : selected ? 'ТЕКУЩИЙ КУРС' : 'МАРШРУТ ОТКРЫТ';
      const marker = !unlocked ? '⌑' : cleared ? '✓' : selected ? '✦' : '·';
      return `<button class="sector-card${unlocked ? '' : ' locked'}${cleared ? ' cleared' : ''}${selected ? ' selected' : ''}" data-sector="${number}" type="button" ${unlocked ? '' : 'disabled'} aria-label="Сектор ${number}: ${sector.name}, ${status}">
        <span class="sector-card-top"><span class="sector-number">СЕКТОР ${pad2(number)}</span><span class="sector-mark" aria-hidden="true">${marker}</span></span>
        <h3>${sector.name}</h3><span>${status}</span>
      </button>`;
    }).join('');
  }

  function renderAll() {
    renderHeaderCounters();
    renderHome();
    renderDaily();
    renderModules();
    renderMap();
  }

  function showScreen(id) {
    $$('.screen').forEach((screen) => {
      const active = screen.id === id;
      screen.classList.toggle('active', active);
      screen.setAttribute('aria-hidden', String(!active));
    });
    activeScreen = id;
    document.body.classList.toggle('game-active', id === 'game-screen');
    $$('.nav-button').forEach((button) => {
      const selected = button.dataset.screen === id;
      button.classList.toggle('active', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (id === 'game-screen') resizeCanvas();
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 2300);
  }

  function playTone(frequency = 420, duration = 0.075, type = 'sine', volume = 0.035) {
    if (!save.sound) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * 0.68), audioContext.currentTime + duration);
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (_) {
      // Audio is an optional extra; play remains available when the browser blocks it.
    }
  }

  function updateSoundButton() {
    document.body.classList.toggle('sound-muted', !save.sound);
    const button = $('#sound-toggle');
    button.setAttribute('aria-label', save.sound ? 'Выключить звук' : 'Включить звук');
    button.title = save.sound ? 'Выключить звук' : 'Включить звук';
  }

  function purchaseModule(moduleId) {
    const module = MODULES.find((item) => item.id === moduleId);
    if (!module) return;
    const level = Number(save.modules[module.id]) || 0;
    if (level >= module.max) return;
    const cost = module.baseCost + level * module.step;
    if (save.credits < cost) {
      showToast('Пока не хватает искр. Загляни в следующий рейс ✦');
      return;
    }
    save.credits -= cost;
    save.modules[module.id] = level + 1;
    persist();
    renderAll();
    playTone(580, .12, 'triangle', .04);
    showToast(`${module.title}: уровень ${level + 1} открыт`);
  }

  function addDailyProgress(amount) {
    normalizeDaily();
    if (save.daily.claimed) return;
    save.daily.progress = Math.min(DAILY_GOAL, save.daily.progress + amount);
    renderDaily();
    persist();
  }

  function collectDailyReward() {
    normalizeDaily();
    if (save.daily.claimed) return;
    if (save.daily.progress < DAILY_GOAL) {
      showToast(`Собери ещё ${DAILY_GOAL - save.daily.progress} искр в полёте ✦`);
      return;
    }
    save.daily.claimed = true;
    save.credits += 25;
    persist();
    renderAll();
    playTone(740, .17, 'sine', .045);
    showToast('Контракт выполнен. +25 искр ✦');
  }

  function setOverlay(id, open) {
    const overlay = document.getElementById(id);
    if (!overlay) return;
    overlay.classList.toggle('open', open);
    overlay.setAttribute('aria-hidden', String(!open));
  }

  function closeGameOverlays() {
    ['upgrade-overlay', 'pause-overlay', 'result-overlay'].forEach((id) => setOverlay(id, false));
  }

  function resetJoystick() {
    joystick.active = false;
    joystick.pointerId = null;
    joystick.dx = 0;
    joystick.dy = 0;
    joystickKnob.style.transform = 'translate(0px, 0px)';
  }

  function createRun(stage) {
    const moduleLevels = { ...save.modules };
    const hull = 3 + (Number(moduleLevels.hull) || 0);
    game = {
      stage,
      sector: stageInfo(stage),
      active: true,
      paused: false,
      ended: false,
      elapsed: 0,
      remaining: RUN_LENGTH,
      width: 0,
      height: 0,
      stars: [],
      enemies: [],
      bullets: [],
      hostileBullets: [],
      orbs: [],
      particles: [],
      boss: null,
      bossSpawned: false,
      bossDefeated: false,
      bossAnnouncement: 0,
      bossHitFlash: 0,
      nextEnemyIn: .6,
      kills: 0,
      fragments: 0,
      level: 1,
      xp: 0,
      xpNeeded: 5,
      levelUpQueue: 0,
      perks: {},
      hudSecond: -1,
      levelUpShown: false,
      player: {
        x: 0,
        y: 0,
        radius: 12,
        hp: hull,
        maxHp: hull,
        speed: 164 * (1 + (Number(moduleLevels.thruster) || 0) * .07),
        damage: 14 + (Number(moduleLevels.plasma) || 0) * 3,
        fireRate: 1 + (Number(moduleLevels.reactor) || 0) * .12,
        fireCooldown: .25,
        pickupRange: 79 + (Number(moduleLevels.magnet) || 0) * 20,
        shots: 1,
        invulnerable: 0,
        dashTime: 0,
        dashCooldown: 0,
        dashX: 0,
        dashY: -1,
        faceX: 0,
        faceY: -1,
        phase: 0,
      },
      input: { dx: 0, dy: 0 },
    };
    closeGameOverlays();
    resetJoystick();
    heldKeys.clear();
    showScreen('game-screen');
    resizeCanvas();
    game.player.x = game.width * .5;
    game.player.y = game.height * .59;
    game.stars = makeStars(105, game.width, game.height);
    renderRunHud(true);
    $('#boss-health-wrap').hidden = true;
    $('#dash-cooldown').style.width = '0%';
    $('#dash-button').classList.remove('cooling');
    $('#control-hint').classList.add('visible');
    clearTimeout(hintTimeout);
    hintTimeout = window.setTimeout(() => $('#control-hint').classList.remove('visible'), 3500);
    playTone(500, .15, 'triangle', .04);
  }

  function makeStars(count, width, height) {
    return Array.from({ length: count }, () => ({
      x: Math.random() * Math.max(1, width),
      y: Math.random() * Math.max(1, height),
      size: randomBetween(.45, 1.65),
      alpha: randomBetween(.22, .92),
      twinkle: randomBetween(.7, 2.4),
      drift: randomBetween(3, 18),
      hue: Math.random() < .2 ? 165 : Math.random() < .5 ? 250 : 220,
    }));
  }

  function resizeCanvas() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    canvasWidth = rect.width;
    canvasHeight = rect.height;
    pixelRatio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(canvasWidth * pixelRatio);
    canvas.height = Math.round(canvasHeight * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (game) {
      game.width = canvasWidth;
      game.height = canvasHeight;
      if (game.player) {
        game.player.x = clamp(game.player.x || canvasWidth * .5, 20, canvasWidth - 20);
        game.player.y = clamp(game.player.y || canvasHeight * .58, 104, canvasHeight - 95);
      }
      if (game.stars) game.stars = makeStars(105, canvasWidth, canvasHeight);
    }
  }

  function getMoveInput() {
    let dx = joystick.dx;
    let dy = joystick.dy;
    if (heldKeys.has('a') || heldKeys.has('arrowleft')) dx -= 1;
    if (heldKeys.has('d') || heldKeys.has('arrowright')) dx += 1;
    if (heldKeys.has('w') || heldKeys.has('arrowup')) dy -= 1;
    if (heldKeys.has('s') || heldKeys.has('arrowdown')) dy += 1;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    return { dx, dy };
  }

  function triggerDash() {
    if (!game || !game.active || game.paused || game.ended) return;
    const player = game.player;
    if (player.dashCooldown > 0) return;
    const move = getMoveInput();
    if (Math.hypot(move.dx, move.dy) > .12) {
      player.dashX = move.dx;
      player.dashY = move.dy;
    } else {
      player.dashX = player.faceX || 0;
      player.dashY = player.faceY || -1;
    }
    const len = Math.hypot(player.dashX, player.dashY) || 1;
    player.dashX /= len;
    player.dashY /= len;
    player.dashTime = .22;
    player.dashCooldown = DASH_COOLDOWN;
    player.invulnerable = Math.max(player.invulnerable, .48);
    burst(player.x, player.y, '#aaa0ff', 12, 100);
    playTone(270, .14, 'sawtooth', .026);
  }

  function togglePause(force) {
    if (!game || !game.active || game.ended || $('#upgrade-overlay').classList.contains('open')) return;
    const shouldPause = typeof force === 'boolean' ? force : !game.paused;
    if (shouldPause) {
      game.paused = true;
      resetJoystick();
      setOverlay('upgrade-overlay', false);
      setOverlay('result-overlay', false);
      setOverlay('pause-overlay', true);
    } else {
      game.paused = false;
      setOverlay('pause-overlay', false);
      playTone(390, .08, 'sine', .025);
    }
  }

  function abandonRun() {
    if (!game || !game.active || game.ended) return;
    game.active = false;
    game.ended = true;
    clearTimeout(hintTimeout);
    closeGameOverlays();
    resetJoystick();
    showScreen('home-screen');
    showToast('Рейс оставлен. Для награды нужно завершить полёт.');
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
  }

  function renderRunHud(force = false) {
    if (!game) return;
    const player = game.player;
    const seconds = Math.ceil(game.remaining);
    if (force || seconds !== game.hudSecond) {
      game.hudSecond = seconds;
      $('#run-timer').textContent = formatTime(game.remaining);
    }
    $('#run-stage-label').textContent = `СЕКТОР ${pad2(game.stage)}`;
    $('#run-stage-name').textContent = game.sector.name;
    $('#run-scrap-count').textContent = String(game.fragments);
    $('#run-level').textContent = String(game.level);
    $('#run-xp-label').textContent = `${game.xp} / ${game.xpNeeded}`;
    $('#run-xp-fill').style.width = `${clamp((game.xp / game.xpNeeded) * 100, 0, 100)}%`;
    $('#hull-pips').innerHTML = Array.from({ length: player.maxHp }, (_, index) => `<i class="hull-pip${index >= player.hp ? ' empty' : ''}"></i>`).join('');
    $('#hull-pips').setAttribute('aria-label', `Корпус: ${Math.max(0, player.hp)} из ${player.maxHp}`);
    const dashRatio = clamp(player.dashCooldown / DASH_COOLDOWN, 0, 1);
    $('#dash-cooldown').style.width = `${dashRatio * 100}%`;
    $('#dash-button').classList.toggle('cooling', player.dashCooldown > 0);
    if (game.boss) {
      $('#boss-health-wrap').hidden = false;
      $('#boss-health-fill').style.width = `${clamp((game.boss.hp / game.boss.maxHp) * 100, 0, 100)}%`;
    } else if (!game.bossSpawned) {
      $('#boss-health-wrap').hidden = true;
    }
  }

  function addXp() {
    if (!game || !game.active) return;
    game.xp += 1;
    if (game.xp >= game.xpNeeded) {
      game.xp -= game.xpNeeded;
      game.level += 1;
      game.xpNeeded = Math.floor(5 + game.level * 1.7);
      game.levelUpQueue += 1;
    }
  }

  function makeUpgradeCards() {
    const options = RUN_UPGRADES.filter((upgrade) => upgrade.available(game)).sort(() => Math.random() - .5).slice(0, 3);
    $('#upgrade-options').innerHTML = options.map((upgrade) => `<button class="upgrade-card" type="button" data-run-upgrade="${upgrade.id}">
      <span class="upgrade-icon" aria-hidden="true">${upgrade.icon}</span>
      <strong>${upgrade.title}</strong>
      <p>${upgrade.description}</p>
      <span class="upgrade-pick">ВЫБРАТЬ ↗</span>
    </button>`).join('');
  }

  function showNextUpgrade() {
    if (!game || !game.active || game.ended || game.levelUpQueue < 1) return;
    game.levelUpQueue -= 1;
    game.paused = true;
    $('#run-level').textContent = String(game.level);
    makeUpgradeCards();
    setOverlay('pause-overlay', false);
    setOverlay('result-overlay', false);
    setOverlay('upgrade-overlay', true);
    playTone(680, .13, 'triangle', .032);
  }

  function applyRunUpgrade(upgradeId) {
    if (!game || !game.active || !game.paused) return;
    const player = game.player;
    const current = game.perks[upgradeId] || 0;
    switch (upgradeId) {
      case 'rapid': player.fireRate *= 1.18; break;
      case 'plasma': player.damage += 5; break;
      case 'magnet': player.pickupRange += 47; break;
      case 'thruster': player.speed *= 1.13; break;
      case 'split': player.shots = Math.min(3, player.shots + 1); break;
      case 'repair':
        if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + 1);
        else { player.maxHp += 1; player.hp += 1; }
        break;
      default: return;
    }
    game.perks[upgradeId] = current + 1;
    renderRunHud(true);
    setOverlay('upgrade-overlay', false);
    playTone(520 + current * 55, .11, 'triangle', .04);
    if (game.levelUpQueue > 0) {
      window.setTimeout(showNextUpgrade, 120);
    } else {
      game.paused = false;
    }
  }

  function spawnEnemy() {
    if (!game || game.enemies.length >= 14) return;
    const side = Math.floor(Math.random() * 4);
    const pad = 22;
    let x, y;
    if (side === 0) { x = randomBetween(0, game.width); y = -pad; }
    else if (side === 1) { x = game.width + pad; y = randomBetween(80, game.height); }
    else if (side === 2) { x = randomBetween(0, game.width); y = game.height + pad; }
    else { x = -pad; y = randomBetween(80, game.height); }
    const roll = Math.random();
    const kind = roll < .18 ? 'tank' : roll < .43 ? 'zip' : 'drone';
    const stageScale = 1 + (game.stage - 1) * .16;
    const enemy = kind === 'tank'
      ? { kind, x, y, radius: 15, speed: randomBetween(29, 39) * (1 + (game.stage - 1) * .045), hp: 42 * stageScale, maxHp: 42 * stageScale, color: '#ff9eac', phase: Math.random() * 6 }
      : kind === 'zip'
        ? { kind, x, y, radius: 8, speed: randomBetween(74, 91) * (1 + (game.stage - 1) * .05), hp: 12 * stageScale, maxHp: 12 * stageScale, color: '#d5a0ff', phase: Math.random() * 6 }
        : { kind, x, y, radius: 11, speed: randomBetween(46, 60) * (1 + (game.stage - 1) * .045), hp: 22 * stageScale, maxHp: 22 * stageScale, color: '#ffbe8d', phase: Math.random() * 6 };
    game.enemies.push(enemy);
  }

  function spawnBoss() {
    if (!game || game.bossSpawned) return;
    game.bossSpawned = true;
    const strength = 1 + (game.stage - 1) * .2;
    const hp = 250 * strength + game.stage * 9;
    game.boss = { x: game.width * .5, y: Math.max(145, game.height * .22), radius: 34, hp, maxHp: hp, phase: 0, fireTimer: 1.15, drift: 0 };
    game.bossAnnouncement = 2.4;
    $('#boss-health-wrap').hidden = false;
    renderRunHud(true);
    burst(game.boss.x, game.boss.y, '#ff94c1', 32, 145);
    playTone(125, .4, 'sawtooth', .045);
    showToast('Страж сектора обнаружен!');
  }

  function spawnOrb(x, y, value = 1) {
    if (!game) return;
    game.orbs.push({ x, y, vx: randomBetween(-42, 42), vy: randomBetween(-42, 42), value, phase: Math.random() * 6, radius: value > 1 ? 6 : 4.5 });
  }

  function burst(x, y, color, count = 8, force = 82) {
    if (!game) return;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randomBetween(force * .28, force);
      const life = randomBetween(.22, .65);
      game.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: randomBetween(1.1, 3.1), life, maxLife: life, color });
    }
  }

  function damagePlayer() {
    if (!game || !game.active || game.player.invulnerable > 0) return;
    game.player.hp -= 1;
    game.player.invulnerable = 1.18;
    renderRunHud(true);
    burst(game.player.x, game.player.y, '#ff90b8', 15, 115);
    playTone(155, .22, 'square', .026);
    if (game.player.hp <= 0) finishRun(false, 'hull');
  }

  function findTarget() {
    if (!game) return null;
    let target = null;
    let nearest = Infinity;
    const player = game.player;
    if (game.boss) {
      const d = distance(player.x, player.y, game.boss.x, game.boss.y);
      if (d < 510) { target = game.boss; nearest = d; }
    }
    for (const enemy of game.enemies) {
      const d = distance(player.x, player.y, enemy.x, enemy.y);
      if (d < nearest && d < 470) { target = enemy; nearest = d; }
    }
    return target;
  }

  function fireAtTarget(target) {
    if (!target || !game) return;
    const player = game.player;
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const count = player.shots;
    const spread = count === 1 ? 0 : .17;
    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (i - (count - 1) / 2) * spread;
      const speed = 445;
      game.bullets.push({ x: player.x + Math.cos(angle) * 16, y: player.y + Math.sin(angle) * 16, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, damage: player.damage, life: 1.4, radius: 3.1 });
    }
    player.faceX = Math.cos(baseAngle);
    player.faceY = Math.sin(baseAngle);
  }

  function spawnBossShot() {
    if (!game || !game.boss) return;
    const boss = game.boss;
    const player = game.player;
    const aim = Math.atan2(player.y - boss.y, player.x - boss.x);
    for (const offset of [-.22, 0, .22]) {
      const angle = aim + offset;
      const speed = 152 + Math.min(34, game.stage * 3);
      game.hostileBullets.push({ x: boss.x + Math.cos(angle) * boss.radius * .6, y: boss.y + Math.sin(angle) * boss.radius * .6, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 4, radius: 5.2 });
    }
    burst(boss.x, boss.y + boss.radius * .45, '#ff85b4', 4, 43);
  }

  function updateGame(dt) {
    if (!game || !game.active || game.paused || game.ended) return;
    const player = game.player;
    game.elapsed += dt;
    game.remaining = Math.max(0, RUN_LENGTH - game.elapsed);
    game.bossAnnouncement = Math.max(0, game.bossAnnouncement - dt);
    game.bossHitFlash = Math.max(0, game.bossHitFlash - dt);
    player.phase += dt;
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    player.dashTime = Math.max(0, player.dashTime - dt);

    const movement = getMoveInput();
    if (Math.hypot(movement.dx, movement.dy) > .08) {
      player.faceX = movement.dx;
      player.faceY = movement.dy;
    }
    if (player.dashTime > 0) {
      player.x += player.dashX * 460 * dt;
      player.y += player.dashY * 460 * dt;
    } else {
      player.x += movement.dx * player.speed * dt;
      player.y += movement.dy * player.speed * dt;
    }
    player.x = clamp(player.x, 18, game.width - 18);
    player.y = clamp(player.y, 95, game.height - 87);

    if (game.elapsed >= BOSS_ARRIVAL && !game.bossSpawned) spawnBoss();
    game.nextEnemyIn -= dt;
    if (game.nextEnemyIn <= 0) {
      spawnEnemy();
      const stagePace = 1 + (game.stage - 1) * .045;
      game.nextEnemyIn = randomBetween(.78, 1.15) * Math.max(.63, 1 - game.elapsed * .003) / stagePace;
    }

    for (let i = game.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = game.enemies[i];
      enemy.phase += dt;
      const angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
      const wave = enemy.kind === 'zip' ? Math.sin(enemy.phase * 3.2) * 8 : Math.sin(enemy.phase * 1.3) * 4;
      enemy.x += Math.cos(angle) * enemy.speed * dt + Math.cos(angle + Math.PI / 2) * wave * dt;
      enemy.y += Math.sin(angle) * enemy.speed * dt + Math.sin(angle + Math.PI / 2) * wave * dt;
      if (distance(player.x, player.y, enemy.x, enemy.y) < player.radius + enemy.radius) {
        game.enemies.splice(i, 1);
        damagePlayer();
        if (!game.active) return;
      }
    }

    if (game.boss) {
      const boss = game.boss;
      boss.phase += dt;
      const angle = Math.atan2(player.y - boss.y, player.x - boss.x);
      const d = distance(player.x, player.y, boss.x, boss.y);
      if (d > 175) {
        boss.x += Math.cos(angle) * 22 * dt;
        boss.y += Math.sin(angle) * 22 * dt;
      } else {
        boss.x += Math.cos(boss.phase * .8) * 12 * dt;
        boss.y += Math.sin(boss.phase * .9) * 10 * dt;
      }
      boss.x = clamp(boss.x, boss.radius + 10, game.width - boss.radius - 10);
      boss.y = clamp(boss.y, 100, game.height * .68);
      boss.fireTimer -= dt;
      if (boss.fireTimer <= 0) {
        spawnBossShot();
        boss.fireTimer = Math.max(1.05, 1.85 - game.stage * .035);
      }
      if (d < player.radius + boss.radius * .72) {
        damagePlayer();
        if (!game.active) return;
      }
    }

    player.fireCooldown -= dt;
    if (player.fireCooldown <= 0) {
      const target = findTarget();
      if (target) {
        fireAtTarget(target);
        player.fireCooldown = Math.max(.19, .57 / player.fireRate);
      } else {
        player.fireCooldown = .08;
      }
    }

    for (let i = game.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = game.bullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      if (bullet.life <= 0 || bullet.x < -18 || bullet.y < -18 || bullet.x > game.width + 18 || bullet.y > game.height + 18) {
        game.bullets.splice(i, 1);
        continue;
      }
      let consumed = false;
      for (let j = game.enemies.length - 1; j >= 0; j -= 1) {
        const enemy = game.enemies[j];
        if (distance(bullet.x, bullet.y, enemy.x, enemy.y) < bullet.radius + enemy.radius) {
          enemy.hp -= bullet.damage;
          burst(bullet.x, bullet.y, enemy.color, 3, 34);
          if (enemy.hp <= 0) {
            game.enemies.splice(j, 1);
            game.kills += 1;
            const drops = enemy.kind === 'tank' ? 2 : 1;
            for (let drop = 0; drop < drops; drop += 1) spawnOrb(enemy.x + randomBetween(-5, 5), enemy.y + randomBetween(-5, 5));
            burst(enemy.x, enemy.y, enemy.color, enemy.kind === 'tank' ? 13 : 9, 85);
          }
          game.bullets.splice(i, 1);
          consumed = true;
          break;
        }
      }
      if (consumed) continue;
      if (game.boss && distance(bullet.x, bullet.y, game.boss.x, game.boss.y) < bullet.radius + game.boss.radius * .82) {
        game.boss.hp -= bullet.damage;
        game.bossHitFlash = .08;
        burst(bullet.x, bullet.y, '#ff9cc5', 3, 32);
        game.bullets.splice(i, 1);
        if (game.boss.hp <= 0) {
          defeatBoss();
          return;
        }
      }
    }

    for (let i = game.hostileBullets.length - 1; i >= 0; i -= 1) {
      const bullet = game.hostileBullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      if (bullet.life <= 0 || bullet.x < -25 || bullet.y < -25 || bullet.x > game.width + 25 || bullet.y > game.height + 25) {
        game.hostileBullets.splice(i, 1);
        continue;
      }
      if (distance(player.x, player.y, bullet.x, bullet.y) < player.radius + bullet.radius) {
        game.hostileBullets.splice(i, 1);
        damagePlayer();
        if (!game.active) return;
      }
    }

    for (let i = game.orbs.length - 1; i >= 0; i -= 1) {
      const orb = game.orbs[i];
      orb.phase += dt;
      const d = distance(player.x, player.y, orb.x, orb.y);
      if (d < player.pickupRange && d > 1) {
        const pull = d < player.pickupRange * .6 ? 540 : 340;
        orb.vx += ((player.x - orb.x) / d) * pull * dt;
        orb.vy += ((player.y - orb.y) / d) * pull * dt;
      }
      orb.vx *= Math.pow(.92, dt * 60);
      orb.vy *= Math.pow(.92, dt * 60);
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      if (d < player.radius + 9) {
        game.orbs.splice(i, 1);
        game.fragments += orb.value;
        addDailyProgress(orb.value);
        for (let xp = 0; xp < orb.value; xp += 1) addXp();
        burst(orb.x, orb.y, '#94f1dc', 5, 50);
        playTone(780 + Math.random() * 150, .05, 'sine', .016);
      }
    }

    for (let i = game.particles.length - 1; i >= 0; i -= 1) {
      const particle = game.particles[i];
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.pow(.88, dt * 60);
      particle.vy *= Math.pow(.88, dt * 60);
      particle.life -= dt;
      if (particle.life <= 0) game.particles.splice(i, 1);
    }

    if (game.levelUpQueue > 0 && !game.paused) showNextUpgrade();
    renderRunHud();
    if (game.remaining <= 0) finishRun(false, 'timeout');
  }

  function defeatBoss() {
    if (!game || !game.active) return;
    const boss = game.boss;
    game.boss = null;
    game.bossDefeated = true;
    game.kills += 1;
    game.fragments += 8;
    addDailyProgress(8);
    burst(boss.x, boss.y, '#ffaad0', 42, 190);
    burst(boss.x, boss.y, '#9df5df', 24, 125);
    playTone(920, .28, 'triangle', .05);
    finishRun(true, 'victory');
  }

  function finishRun(won, reason) {
    if (!game || game.ended) return;
    game.active = false;
    game.ended = true;
    game.paused = true;
    clearTimeout(hintTimeout);
    $('#control-hint').classList.remove('visible');
    resetJoystick();
    const stage = game.stage;
    const kills = game.kills;
    const fragments = game.fragments;
    const bonus = won ? 14 + stage * 3 + Math.floor(kills / 4) : reason === 'timeout' ? 3 + Math.floor(kills / 5) : 4 + Math.floor(kills / 4);
    const reward = fragments + bonus;
    save.credits += reward;
    save.runs += 1;
    save.totalKills += kills;
    save.bestStage = Math.max(save.bestStage, stage);
    if (won) {
      save.cleared += 1;
      if (!save.clearedStages.includes(stage)) save.clearedStages.push(stage);
      save.unlockedStage = Math.min(SECTORS.length, Math.max(save.unlockedStage, stage + 1));
      save.selectedStage = Math.min(SECTORS.length, stage + 1);
    }
    persist();
    renderAll();

    const modal = $('#result-overlay .result-modal');
    modal.classList.toggle('failed', !won);
    $('#result-emblem').textContent = won ? '✦' : reason === 'timeout' ? '⌁' : '◇';
    $('#result-kicker').textContent = won ? 'МАРШРУТ ЗАВЕРШЁН' : reason === 'timeout' ? 'СИГНАЛ ОСЛАБ' : 'КОРАБЛЮ НУЖЕН ОТДЫХ';
    $('#result-title').textContent = won ? 'Сектор пройден!' : reason === 'timeout' ? 'Страж не сдаётся' : 'Рейс окончен';
    $('#result-description').textContent = won
      ? 'Красиво летел. Следующий сектор уже нанесён на карту.'
      : reason === 'timeout'
        ? 'Время вышло, но ты стал сильнее. Подтяни модули и попробуй ещё раз.'
        : 'Каждая попытка делает корабль сильнее. Загляни в ангар перед новым рейсом.';
    $('#result-reward-count').textContent = String(reward);
    $('#result-kills').textContent = String(kills);
    $('#result-fragments').textContent = String(fragments);
    const primary = $('#result-primary');
    if (won && stage < SECTORS.length) primary.innerHTML = `СЕКТОР ${pad2(stage + 1)} <span>↗</span>`;
    else primary.innerHTML = `${won ? 'ПОВТОРИТЬ СЕКТОР' : 'ПОПРОБОВАТЬ ЕЩЁ'} <span>↗</span>`;
    $('#result-secondary').textContent = won ? 'Ещё раз на этом секторе' : 'Посмотреть карту';
    setOverlay('pause-overlay', false);
    setOverlay('upgrade-overlay', false);
    setOverlay('result-overlay', true);
    if (won) playTone(760, .24, 'triangle', .04);
  }

  function runResultPrimary() {
    if (!game) return;
    const result = { won: game.bossDefeated, stage: game.stage };
    if (result.won && result.stage < SECTORS.length) {
      save.selectedStage = result.stage + 1;
      persist();
      renderAll();
      createRun(save.selectedStage);
    } else {
      createRun(result.stage);
    }
  }

  function goHomeFromResult() {
    if (!game) return;
    const wasWon = game.bossDefeated;
    closeGameOverlays();
    showScreen('home-screen');
    showToast(wasWon ? 'Новый сектор отмечен на карте. Хорошего полёта ✦' : 'Искры сохранены. Можно усилить корабль в ангаре.');
  }

  function drawBackground(delta) {
    if (!game) return;
    const width = game.width;
    const height = game.height;
    const tint = game.sector.tint;
    const background = ctx.createLinearGradient(0, 0, width * .2, height);
    background.addColorStop(0, '#080a18');
    background.addColorStop(.52, '#0c1021');
    background.addColorStop(1, '#090b18');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const nebula = ctx.createRadialGradient(width * .74, height * .41, 5, width * .74, height * .41, width * .74);
    nebula.addColorStop(0, `hsla(${tint}, 61%, 37%, .20)`);
    nebula.addColorStop(.45, `hsla(${(tint + 30) % 360}, 53%, 24%, .10)`);
    nebula.addColorStop(1, `hsla(${tint}, 44%, 13%, 0)`);
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, width, height);

    const lowerGlow = ctx.createRadialGradient(width * .22, height * .82, 0, width * .22, height * .82, width * .55);
    lowerGlow.addColorStop(0, 'rgba(51, 147, 143, .075)');
    lowerGlow.addColorStop(1, 'rgba(51, 147, 143, 0)');
    ctx.fillStyle = lowerGlow;
    ctx.fillRect(0, 0, width, height);

    for (const star of game.stars) {
      star.y += star.drift * delta;
      if (star.y > height + 2) { star.y = -2; star.x = Math.random() * width; }
      const pulse = .55 + Math.sin(game.elapsed * star.twinkle + star.x) * .25;
      ctx.beginPath();
      ctx.fillStyle = `hsla(${star.hue}, 80%, 87%, ${star.alpha * pulse})`;
      ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
      ctx.fill();
      if (star.size > 1.3) {
        ctx.strokeStyle = `rgba(177, 229, 255, ${star.alpha * pulse * .32})`;
        ctx.lineWidth = .6;
        ctx.beginPath();
        ctx.moveTo(star.x - 3, star.y);
        ctx.lineTo(star.x + 3, star.y);
        ctx.moveTo(star.x, star.y - 3);
        ctx.lineTo(star.x, star.y + 3);
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.globalAlpha = .13;
    ctx.strokeStyle = `hsla(${tint}, 70%, 73%, .42)`;
    ctx.lineWidth = .7;
    const drift = (game.elapsed * 3) % 54;
    for (let y = height * .23 + drift; y < height; y += 54) {
      ctx.beginPath();
      ctx.ellipse(width * .53, y, width * .46, 16, -.13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemy(enemy) {
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    const angle = Math.atan2(game.player.y - enemy.y, game.player.x - enemy.x);
    ctx.rotate(angle + Math.PI / 2);
    const wobble = Math.sin(enemy.phase * 3) * 1.5;
    const r = enemy.radius;
    ctx.shadowColor = enemy.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = enemy.color;
    ctx.beginPath();
    if (enemy.kind === 'tank') {
      ctx.moveTo(0, -r - 2);
      ctx.lineTo(r * .78, -r * .42);
      ctx.lineTo(r, r * .28);
      ctx.lineTo(r * .35, r);
      ctx.lineTo(-r * .35, r);
      ctx.lineTo(-r, r * .28);
      ctx.lineTo(-r * .78, -r * .42);
    } else if (enemy.kind === 'zip') {
      ctx.moveTo(0, -r - 3);
      ctx.lineTo(r * .75, r * .5 + wobble);
      ctx.lineTo(0, r * .15);
      ctx.lineTo(-r * .75, r * .5 - wobble);
    } else {
      ctx.moveTo(0, -r - 2);
      ctx.lineTo(r * .74, -r * .2);
      ctx.lineTo(r * .57, r * .65);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * .57, r * .65);
      ctx.lineTo(-r * .74, -r * .2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(22, 20, 47, .78)';
    ctx.beginPath();
    ctx.arc(0, -1, enemy.kind === 'tank' ? 4.2 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff0f7';
    ctx.beginPath();
    ctx.arc(0, -1, 1.4, 0, Math.PI * 2);
    ctx.fill();
    if (enemy.kind === 'tank' && enemy.hp < enemy.maxHp) {
      ctx.rotate(-angle - Math.PI / 2);
      ctx.fillStyle = 'rgba(15,18,34,.75)';
      ctx.fillRect(-11, r + 6, 22, 2);
      ctx.fillStyle = enemy.color;
      ctx.fillRect(-11, r + 6, 22 * clamp(enemy.hp / enemy.maxHp, 0, 1), 2);
    }
    ctx.restore();
  }

  function drawBoss() {
    if (!game || !game.boss) return;
    const boss = game.boss;
    ctx.save();
    ctx.translate(boss.x, boss.y);
    const pulse = 1 + Math.sin(boss.phase * 3) * .035;
    ctx.scale(pulse, pulse);
    ctx.rotate(boss.phase * .17);
    ctx.shadowColor = '#ff8fbd';
    ctx.shadowBlur = 25;
    ctx.strokeStyle = 'rgba(255, 155, 197, .84)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, boss.radius * 1.48, boss.radius * .48, .18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(181, 151, 255, .54)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, boss.radius * 1.26, boss.radius * .68, -.78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(-boss.phase * .17);
    const core = ctx.createRadialGradient(-10, -11, 2, 0, 0, boss.radius * 1.1);
    core.addColorStop(0, game.bossHitFlash > 0 ? '#fff4fb' : '#ffe0ee');
    core.addColorStop(.25, game.bossHitFlash > 0 ? '#ffbed7' : '#ff9fc4');
    core.addColorStop(.67, '#c868aa');
    core.addColorStop(1, '#563c84');
    ctx.fillStyle = core;
    ctx.beginPath();
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const radius = i % 2 === 0 ? boss.radius : boss.radius * .79;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#372a63';
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius * .39, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff0fa';
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, boss.radius * .15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    if (!game) return;
    const player = game.player;
    if (player.invulnerable > 0 && Math.floor(player.phase * 18) % 2 === 0) return;
    const angle = Math.atan2(player.faceY, player.faceX) + Math.PI / 2;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(angle);
    if (player.invulnerable > 0) {
      ctx.strokeStyle = `rgba(143, 238, 220, ${.33 + Math.sin(player.phase * 18) * .12})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();
    }
    const flameLength = player.dashTime > 0 ? 21 : 10 + Math.sin(player.phase * 19) * 2.2;
    ctx.shadowColor = '#77efdc';
    ctx.shadowBlur = 15;
    const flame = ctx.createLinearGradient(0, 8, 0, 8 + flameLength);
    flame.addColorStop(0, 'rgba(255, 224, 169, .94)');
    flame.addColorStop(.44, 'rgba(118, 241, 220, .8)');
    flame.addColorStop(1, 'rgba(118, 241, 220, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-5, 7);
    ctx.quadraticCurveTo(0, 8 + flameLength, 5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = '#9deedf';
    ctx.shadowBlur = 15;
    const body = ctx.createLinearGradient(-12, -14, 12, 12);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(.48, '#d7e4ff');
    body.addColorStop(1, '#777cc9');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#827ddd';
    ctx.beginPath();
    ctx.moveTo(-6, 3);
    ctx.lineTo(-14, 9);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, 3);
    ctx.lineTo(14, 9);
    ctx.lineTo(7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8ef5e1';
    ctx.shadowColor = '#82f8e1';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.ellipse(0, -3, 2.2, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWorld(delta = 0) {
    if (!game || !ctx || canvasWidth < 1) return;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawBackground(delta);
    for (const orb of game.orbs) {
      const bob = Math.sin(orb.phase * 3.2) * 2.5;
      ctx.save();
      ctx.translate(orb.x, orb.y + bob);
      ctx.rotate(Math.PI / 4 + orb.phase * .2);
      ctx.shadowColor = '#9af4dd';
      ctx.shadowBlur = 13;
      ctx.fillStyle = orb.value > 1 ? '#d3c9ff' : '#91f5dc';
      ctx.fillRect(-orb.radius * .65, -orb.radius * .65, orb.radius * 1.3, orb.radius * 1.3);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.88)';
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    for (const enemy of game.enemies) drawEnemy(enemy);
    drawBoss();
    for (const bullet of game.bullets) {
      ctx.save();
      ctx.shadowColor = '#a6ffe8';
      ctx.shadowBlur = 11;
      ctx.strokeStyle = '#c6fff2';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bullet.x - bullet.vx * .025, bullet.y - bullet.vy * .025);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
      ctx.restore();
    }
    for (const bullet of game.hostileBullets) {
      ctx.save();
      ctx.shadowColor = '#ff80ba';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#ff9ec6';
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff1f7';
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.radius * .38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const particle of game.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    drawPlayer();
    if (game.bossAnnouncement > 0) {
      const alpha = Math.min(1, game.bossAnnouncement * 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.letterSpacing = '2px';
      ctx.fillStyle = '#ffc2d8';
      ctx.shadowColor = '#ff80b1';
      ctx.shadowBlur = 18;
      ctx.fillText('СТРАЖ СЕКТОРА', game.width / 2, game.height * .34);
      ctx.restore();
    }
  }

  function frame(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const dt = clamp((timestamp - lastFrameTime) / 1000, 0, .045);
    lastFrameTime = timestamp;
    if (activeScreen === 'game-screen' && game) {
      updateGame(dt);
      drawWorld(dt);
    }
    window.requestAnimationFrame(frame);
  }

  function updateJoystick(event) {
    if (!joystick.active || !game) return;
    const rect = joystickZone.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = event.clientX - centerX;
    let dy = event.clientY - centerY;
    const maxDistance = 38;
    const length = Math.hypot(dx, dy);
    if (length > maxDistance) { dx = (dx / length) * maxDistance; dy = (dy / length) * maxDistance; }
    joystick.dx = dx / maxDistance;
    joystick.dy = dy / maxDistance;
    joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  joystickZone.addEventListener('pointerdown', (event) => {
    if (!game || !game.active || game.paused || game.ended) return;
    event.preventDefault();
    joystick.active = true;
    joystick.pointerId = event.pointerId;
    try { joystickZone.setPointerCapture(event.pointerId); } catch (_) { /* pointer capture is optional */ }
    updateJoystick(event);
  });
  joystickZone.addEventListener('pointermove', (event) => {
    if (joystick.active && joystick.pointerId === event.pointerId) {
      event.preventDefault();
      updateJoystick(event);
    }
  });
  const releaseJoystick = (event) => {
    if (joystick.active && (event.pointerId === undefined || joystick.pointerId === event.pointerId)) resetJoystick();
  };
  joystickZone.addEventListener('pointerup', releaseJoystick);
  joystickZone.addEventListener('pointercancel', releaseJoystick);
  joystickZone.addEventListener('lostpointercapture', releaseJoystick);

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (!game || activeScreen !== 'game-screen') return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    heldKeys.add(key);
    if ((key === 'escape' || key === 'p') && !event.repeat) togglePause();
    if (key === ' ' && !event.repeat) triggerDash();
  });
  window.addEventListener('keyup', (event) => heldKeys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => {
    heldKeys.clear();
    resetJoystick();
    if (game && game.active && !game.paused && !game.ended) togglePause(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && game.active && !game.paused && !game.ended) togglePause(true);
  });
  window.addEventListener('resize', resizeCanvas, { passive: true });
  window.addEventListener('orientationchange', () => window.setTimeout(resizeCanvas, 100), { passive: true });

  $$('.nav-button').forEach((button) => button.addEventListener('click', () => showScreen(button.dataset.screen)));
  $('#start-run').addEventListener('click', () => createRun(save.selectedStage));
  $('#module-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-buy-module]');
    if (button && !button.disabled) purchaseModule(button.dataset.buyModule);
  });
  $('#sector-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-sector]');
    if (!button || button.disabled) return;
    save.selectedStage = Number(button.dataset.sector);
    persist();
    renderAll();
    showScreen('home-screen');
    showToast(`${stageInfo().name} выбран. Можно стартовать ✦`);
  });
  $('#claim-daily').addEventListener('click', collectDailyReward);
  $('#sound-toggle').addEventListener('click', () => {
    save.sound = !save.sound;
    persist();
    updateSoundButton();
    if (save.sound) playTone(610, .11, 'sine', .035);
  });
  $('#pause-button').addEventListener('click', () => togglePause(true));
  $('#resume-button').addEventListener('click', () => togglePause(false));
  $('#abandon-button').addEventListener('click', abandonRun);
  $('#dash-button').addEventListener('pointerdown', (event) => event.stopPropagation());
  $('#dash-button').addEventListener('click', triggerDash);
  $('#upgrade-options').addEventListener('click', (event) => {
    const button = event.target.closest('[data-run-upgrade]');
    if (button) applyRunUpgrade(button.dataset.runUpgrade);
  });
  $('#result-primary').addEventListener('click', runResultPrimary);
  $('#result-secondary').addEventListener('click', () => {
    if (game && game.bossDefeated) createRun(game.stage);
    else { closeGameOverlays(); showScreen('map-screen'); }
  });
  $('#result-home').addEventListener('click', goHomeFromResult);

  normalizeDaily();
  renderAll();
  updateSoundButton();
  showScreen('home-screen');
  resizeCanvas();
  window.requestAnimationFrame(frame);

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((error) => console.info('Офлайн-режим пока не активирован:', error)));
  }
})();
