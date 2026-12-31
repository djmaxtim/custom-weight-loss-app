(function (root) {
  'use strict';

  const NutritionMath = root.FitCore.NutritionMath;
  const PlanEngine = root.FitCore.PlanEngine;
  const StrengthLibrary = root.FitCore.StrengthLibrary;
  const MealPlanner = root.FitCore.MealPlanner;
  const WorkoutTracker = root.FitCore.WorkoutTracker;

  const Storage = root.FitApp.Storage;
  const MediaDB = root.FitApp.MediaDB;
  const GeminiClient = root.FitApp.GeminiClient;
  const GpsSession = root.FitApp.GpsSession;
  const Charts = root.FitApp.Charts;
  const ExerciseDemos = root.FitApp.ExerciseDemos;

  // Application UI State
  let state = Storage.loadState();
  if (!state) {
    state = Storage.createEmptyState();
  }

  const ui = {
    activeTab: 'today', // today | diet | workout | trends
    selectedDate: Storage.todayIso(),
    dietSubTab: 'log', // log | plan
    mealPlanDays: 7,
    selectedPlanDate: Storage.todayIso(),
    workoutSubTab: 'go', // go | plan
    selectedSportCategory: 'run', // all | run | incline | stairmaster | strength | swimming | hiking | walking | cycling
    sportEnv: 'outdoor', // outdoor | indoor
    strengthEquipFilter: 'all', // all | dumbbell | bodyweight
    strengthGroupFilter: 'all',
    selectedStrengthExercises: [],
    trendRange: 14, // 7 | 14 | 30 | 999
    calendarMonth: Storage.todayIso().slice(0, 7),
    calendarSelectedDate: Storage.todayIso(),
    calendarMetric: 'deficit', // deficit | weight | burn
    photoCache: {},
    pendingMealPhoto: null,
    liveController: null,
    liveStrengthState: null,
    liveDimmed: false,
    restTimerSec: 0,
    restTimerHandle: null
  };

  const els = {
    main: document.getElementById('mainContent'),
    dock: document.getElementById('bottomDock'),
    fab: document.getElementById('fabQuickLog'),
    modalOverlay: document.getElementById('modalOverlay'),
    modalSheet: document.getElementById('modalSheet'),
    liveOverlay: document.getElementById('liveSessionOverlay'),
    toast: document.getElementById('toast'),
    mealPhotoInput: document.getElementById('mealPhotoInput'),
    garminPhotoInput: document.getElementById('garminPhotoInput'),
    backupRestoreInput: document.getElementById('backupRestoreInput')
  };

  let toastTimer = null;
  function showToast(msg, ms) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms || 2600);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatFriendlyDate(dateStr) {
    const dt = NutritionMath.parseDateStr(dateStr);
    const weeks = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${dt.getMonth() + 1}月${dt.getDate()}日 ${weeks[dt.getDay()]}`;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function persist() {
    Storage.saveState(state);
  }

  function ensureDayLog(dateStr) {
    if (!state.dailyLogs[dateStr]) {
      state.dailyLogs[dateStr] = { weightKg: null, bodyFatPct: null, waistCm: null, waterMl: 0, meals: [], workouts: [] };
    }
    return state.dailyLogs[dateStr];
  }

  function hasAiKey() {
    return Boolean(state.aiSettings && String(state.aiSettings.apiKey || '').trim());
  }

  function aiBrandLabel() {
    if (!hasAiKey()) return '本地模式';
    const m = String((state.aiSettings && state.aiSettings.model) || '').toLowerCase();
    const u = String((state.aiSettings && state.aiSettings.baseUrl) || '').toLowerCase();
    if (m.includes('deepseek') || u.includes('deepseek')) return 'DeepSeek 已连';
    return 'AI 已连';
  }

  function computeContext() {
    const todayStr = Storage.todayIso();
    if (!state.activePlan && state.onboarded) {
      state.activePlan = PlanEngine.generateLocalLongTermPlan(state.profile, state.profile.startDate || todayStr);
      persist();
    }
    const amort = PlanEngine.recomputeAmortizationLedger({
      todayStr,
      profile: state.profile,
      activePlan: state.activePlan,
      dailyLogs: state.dailyLogs,
      modeOverrides: state.amortizationModeOverrides
    });
    const targets = PlanEngine.getEffectiveDayTargets(ui.selectedDate, {
      profile: state.profile,
      activePlan: state.activePlan,
      ledger: amort.ledger,
      dailyLogs: state.dailyLogs
    });
    const ledger = NutritionMath.calculateDailyLedger(ui.selectedDate, {
      profile: state.profile,
      dailyLogs: state.dailyLogs
    });
    const macros = NutritionMath.calculateMacroTargets(targets.calorieTarget, state.profile);
    return { todayStr, amort, targets, ledger, macros };
  }

  function openExerciseDemoModal(exerciseId, opts) {
    const ex = StrengthLibrary.EXERCISE_BY_ID[exerciseId];
    if (!ex) return;
    const fromLive = Boolean(opts && opts.fromLive);
    const spec = ExerciseDemos ? ExerciseDemos.getSpec(exerciseId) : null;
    const hasPhotos = Boolean(ExerciseDemos && ExerciseDemos.hasRealPhotos(exerciseId));
    let demoMode = hasPhotos ? 'photo' : 'anatomy'; // photo | anatomy
    let paused = false;
    let slow = false;

    const primaryLabels = (ex.primaryMuscles || []).map((m) => (StrengthLibrary.MUSCLE_GROUPS[m] && StrengthLibrary.MUSCLE_GROUPS[m].label) || m);
    const secondaryLabels = (ex.secondaryMuscles || []).map((m) => (StrengthLibrary.MUSCLE_GROUPS[m] && StrengthLibrary.MUSCLE_GROUPS[m].label) || m);
    const isSel = ui.selectedStrengthExercises.some((x) => x.exerciseId === ex.id);
    const recText = ex.recordType === 'duration_sec'
      ? `推荐 ${ex.defaultSets} 组 × ${ex.defaultDurationSec} 秒`
      : (ex.recordType === 'reps_only'
        ? `推荐 ${ex.defaultSets} 组 × ${ex.defaultReps} 次（无器械徒手）`
        : `推荐 ${ex.defaultSets} 组 × ${ex.defaultReps} 次 · 参考重量 ${ex.defaultWeightKg} kg`);
    const steps = (spec && Array.isArray(spec.steps) && spec.steps.length > 0) ? spec.steps : [ex.cue];

    openModal(`
      <div class="card-header" style="margin-bottom:4px;">
        <div>
          <div class="card-title">${esc(ex.name)}</div>
          <div class="card-kicker" style="margin-top:2px;">${recText}</div>
        </div>
        <span class="badge ${ex.equipment === 'bodyweight' ? 'badge-green' : 'badge-blue'}">${ex.equipment === 'bodyweight' ? '无器械徒手' : '哑铃动作'}</span>
      </div>
      ${hasPhotos ? `
        <div class="segmented" id="demoModeSwitch">
          <button type="button" class="segmented-btn active" data-dmode="photo">📷 真人实拍动图</button>
          <button type="button" class="segmented-btn" data-dmode="anatomy">🔴 肌肉标红动图</button>
        </div>
      ` : ''}
      <div class="ex-demo-stage" id="demoStageBox">
        ${demoMode === 'photo' ? ExerciseDemos.renderPhotoDemo(ex.id) : (ExerciseDemos ? ExerciseDemos.renderLargeDemo(ex.id) : '')}
      </div>
      <div class="btn-row">
        <button id="btnDemoPauseToggle" class="btn btn-sm btn-gray" type="button">⏸ 暂停演示</button>
        <button id="btnDemoSpeedToggle" class="btn btn-sm btn-gray" type="button">🐢 0.5x 慢动作</button>
      </div>
      ${spec && spec.tempo ? `<div class="ex-demo-tempo">⏱ 动作节奏：${esc(spec.tempo)}</div>` : ''}
      <div style="background:var(--card-subtle); border-radius:14px; padding:11px 12px;">
        <div style="font-size:12px; font-weight:700; color:var(--text);">标准动作步骤</div>
        <div class="ex-step-list">
          ${steps.map((st, idx) => `<div class="ex-step-item"><strong style="color:var(--text);">${idx + 1}.</strong> ${esc(st)}</div>`).join('')}
        </div>
        <div class="chip-wrap" style="margin-top:9px;">
          ${primaryLabels.map((l) => `<span class="badge badge-coral">主练 · ${esc(l)}</span>`).join('')}
          ${secondaryLabels.map((l) => `<span class="badge badge-gray">协同 · ${esc(l)}</span>`).join('')}
        </div>
      </div>
      <div class="btn-row">
        ${!fromLive ? `<button id="btnDemoSelectEx" class="btn ${isSel ? 'btn-gray' : 'btn-green'}" type="button">${isSel ? '✓ 已加入（点击移除）' : '+ 加入本次训练'}</button>` : ''}
        <button id="btnDemoClose" class="btn btn-blue" type="button">${fromLive ? '返回继续训练' : '知道了'}</button>
      </div>
    `);

    const applyPlaybackState = () => {
      const target = els.modalSheet.querySelector('.ex-photo-player, svg.ex-demo-svg');
      if (!target) return;
      target.setAttribute('data-paused', paused ? '1' : '0');
      target.setAttribute('data-speed', slow ? '0.5' : '1');
    };

    const modeSwitch = document.getElementById('demoModeSwitch');
    const stageBox = document.getElementById('demoStageBox');
    if (modeSwitch && stageBox) {
      modeSwitch.onclick = (e) => {
        const b = e.target.closest('[data-dmode]');
        if (!b || b.dataset.dmode === demoMode) return;
        demoMode = b.dataset.dmode;
        modeSwitch.querySelectorAll('.segmented-btn').forEach((btn) => btn.classList.toggle('active', btn === b));
        stageBox.innerHTML = demoMode === 'photo'
          ? ExerciseDemos.renderPhotoDemo(ex.id)
          : ExerciseDemos.renderLargeDemo(ex.id);
        applyPlaybackState();
        ExerciseDemos.startAnimationLoop();
      };
    }

    const pauseBtn = document.getElementById('btnDemoPauseToggle');
    const speedBtn = document.getElementById('btnDemoSpeedToggle');
    if (pauseBtn) {
      pauseBtn.onclick = () => {
        paused = !paused;
        applyPlaybackState();
        pauseBtn.textContent = paused ? '▶ 继续播放' : '⏸ 暂停演示';
      };
    }
    if (speedBtn) {
      speedBtn.onclick = () => {
        slow = !slow;
        applyPlaybackState();
        speedBtn.textContent = slow ? '⚡ 恢复 1x 常速' : '🐢 0.5x 慢动作';
      };
    }
    const selBtn = document.getElementById('btnDemoSelectEx');
    if (selBtn) {
      selBtn.onclick = () => {
        const idx = ui.selectedStrengthExercises.findIndex((x) => x.exerciseId === ex.id);
        if (idx >= 0) {
          ui.selectedStrengthExercises.splice(idx, 1);
          showToast(`已移出「${ex.name}」`);
        } else {
          ui.selectedStrengthExercises.push({
            exerciseId: ex.id,
            sets: ex.defaultSets || 3,
            reps: ex.defaultReps || 12,
            weightKg: ex.defaultWeightKg || 0,
            durationSec: ex.defaultDurationSec || 0
          });
          showToast(`已加入「${ex.name}」`);
        }
        closeModal();
        render();
      };
    }
    const closeBtn = document.getElementById('btnDemoClose');
    if (closeBtn) closeBtn.onclick = closeModal;
  }

  function openModal(html) {
    els.modalSheet.innerHTML = `<div class="modal-handle"></div>${html}`;
    els.modalOverlay.classList.remove('hidden');
    if (ExerciseDemos) ExerciseDemos.startAnimationLoop();
  }

  function closeModal() {
    els.modalOverlay.classList.add('hidden');
    els.modalSheet.innerHTML = '';
  }

  els.modalOverlay.addEventListener('click', (e) => {
    if (e.target === els.modalOverlay) closeModal();
  });

  // ============================================================================
  // ONBOARDING (CLEAN SLATE - ALL OPTIONS START FROM SCRATCH)
  // ============================================================================
  function renderOnboarding() {
    els.dock.classList.add('hidden');
    const equipOptions = [
      { id: 'outdoor_run', label: '户外跑步' },
      { id: 'stairmaster', label: '爬楼机' },
      { id: 'treadmill_run', label: '跑步机跑步' },
      { id: 'treadmill_incline', label: '跑步机爬坡' },
      { id: 'strength_training', label: '力量训练 (哑铃/徒手)' },
      { id: 'swimming', label: '游泳' },
      { id: 'hiking', label: '爬山徒步' },
      { id: 'cycling', label: '骑行' }
    ];

    els.main.innerHTML = `
      <div style="padding-top: 8px; display:flex; flex-direction:column; gap:14px;">
        <div style="padding: 4px;">
          <div class="badge badge-green" style="margin-bottom:8px;">个人专属 · 从零开始定制</div>
          <h1 class="page-title" style="font-size:28px;">定制减肥计划</h1>
          <p style="font-size:13.5px; color:var(--text-secondary); margin:6px 0 0; line-height:1.5;">
            请先填写你的真实身体参数、目标周期与可用运动项目，所有记录与计划将完全从头为你定制。
          </p>
        </div>

        <div class="card" style="display:flex; flex-direction:column; gap:12px;">
          <div class="card-title">建立我的专属档案</div>
          <div class="grid-2">
            <div class="field">
              <label>性别 *</label>
              <select id="obGender" class="select">
                <option value="" selected>请选择</option>
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </div>
            <div class="field">
              <label>年龄 *</label>
              <input id="obAge" class="input" type="number" placeholder="如 28" min="14" max="85" value="" />
            </div>
          </div>
          <div class="grid-3">
            <div class="field">
              <label>身高 (cm) *</label>
              <input id="obHeight" class="input" type="number" placeholder="如 175" value="" />
            </div>
            <div class="field">
              <label>当前体重 (kg) *</label>
              <input id="obWeight" class="input" type="number" step="0.1" placeholder="如 72.0" value="" />
            </div>
            <div class="field">
              <label>目标体重 (kg) *</label>
              <input id="obTarget" class="input" type="number" step="0.1" placeholder="如 65.0" value="" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>当前体脂率 %（选填）</label>
              <input id="obBodyFat" class="input" type="number" step="0.1" placeholder="如 22.5" value="" />
            </div>
            <div class="field">
              <label>目标体脂率 %（选填）</label>
              <input id="obTargetBodyFat" class="input" type="number" step="0.1" placeholder="如 16.0" value="" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>起始日期 *</label>
              <input id="obStartDate" class="input" type="date" value="" />
            </div>
            <div class="field">
              <label>目标结束日期 *</label>
              <input id="obEndDate" class="input" type="date" value="" />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>每日运动时间 (分钟) *</label>
              <input id="obMinutes" class="input" type="number" placeholder="如 30" min="15" max="120" value="" />
            </div>
            <div class="field">
              <label>日常活动量</label>
              <select id="obNeat" class="select">
                <option value="1.2" selected>久坐办公 (1.2)</option>
                <option value="1.35">轻度走动 (1.35)</option>
                <option value="1.5">较多体力活动 (1.5)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>日常可用运动项目（请至少勾选 1 项）*</label>
            <div class="chip-wrap" id="obEquipChips">
              ${equipOptions.map((o) => `
                <button type="button" class="chip" data-eq="${o.id}">${o.label}</button>
              `).join('')}
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>饮食做法偏好</label>
              <select id="obCookStyle" class="select">
                <option value="home_quick" selected>家常快手 (15分钟)</option>
                <option value="meal_prep">集中备餐</option>
                <option value="takeout_light">免开火 / 外卖搭配</option>
              </select>
            </div>
            <div class="field">
              <label>忌口食材（选填）</label>
              <input id="obDislikes" class="input" placeholder="如 香菜,海鲜" value="" />
            </div>
          </div>
          <div class="field">
            <label>DeepSeek API Key（选填，稍后也可在设置填写）</label>
            <input id="obApiKey" class="input" type="password" placeholder="sk-..." value="${esc(state.aiSettings.apiKey)}" />
          </div>
          <button id="btnStartPersonal" class="btn btn-green btn-full" type="button">完成建档，开启专属减脂计划</button>
        </div>
      </div>
    `;

    const selectedEq = new Set();
    document.getElementById('obEquipChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-eq]');
      if (!btn) return;
      const id = btn.dataset.eq;
      if (selectedEq.has(id)) {
        selectedEq.delete(id);
        btn.classList.remove('active');
      } else {
        selectedEq.add(id);
        btn.classList.add('active');
      }
    });

    document.getElementById('btnStartPersonal').onclick = () => {
      const gender = document.getElementById('obGender').value;
      const age = Number(document.getElementById('obAge').value);
      const heightCm = Number(document.getElementById('obHeight').value);
      const startWeightKg = Number(document.getElementById('obWeight').value);
      const targetWeightKg = Number(document.getElementById('obTarget').value);
      const startDate = document.getElementById('obStartDate').value;
      const targetEndDate = document.getElementById('obEndDate').value;
      const dailyWorkoutMinutes = Number(document.getElementById('obMinutes').value);

      if (!gender) { showToast('请先选择性别'); return; }
      if (!age || age < 14 || age > 85) { showToast('请填写有效年龄（14~85）'); return; }
      if (!heightCm || heightCm < 120 || heightCm > 230) { showToast('请填写有效身高（cm）'); return; }
      if (!startWeightKg || startWeightKg < 30 || startWeightKg > 250) { showToast('请填写当前体重（kg）'); return; }
      if (!targetWeightKg || targetWeightKg < 30 || targetWeightKg > 250) { showToast('请填写目标体重（kg）'); return; }
      if (!startDate || !targetEndDate) { showToast('请选择计划起始日期和结束日期'); return; }
      if (targetEndDate <= startDate) { showToast('结束日期必须晚于起始日期'); return; }
      if (!dailyWorkoutMinutes || dailyWorkoutMinutes < 15 || dailyWorkoutMinutes > 180) { showToast('请填写每日运动时间（15~180 分钟）'); return; }
      if (selectedEq.size === 0) { showToast('请至少勾选 1 项可用运动项目'); return; }

      state.profile.gender = gender;
      state.profile.age = age;
      state.profile.heightCm = heightCm;
      state.profile.startWeightKg = Number(startWeightKg.toFixed(1));
      state.profile.targetWeightKg = Number(targetWeightKg.toFixed(1));
      const obBodyFat = parseFloat(document.getElementById('obBodyFat').value);
      const obTargetBodyFat = parseFloat(document.getElementById('obTargetBodyFat').value);
      state.profile.startBodyFatPct = (!Number.isNaN(obBodyFat) && obBodyFat > 3 && obBodyFat < 70) ? Number(obBodyFat.toFixed(1)) : null;
      state.profile.targetBodyFatPct = (!Number.isNaN(obTargetBodyFat) && obTargetBodyFat > 3 && obTargetBodyFat < 70) ? Number(obTargetBodyFat.toFixed(1)) : null;
      state.profile.dailyWorkoutMinutes = dailyWorkoutMinutes;
      state.profile.neatFactor = Number(document.getElementById('obNeat').value) || 1.2;
      state.profile.equipment = Array.from(selectedEq);
      state.profile.startDate = startDate;
      state.profile.targetEndDate = targetEndDate;
      state.profile.dietPreferences = {
        cookingStyle: document.getElementById('obCookStyle').value,
        dislikes: document.getElementById('obDislikes').value.trim(),
        mealsPerDay: 3
      };
      state.aiSettings.apiKey = document.getElementById('obApiKey').value.trim();
      state.onboarded = true;
      state.activePlan = PlanEngine.generateLocalLongTermPlan(state.profile, startDate);
      state.dailyLogs = {};
      state.mealPlans = {};
      state.quickMeals = [];
      state.strengthRoutines = [];
      state.planAdjustments = [
        { date: startDate, source: 'local', title: '初始个人档案建档完成', summary: state.activePlan.reviewSummary }
      ];
      const todayEntry = ensureDayLog(Storage.todayIso());
      todayEntry.weightKg = state.profile.startWeightKg;
      if (state.profile.startBodyFatPct != null) todayEntry.bodyFatPct = state.profile.startBodyFatPct;
      ui.selectedDate = Storage.todayIso();
      ui.selectedPlanDate = Storage.todayIso();
      ui.calendarMonth = Storage.todayIso().slice(0, 7);
      ui.calendarSelectedDate = Storage.todayIso();
      persist();
      showToast('建档成功！已为你开启专属减脂计划');
      render();
    };
  }

  // ============================================================================
  // TAB 1: TODAY
  // ============================================================================
  function renderTodayTab(ctx) {
    const { todayStr, amort, targets, ledger, macros } = ctx;
    const dayLog = ensureDayLog(ui.selectedDate);
    const phase = targets.phaseStatus || PlanEngine.getPlanPhaseStatus(ui.selectedDate, state.profile, state.activePlan);
    const firstDaySched = (state.activePlan && state.activePlan.weeklySchedule && state.activePlan.weeklySchedule[0])
      || PlanEngine.buildWorkoutTemplate('treadmill_incline', state.profile.dailyWorkoutMinutes || 30, targets.weightKg, 1);
    const sched = targets.scheduledWorkout || firstDaySched;
    const todayCompletedWorkouts = (dayLog.workouts || []).filter((w) => w.completed !== false);
    const workoutDone = todayCompletedWorkouts.length > 0;
    const todayMealPlan = state.mealPlans && state.mealPlans[ui.selectedDate];

    const pPct = Math.min(100, Math.round((ledger.proteinG / Math.max(1, macros.proteinG)) * 100));
    const cPct = Math.min(100, Math.round((ledger.carbsG / Math.max(1, macros.carbsG)) * 100));
    const fPct = Math.min(100, Math.round((ledger.fatG / Math.max(1, macros.fatG)) * 100));

    const headerKicker = phase.status === 'before_start'
      ? `距计划开始还有 ${phase.daysUntilStart} 天（起始日 ${phase.startDate}）`
      : (phase.status === 'after_end'
        ? `本期减脂周期已结束（${phase.endDate}）· 定制减肥计划`
        : `减脂第 ${phase.planDayNumber} 天 · 定制减肥计划`);
    const activeAdj = phase.status === 'before_start' ? null : amort.todayAdjustment;
    const adjMode = activeAdj ? activeAdj.mode : 'spread';

    const sportIconMap = {
      outdoor_run: '🏃', treadmill_run: '🏃', treadmill_incline: '⛰️',
      stairmaster: '🪜', strength_training: '🏋️', swimming: '🏊',
      hiking: '🥾', walking: '🚶', cycling: '🚴'
    };

    els.main.innerHTML = `
      <div class="top-bar">
        <div>
          <div class="page-kicker">${headerKicker}</div>
          <h1 class="page-title">今日概览</h1>
        </div>
        <div class="top-actions">
          <button id="btnAiStatus" class="status-pill ${hasAiKey() ? 'ai-ready' : 'local-mode'}" type="button">
            <span>${hasAiKey() ? '✦ ' + aiBrandLabel() : '● 本地模式'}</span>
          </button>
          <button id="btnOpenSettings" class="icon-circle-btn" type="button" title="设置" aria-label="设置">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>
          </button>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div class="date-stepper">
          <button id="btnPrevDay" class="date-step-btn" type="button">‹</button>
          <span class="date-label">${formatFriendlyDate(ui.selectedDate)}${ui.selectedDate === todayStr ? ' · 今天' : ''}</span>
          <button id="btnNextDay" class="date-step-btn" type="button">›</button>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <button id="btnOpenTodayCalendar" class="btn btn-sm btn-white btn-pill" type="button">📅 月历</button>
          ${ui.selectedDate !== todayStr ? '<button id="btnJumpToday" class="btn btn-sm btn-gray btn-pill" type="button">今天</button>' : ''}
        </div>
      </div>

      <!-- Hero Apple Health Dual Ring Card -->
      <section class="card">
        <div class="hero-ring-row">
          ${Charts.renderDualRingSvg({
            intakeKcal: ledger.intakeKcal,
            budgetKcal: targets.calorieTarget,
            burnKcal: ledger.exerciseBurnKcal,
            burnGoalKcal: targets.burnTarget
          })}
          <div class="hero-stats">
            <div class="stat-row">
              <span class="stat-k">今日饮食预算</span>
              <span class="stat-v">${targets.calorieTarget} kcal</span>
            </div>
            <div class="stat-row">
              <span class="stat-k">已摄入饮食</span>
              <span class="stat-v green">${ledger.intakeKcal} kcal</span>
            </div>
            <div class="stat-row">
              <span class="stat-k">运动消耗 / 目标</span>
              <span class="stat-v coral">${ledger.exerciseBurnKcal} / ${targets.burnTarget}</span>
            </div>
            <div class="stat-row">
              <span class="stat-k">当前净热量缺口</span>
              <span class="stat-v blue">${ledger.netDeficit >= 0 ? '-' + ledger.netDeficit : '+' + Math.abs(ledger.netDeficit)} kcal</span>
            </div>
          </div>
        </div>
        <div class="macros-grid">
          <div>
            <div class="macro-head"><span>蛋白质</span><span>${ledger.proteinG}/${macros.proteinG}g</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${pPct}%; background:var(--green);"></div></div>
          </div>
          <div>
            <div class="macro-head"><span>碳水</span><span>${ledger.carbsG}/${macros.carbsG}g</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${cPct}%; background:var(--blue);"></div></div>
          </div>
          <div>
            <div class="macro-head"><span>脂肪</span><span>${ledger.fatG}/${macros.fatG}g</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${fPct}%; background:var(--amber);"></div></div>
          </div>
        </div>
      </section>

      <!-- AI Dynamic Elastic Adjustment Card (shown when active deviation exists) -->
      ${activeAdj ? `
        <section class="card-ai">
          <div class="card-header" style="margin-bottom:6px;">
            <span style="font-size:13px; font-weight:700; color:var(--blue);">✦ AI 动态弹性纠偏</span>
            <span class="badge badge-blue">${esc(activeAdj.originDate.slice(5))} · ${esc(activeAdj.reason)}</span>
          </div>
          <div style="font-size:12.5px; line-height:1.5; color:var(--text); margin-bottom:10px;">
            ${adjMode === 'spread'
              ? `已启用<strong>弹性分摊</strong>：将偏差平滑消化至未来 ${Object.keys(activeAdj.allocations).length} 天（今日预算微调 ${targets.calorieDelta} kcal，保持 ${targets.baseWorkoutDurationMin} 分钟轻松可执行${targets.safetyClamped ? '，已触发安全代谢底线保护' : ''}）。`
              : `已启用<strong>今晚温和补救</strong>：在常规时长基础上温和加练 <strong>+${targets.extraWorkoutMin} 分钟</strong>（总计 ${targets.workoutDurationMin} 分钟，不硬扛不过载），剩余偏差自动平滑到明后两天。`
            }
          </div>
          <div class="btn-row">
            <button id="btnAdjSpread" class="btn btn-sm ${adjMode === 'spread' ? 'btn-blue' : 'btn-white'}" type="button">3~5天弹性分摊</button>
            <button id="btnAdjToday" class="btn btn-sm ${adjMode === 'hybrid_today' ? 'btn-blue' : 'btn-white'}" type="button">今晚温和加练</button>
          </div>
        </section>
      ` : ''}

      <!-- Daily 30-Min Structured Workout & Coaching Card -->
      <section class="card">
        ${phase.status === 'before_start' ? `
          <div class="card-header">
            <span class="card-kicker">运动计划尚未开始</span>
            <span class="badge badge-blue">倒计时 ${phase.daysUntilStart} 天</span>
          </div>
          <div style="font-size:14.5px; font-weight:700; margin-bottom:4px;">计划将于 ${esc(phase.startDate)}（${formatFriendlyDate(phase.startDate)}）正式开始</div>
          <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.5; margin-bottom:10px;">
            起始日第 1 天预告：<strong>${esc(firstDaySched.title)}</strong>（${firstDaySched.durationMin} 分钟 · 约 ${firstDaySched.estBurnKcal} kcal）。未到起始日前不会计入漏练欠账。
          </div>
          <div class="btn-grid-2">
            <button id="btnJumpStartDay" class="btn btn-sm btn-blue" type="button">查看起始日计划 ›</button>
            <button id="btnOpenCoaching" class="btn btn-sm btn-gray" type="button">预览首日指导</button>
            <button id="btnTodayGo" class="btn btn-sm btn-green" type="button">▶ 提前热身开练</button>
            <button id="btnTodayGarmin" class="btn btn-sm btn-white" type="button">⌚ 佳明导入</button>
          </div>
        ` : phase.status === 'after_end' ? `
          <div class="card-header">
            <span class="card-kicker">本期减脂计划已完成</span>
            <span class="badge badge-green">已达结束日 ✓</span>
          </div>
          <div style="font-size:13px; color:var(--text-secondary); line-height:1.5; margin-bottom:10px;">
            你的计划周期已于 ${esc(phase.endDate)} 结束，可在右上角「设置」中设定新的起止日期开启下一阶段，或继续自由运动打卡。
          </div>
          <div class="btn-row">
            <button id="btnTodayGo" class="btn btn-sm btn-green" type="button">▶ 自由开练</button>
            <button id="btnTodayCheckin" class="btn btn-sm btn-blue" type="button">手动打卡</button>
          </div>
        ` : `
          <div class="card-header">
            <span class="card-kicker">今日自动运动处方与训练建议（第 ${phase.planDayNumber} 天）</span>
            <span class="badge ${workoutDone ? 'badge-green' : 'badge-coral'}">${workoutDone ? '今日已打卡 ✓' : `${targets.workoutDurationMin} 分钟`}</span>
          </div>
          <div class="workout-summary-row">
            <div class="sport-icon-box">${sportIconMap[sched.activityType] || '🏃'}</div>
            <div style="flex:1; min-width:0;">
              <div style="font-size:15.5px; font-weight:700;">${esc(sched.title)}</div>
              <div style="font-size:12px; color:var(--text-secondary); margin-top:2px;">${esc(sched.intensityDetail)} · 约 ${targets.burnTarget} kcal</div>
            </div>
          </div>
          <div class="coach-note">
            <strong style="color:var(--text);">教练排课理由：</strong>${esc(sched.coachReason)}
          </div>
          <div class="btn-grid-2" style="margin-top:11px;">
            <button id="btnOpenCoaching" class="btn btn-sm btn-gray" type="button">展开30分指导</button>
            <button id="btnTodayGo" class="btn btn-sm btn-green" type="button">▶ GO 计时开练</button>
            <button id="btnTodayGarmin" class="btn btn-sm btn-white" type="button">⌚ 佳明导入</button>
            <button id="btnTodayCheckin" class="btn btn-sm btn-blue" type="button">${workoutDone ? '再记一条' : '直接打卡'}</button>
          </div>
        `}
      </section>

      <!-- Today AI Meal Suggestion Quick Card -->
      <section class="card">
        <div class="card-header">
          <span class="card-kicker">今日 AI 餐食食谱建议</span>
          <button id="btnGoMealPlan" class="btn btn-sm btn-gray btn-pill" type="button">查看1~7天食谱 ›</button>
        </div>
        ${todayMealPlan ? `
          <div class="list-stack">
            ${todayMealPlan.meals.map((m, idx) => {
              const ml = { breakfast: '早', lunch: '午', dinner: '晚', snack: '加' }[m.mealType] || '餐';
              return `
                <div class="list-item">
                  <div class="list-item-main">
                    <div class="list-item-title"><span class="badge badge-green" style="margin-right:6px;">${ml}</span>${esc(m.recipeName)}</div>
                    <div class="list-item-sub">${m.totalKcal} kcal · 蛋白 ${m.proteinG}g · 约 ${m.prepTimeMin} 分钟</div>
                  </div>
                  <button class="btn btn-sm btn-blue" data-quick-eat="${idx}" type="button">按此入账</button>
                </div>
              `;
            }).join('')}
          </div>
        ` : `
          <div style="font-size:13px; color:var(--text-secondary);">尚未生成今日食谱，点击右上角进入「AI 食谱规划」可提前生成最多 7 天菜谱与买菜清单。</div>
        `}
      </section>

      <!-- Quick Morning Weight, Body Fat & Water Card -->
      <section class="card">
        <div class="card-header" style="margin-bottom:8px;">
          <span class="card-kicker">晨起体重 &amp; 体脂率快速记录</span>
          ${ledger.leanMassKg != null ? `<span class="badge badge-amber">瘦体重 ${ledger.leanMassKg}kg · 脂肪 ${ledger.fatMassKg}kg</span>` : `<span class="badge badge-gray">饮水 ${dayLog.waterMl || 0} ml</span>`}
        </div>
        <div class="grid-2" style="margin-bottom:10px;">
          <div class="field">
            <label>今日体重 (kg)</label>
            <input id="quickWeightInput" class="input" style="padding:8px 10px;" type="number" step="0.1" placeholder="${ledger.weightKg}" value="${dayLog.weightKg != null ? dayLog.weightKg : ''}" />
          </div>
          <div class="field">
            <label>今日体脂率 (%)</label>
            <input id="quickBodyFatInput" class="input" style="padding:8px 10px;" type="number" step="0.1" placeholder="如 21.5" value="${dayLog.bodyFatPct != null ? dayLog.bodyFatPct : ''}" />
          </div>
        </div>
        <div class="btn-row">
          <button id="btnSaveWeight" class="btn btn-sm btn-green" type="button">保存体重 / 体脂</button>
          <button id="btnAddWater" class="btn btn-sm btn-blue" type="button">💧 喝水 +250ml (${dayLog.waterMl || 0}ml)</button>
        </div>
      </section>
    `;

    document.getElementById('btnAiStatus').onclick = openSettingsModal;
    document.getElementById('btnOpenSettings').onclick = openSettingsModal;
    document.getElementById('btnPrevDay').onclick = () => { ui.selectedDate = NutritionMath.addDays(ui.selectedDate, -1); render(); };
    document.getElementById('btnNextDay').onclick = () => { ui.selectedDate = NutritionMath.addDays(ui.selectedDate, 1); render(); };
    document.getElementById('btnOpenTodayCalendar').onclick = () => {
      ui.calendarMonth = ui.selectedDate.slice(0, 7);
      ui.calendarSelectedDate = ui.selectedDate;
      openCalendarModal();
    };
    const jumpToday = document.getElementById('btnJumpToday');
    if (jumpToday) jumpToday.onclick = () => { ui.selectedDate = todayStr; render(); };

    if (activeAdj) {
      document.getElementById('btnAdjSpread').onclick = () => {
        state.amortizationModeOverrides[activeAdj.originDate] = 'spread';
        persist();
        showToast('已切换为 3~5 天弹性分摊');
        render();
      };
      document.getElementById('btnAdjToday').onclick = () => {
        state.amortizationModeOverrides[activeAdj.originDate] = 'hybrid_today';
        persist();
        showToast('已切换为今晚温和加练 + 剩余分摊');
        render();
      };
    }

    const jumpStartBtn = document.getElementById('btnJumpStartDay');
    if (jumpStartBtn) jumpStartBtn.onclick = () => { ui.selectedDate = phase.startDate; render(); };
    const openCoachBtn = document.getElementById('btnOpenCoaching');
    if (openCoachBtn) openCoachBtn.onclick = () => openWorkoutCoachingModal(sched, targets);
    const goBtn = document.getElementById('btnTodayGo');
    if (goBtn) goBtn.onclick = () => startLiveWorkoutFromType(sched.activityType, targets.workoutDurationMin || state.profile.dailyWorkoutMinutes || 30);
    const garminBtn = document.getElementById('btnTodayGarmin');
    if (garminBtn) garminBtn.onclick = () => openGarminImportModal();
    const checkinBtn = document.getElementById('btnTodayCheckin');
    if (checkinBtn) checkinBtn.onclick = () => openManualWorkoutCheckinModal(sched, targets);

    document.getElementById('btnGoMealPlan').onclick = () => {
      ui.activeTab = 'diet';
      ui.dietSubTab = 'plan';
      ui.selectedPlanDate = ui.selectedDate;
      render();
    };

    els.main.querySelectorAll('[data-quick-eat]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.quickEat);
        if (todayMealPlan && todayMealPlan.meals[idx]) {
          logMealFromRecipe(todayMealPlan.meals[idx], ui.selectedDate, 1.0);
        }
      };
    });

    document.getElementById('btnSaveWeight').onclick = () => {
      const wRaw = document.getElementById('quickWeightInput').value.trim();
      const bfRaw = document.getElementById('quickBodyFatInput').value.trim();
      const log = ensureDayLog(ui.selectedDate);
      const savedParts = [];

      if (wRaw !== '') {
        const wVal = parseFloat(wRaw);
        if (Number.isNaN(wVal) || wVal < 30 || wVal > 250) {
          showToast('请输入有效体重（30~250 kg）');
          return;
        }
        log.weightKg = Number(wVal.toFixed(1));
        savedParts.push(`体重 ${log.weightKg} kg`);
      }
      if (bfRaw !== '') {
        const bfVal = parseFloat(bfRaw);
        if (Number.isNaN(bfVal) || bfVal < 3 || bfVal > 70) {
          showToast('请输入有效体脂率（3~70%）');
          return;
        }
        log.bodyFatPct = Number(bfVal.toFixed(1));
        savedParts.push(`体脂率 ${log.bodyFatPct}%`);
      }
      if (savedParts.length === 0) {
        showToast('请至少填写体重或体脂率中的一项');
        return;
      }
      persist();
      showToast(`已记录 ${savedParts.join(' · ')}`);
      render();
    };

    document.getElementById('btnAddWater').onclick = () => {
      const log = ensureDayLog(ui.selectedDate);
      log.waterMl = (log.waterMl || 0) + 250;
      persist();
      render();
    };
  }

  // ============================================================================
  // TAB 2: DIET (TODAY LOG + 1~7 DAY AI MEAL PLANNER)
  // ============================================================================
  function renderDietTab(ctx) {
    const { targets, ledger, macros } = ctx;
    const dayLog = ensureDayLog(ui.selectedDate);

    els.main.innerHTML = `
      <div class="top-bar">
        <div>
          <div class="page-kicker">${formatFriendlyDate(ui.selectedDate)} · 预算 ${targets.calorieTarget} kcal</div>
          <h1 class="page-title">饮食与食谱</h1>
        </div>
        <button id="btnDietSettings" class="icon-circle-btn" type="button" title="设置">⚙</button>
      </div>

      <div class="segmented">
        <button id="segDietLog" class="segmented-btn ${ui.dietSubTab === 'log' ? 'active' : ''}" type="button">今日饮食记录</button>
        <button id="segDietPlan" class="segmented-btn ${ui.dietSubTab === 'plan' ? 'active' : ''}" type="button">AI 食谱规划 (1~7天)</button>
      </div>

      <div id="dietSubContainer" style="display:flex; flex-direction:column; gap:12px;"></div>
    `;

    document.getElementById('btnDietSettings').onclick = openSettingsModal;
    document.getElementById('segDietLog').onclick = () => { ui.dietSubTab = 'log'; render(); };
    document.getElementById('segDietPlan').onclick = () => { ui.dietSubTab = 'plan'; render(); };

    const container = document.getElementById('dietSubContainer');
    if (ui.dietSubTab === 'log') {
      renderDietLogSubView(container, dayLog, ledger, targets, macros);
    } else {
      renderDietPlanSubView(container, targets);
    }
  }

  function renderDietLogSubView(container, dayLog, ledger, targets, macros) {
    const mealGroups = [
      { id: 'breakfast', label: '早餐', icon: '🌅' },
      { id: 'lunch', label: '午餐', icon: '☀️' },
      { id: 'dinner', label: '晚餐', icon: '🌙' },
      { id: 'snack', label: '加餐 / 零食', icon: '🍎' }
    ];

    container.innerHTML = `
      <div class="card">
        <div class="card-header" style="margin-bottom:8px;">
          <span class="card-kicker">快速记一餐</span>
          <span class="badge badge-green">已摄入 ${ledger.intakeKcal} / ${targets.calorieTarget} kcal</span>
        </div>
        <div class="btn-grid-2">
          <button id="btnLogPhoto" class="btn btn-sm btn-blue" type="button">📷 拍照识餐</button>
          <button id="btnLogText" class="btn btn-sm btn-green" type="button">💬 文字/语音</button>
          <button id="btnLogQuick" class="btn btn-sm btn-gray" type="button">⚡ 快捷餐</button>
          <button id="btnLogManual" class="btn btn-sm btn-white" type="button">✎ 手动记</button>
        </div>
        <div style="font-size:12px; color:var(--text-secondary); margin-top:10px; display:flex; justify-content:space-between;">
          <span>蛋白 ${ledger.proteinG}/${macros.proteinG}g</span>
          <span>碳水 ${ledger.carbsG}/${macros.carbsG}g</span>
          <span>脂肪 ${ledger.fatG}/${macros.fatG}g</span>
        </div>
      </div>

      ${mealGroups.map((g) => {
        const list = (dayLog.meals || []).filter((m) => (m.mealType || 'lunch') === g.id);
        const subKcal = list.reduce((s, m) => s + (m.totalKcal || 0), 0);
        return `
          <section class="card">
            <div class="card-header">
              <span class="card-title" style="font-size:15px;">${g.icon} ${g.label}</span>
              <span class="badge badge-gray">${subKcal} kcal</span>
            </div>
            ${list.length === 0 ? `<div style="font-size:12.5px; color:var(--text-tertiary);">暂未记录${g.label}</div>` : `
              <div class="list-stack">
                ${list.map((m) => `
                  <div class="list-item">
                    ${m.photoId && ui.photoCache[m.photoId] ? `<img class="meal-thumb" src="${ui.photoCache[m.photoId]}" alt="" />` : ''}
                    <div class="list-item-main">
                      <div class="list-item-title">${esc(m.inputText || (m.items && m.items[0] && m.items[0].name) || '餐食记录')}</div>
                      <div class="list-item-sub">${m.totalKcal} kcal · 蛋白 ${m.proteinG}g / 碳水 ${m.carbsG}g / 脂肪 ${m.fatG}g</div>
                    </div>
                    <button class="btn btn-sm btn-gray" data-del-meal="${esc(m.id)}" type="button">删除</button>
                  </div>
                `).join('')}
              </div>
            `}
          </section>
        `;
      }).join('')}
    `;

    // Hydrate IndexedDB thumbnails asynchronously if needed
    (dayLog.meals || []).forEach((m) => {
      if (m.photoId && !ui.photoCache[m.photoId]) {
        MediaDB.getPhotoThumbnail(m.photoId).then((url) => {
          if (url) { ui.photoCache[m.photoId] = url; render(); }
        });
      }
    });

    document.getElementById('btnLogPhoto').onclick = () => openMealAiModal('photo');
    document.getElementById('btnLogText').onclick = () => openMealAiModal('text');
    document.getElementById('btnLogQuick').onclick = () => openQuickMealsModal();
    document.getElementById('btnLogManual').onclick = () => openManualMealModal();

    container.querySelectorAll('[data-del-meal]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.delMeal;
        dayLog.meals = (dayLog.meals || []).filter((m) => m.id !== id);
        persist();
        showToast('已删除该条饮食记录，弹性分摊已自动重算');
        render();
      };
    });
  }

  function renderDietPlanSubView(container, targets) {
    const today = Storage.todayIso();
    const planStartBase = (state.profile.startDate && state.profile.startDate > today) ? state.profile.startDate : today;
    const dates7 = [];
    for (let i = 0; i < ui.mealPlanDays; i++) {
      dates7.push(NutritionMath.addDays(planStartBase, i));
    }
    if (!dates7.includes(ui.selectedPlanDate)) {
      ui.selectedPlanDate = dates7[0];
    }
    const dayPlan = state.mealPlans && state.mealPlans[ui.selectedPlanDate];
    const prefs = state.profile.dietPreferences || {};

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <span class="card-kicker">提前规划周期（从 ${planStartBase} 起，最多 7 天）</span>
          <span class="badge ${dayPlan && dayPlan.source === 'gemini' ? 'badge-blue' : 'badge-green'}">${dayPlan && dayPlan.source === 'gemini' ? '✦ AI 定制' : '精准配比方案'}</span>
        </div>
        <div class="chip-wrap" style="margin-bottom:10px;">
          ${[1, 3, 7].map((n) => `
            <button type="button" class="chip ${ui.mealPlanDays === n ? 'active' : ''}" data-plan-days="${n}">未来 ${n} 天</button>
          `).join('')}
        </div>
        <div class="grid-2" style="margin-bottom:10px;">
          <div class="field">
            <label>烹饪方式偏好</label>
            <select id="dietStyleSelect" class="select" style="padding:8px 10px; font-size:13px;">
              <option value="home_quick" ${prefs.cookingStyle === 'home_quick' ? 'selected' : ''}>家常快手 (15分钟)</option>
              <option value="meal_prep" ${prefs.cookingStyle === 'meal_prep' ? 'selected' : ''}>集中备餐 (Meal Prep)</option>
              <option value="takeout_light" ${prefs.cookingStyle === 'takeout_light' ? 'selected' : ''}>免开火 / 外卖搭配</option>
            </select>
          </div>
          <div class="field">
            <label>忌口食材</label>
            <input id="dietDislikesInput" class="input" style="padding:8px 10px; font-size:13px;" placeholder="如 肉汤,贝壳类,嘌呤高" value="${esc(prefs.dislikes || '')}" />
          </div>
        </div>
        <div class="btn-row">
          <button id="btnGenMealPlan" class="btn btn-sm btn-blue" type="button">✦ 生成 ${ui.mealPlanDays} 天食谱</button>
          <button id="btnOpenGrocery" class="btn btn-sm btn-green" type="button">买菜采购清单</button>
        </div>
        <div id="mealPlanGenStatus" class="hidden" style="margin-top:8px; font-size:12px; padding:8px 10px; border-radius:10px; background:var(--blue-soft); color:var(--blue); line-height:1.45;"></div>
      </section>

      <!-- Horizontal 1..7 Day Date Strip -->
      <div class="pill-scroll">
        ${dates7.map((d) => {
          const dt = NutritionMath.parseDateStr(d);
          const lbl = d === today ? '今天' : (d === NutritionMath.addDays(today, 1) ? '明天' : `${dt.getMonth() + 1}/${dt.getDate()}`);
          return `<button type="button" class="sport-pill ${ui.selectedPlanDate === d ? 'active' : ''}" data-plan-date="${d}">${lbl}</button>`;
        }).join('')}
      </div>

      ${dayPlan ? `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:0 4px;">
          <span style="font-size:13px; font-weight:700;">${formatFriendlyDate(ui.selectedPlanDate)} 食谱</span>
          <span class="badge badge-gray">全天合计 ${dayPlan.meals.reduce((s, m) => s + m.totalKcal, 0)} kcal</span>
        </div>
        ${dayPlan.meals.map((meal, idx) => {
          const labelMap = { breakfast: '🌅 早餐', lunch: '☀️ 午餐', dinner: '🌙 晚餐', snack: '🍎 加餐' };
          return `
            <section class="card">
              <div class="card-header" style="margin-bottom:6px;">
                <div>
                  <div class="card-kicker">${labelMap[meal.mealType] || '餐次'} · 约 ${meal.prepTimeMin} 分钟</div>
                  <div class="card-title" style="margin-top:2px;">${esc(meal.recipeName)}</div>
                </div>
                <span class="badge badge-green">${meal.totalKcal} kcal</span>
              </div>
              <div style="font-size:11.5px; color:var(--text-secondary); margin-bottom:8px;">
                蛋白 ${meal.proteinG}g · 碳水 ${meal.carbsG}g · 脂肪 ${meal.fatG}g
              </div>
              <div style="background:var(--card-subtle); border-radius:14px; padding:10px 12px; margin-bottom:10px;">
                <div style="font-size:11.5px; font-weight:700; color:var(--text-secondary); margin-bottom:4px;">食材与精确克重</div>
                ${meal.ingredients.map((ing) => `
                  <div class="ing-row">
                    <span>${esc(ing.name)}</span>
                    <span><strong>${ing.grams}g</strong> · ${ing.kcal} kcal</span>
                  </div>
                `).join('')}
              </div>
              <details class="recipe-details">
                <summary>
                  <span>查看快手做法（${(meal.steps || []).length} 步）</span>
                  <span>▾</span>
                </summary>
                ${(meal.steps || []).map((st, sIdx) => `<div class="recipe-step">${sIdx + 1}. ${esc(st)}</div>`).join('')}
                ${meal.tip ? `<div style="font-size:12px; color:var(--green-dark); margin-top:6px;">💡 ${esc(meal.tip)}</div>` : ''}
              </details>
              <div class="btn-row">
                <button class="btn btn-sm btn-gray" data-swap-meal="${idx}" type="button">↻ 换一顿</button>
                <button class="btn btn-sm btn-blue" data-eat-recipe="${idx}" type="button">✓ 按此餐打卡入账</button>
              </div>
            </section>
          `;
        }).join('')}
      ` : `
        <div class="card" style="text-align:center; padding:28px 16px;">
          <div style="font-size:14px; font-weight:600;">该日期暂未生成食谱</div>
          <div style="font-size:12.5px; color:var(--text-secondary); margin-top:4px;">点击上方「生成未来 ${ui.mealPlanDays} 天食谱」即可自动定制菜谱与精确克重。</div>
        </div>
      `}
    `;

    container.querySelectorAll('[data-plan-days]').forEach((btn) => {
      btn.onclick = () => { ui.mealPlanDays = Number(btn.dataset.planDays); render(); };
    });
    container.querySelectorAll('[data-plan-date]').forEach((btn) => {
      btn.onclick = () => { ui.selectedPlanDate = btn.dataset.planDate; render(); };
    });

    const savePrefs = () => {
      state.profile.dietPreferences = {
        ...state.profile.dietPreferences,
        cookingStyle: document.getElementById('dietStyleSelect').value,
        dislikes: document.getElementById('dietDislikesInput').value.trim()
      };
      persist();
    };
    document.getElementById('dietStyleSelect').onchange = savePrefs;
    document.getElementById('dietDislikesInput').onchange = savePrefs;

    document.getElementById('btnGenMealPlan').onclick = async () => {
      savePrefs();
      const targetByDate = {};
      const amort = PlanEngine.recomputeAmortizationLedger({
        todayStr: today,
        profile: state.profile,
        activePlan: state.activePlan,
        dailyLogs: state.dailyLogs,
        modeOverrides: state.amortizationModeOverrides
      });
      for (let i = 0; i < ui.mealPlanDays; i++) {
        const d = NutritionMath.addDays(planStartBase, i);
        const eff = PlanEngine.getEffectiveDayTargets(d, {
          profile: state.profile,
          activePlan: state.activePlan,
          ledger: amort.ledger,
          dailyLogs: state.dailyLogs
        });
        targetByDate[d] = eff.calorieTarget;
      }

      const fallbackPlans = MealPlanner.generateLocalMealPlan({
        startDateStr: planStartBase,
        daysCount: ui.mealPlanDays,
        targetKcalByDate: targetByDate,
        defaultTargetKcal: targets.calorieTarget,
        profile: state.profile
      });

      if (!hasAiKey()) {
        state.mealPlans = { ...state.mealPlans, ...fallbackPlans };
        persist();
        showToast(`已按每日精准热量预算生成 ${ui.mealPlanDays} 天食谱（配置 DeepSeek Key 可解锁 AI 定制）`);
        render();
        return;
      }

      const btn = document.getElementById('btnGenMealPlan');
      const statusEl = document.getElementById('mealPlanGenStatus');
      btn.disabled = true;
      btn.textContent = `并发生成中 (0/${ui.mealPlanDays}天)...`;
      if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.textContent = `正在分批并发请求 DeepSeek 定制 ${ui.mealPlanDays} 天食谱（已自动避开你的忌口），通常 5~10 秒完成...`;
      }
      try {
        const res = await GeminiClient.generateMealPlan({
          aiSettings: state.aiSettings,
          startDateStr: planStartBase,
          daysCount: ui.mealPlanDays,
          targetKcalByDate: targetByDate,
          profile: state.profile,
          weeklySchedule: state.activePlan ? state.activePlan.weeklySchedule : [],
          fallbackPlans,
          onProgress: ({ completedDays, totalDays }) => {
            btn.textContent = `并发生成中 (${completedDays}/${totalDays}天)...`;
            if (statusEl) statusEl.textContent = `DeepSeek 已生成 ${completedDays}/${totalDays} 天食谱，正在收尾...`;
          }
        });
        state.mealPlans = { ...state.mealPlans, ...res.plans };
        persist();
        if (res.partialFallback) {
          showToast(`已生成 ${res.totalDays} 天食谱（其中 ${res.aiSucceededDays} 天为 AI 定制，其余已用低嘌呤本地模板补齐）`, 3500);
        } else {
          showToast(`✅ DeepSeek 已为你定制 ${res.totalDays} 天专属食谱！`);
        }
      } catch (err) {
        state.mealPlans = { ...state.mealPlans, ...fallbackPlans };
        persist();
        showToast(`AI 响应超时或异常（${err.message}），已先为你生成避开忌口的本地食谱`, 4000);
      } finally {
        render();
      }
    };

    document.getElementById('btnOpenGrocery').onclick = () => openGroceryModal(dates7);

    container.querySelectorAll('[data-swap-meal]').forEach((btn) => {
      btn.onclick = async () => {
        const idx = Number(btn.dataset.swapMeal);
        const cur = dayPlan.meals[idx];
        btn.disabled = true;
        btn.textContent = '替换中...';
        try {
          let nextMeal;
          if (hasAiKey()) {
            nextMeal = await GeminiClient.swapSingleMeal({
              aiSettings: state.aiSettings,
              mealType: cur.mealType,
              targetKcal: cur.totalKcal,
              currentRecipeName: cur.recipeName,
              profile: state.profile
            });
          } else {
            nextMeal = MealPlanner.swapLocalSingleMeal({
              mealType: cur.mealType,
              targetKcal: cur.totalKcal,
              currentRecipeName: cur.recipeName,
              profile: state.profile
            });
          }
          dayPlan.meals[idx] = nextMeal;
          persist();
          showToast(`已替换为「${nextMeal.recipeName}」`);
        } catch (err) {
          dayPlan.meals[idx] = MealPlanner.swapLocalSingleMeal({
            mealType: cur.mealType,
            targetKcal: cur.totalKcal,
            currentRecipeName: cur.recipeName,
            profile: state.profile
          });
          persist();
          showToast(`AI 替换失败，已使用本地备选菜谱`);
        }
        render();
      };
    });

    container.querySelectorAll('[data-eat-recipe]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.eatRecipe);
        const meal = dayPlan.meals[idx];
        openModal(`
          <div class="card-title">按食谱打卡入账</div>
          <div style="font-size:13px; color:var(--text-secondary);">${esc(meal.recipeName)}（满份 ${meal.totalKcal} kcal）</div>
          <div class="field">
            <label>实际吃掉的比例</label>
            <div class="chip-wrap" id="eatRatioChips">
              <button type="button" class="chip" data-r="0.7">70%</button>
              <button type="button" class="chip" data-r="0.85">85%</button>
              <button type="button" class="chip active" data-r="1">100% 全部</button>
              <button type="button" class="chip" data-r="1.2">120% 加量</button>
            </div>
          </div>
          <button id="btnConfirmEatRecipe" class="btn btn-blue btn-full" type="button">确认记入 ${ui.selectedDate} 饮食</button>
        `);
        let ratio = 1;
        document.getElementById('eatRatioChips').onclick = (e) => {
          const b = e.target.closest('[data-r]');
          if (!b) return;
          ratio = Number(b.dataset.r);
          document.querySelectorAll('#eatRatioChips .chip').forEach((c) => c.classList.toggle('active', c === b));
        };
        document.getElementById('btnConfirmEatRecipe').onclick = () => {
          logMealFromRecipe(meal, ui.selectedDate, ratio);
          closeModal();
        };
      };
    });
  }

  function logMealFromRecipe(meal, dateStr, ratio) {
    const r = Number(ratio) || 1;
    const items = (meal.ingredients || []).map((i) => ({
      name: i.name,
      grams: Math.round(i.grams * r),
      kcal: Math.round(i.kcal * r),
      proteinG: Math.round(i.proteinG * r),
      carbsG: Math.round(i.carbsG * r),
      fatG: Math.round(i.fatG * r)
    }));
    const totals = items.reduce((a, i) => {
      a.totalKcal += i.kcal; a.proteinG += i.proteinG; a.carbsG += i.carbsG; a.fatG += i.fatG;
      return a;
    }, { totalKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });

    const now = new Date();
    ensureDayLog(dateStr).meals.push({
      id: 'm_' + Date.now(),
      mealType: meal.mealType,
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      inputText: `${meal.recipeName}${r !== 1 ? ` (${Math.round(r * 100)}%)` : ''}`,
      items,
      ...totals
    });
    persist();
    showToast(`已记入「${meal.recipeName}」${totals.totalKcal} kcal`);
    render();
  }

  function openGroceryModal(dates) {
    const items = MealPlanner.aggregateGroceryList(state.mealPlans, dates);
    const keyPrefix = dates[0] + '_' + dates.length;
    openModal(`
      <div class="card-header" style="margin-bottom:4px;">
        <div class="card-title">🛒 未来 ${dates.length} 天买菜采购清单</div>
        <span class="badge badge-green">共 ${items.length} 种食材</span>
      </div>
      <div style="font-size:12px; color:var(--text-secondary);">已自动合并多日同类食材克重，点击勾选已买项：</div>
      <div class="list-stack" id="groceryList">
        ${items.length === 0 ? '<div style="padding:16px; text-align:center; color:var(--text-secondary);">请先生成食谱</div>' : items.map((it) => {
          const ckKey = keyPrefix + '_' + it.name;
          const checked = !!state.groceryChecked[ckKey];
          const weightText = it.totalGrams >= 1000 ? `${(it.totalGrams / 1000).toFixed(2)} kg` : `${it.totalGrams} g`;
          return `
            <div class="list-item" data-gkey="${esc(ckKey)}" style="cursor:pointer; opacity:${checked ? 0.52 : 1};">
              <div class="list-item-main">
                <div class="list-item-title" style="text-decoration:${checked ? 'line-through' : 'none'};">${checked ? '☑ ' : '☐ '}${esc(it.name)}</div>
                <div class="list-item-sub">${esc(it.category)} · 出现 ${it.occurrences} 餐</div>
              </div>
              <span class="badge badge-blue">${weightText}</span>
            </div>
          `;
        }).join('')}
      </div>
      <button id="btnCloseGrocery" class="btn btn-gray btn-full" type="button">关闭</button>
    `);
    document.getElementById('groceryList').onclick = (e) => {
      const row = e.target.closest('[data-gkey]');
      if (!row) return;
      const k = row.dataset.gkey;
      state.groceryChecked[k] = !state.groceryChecked[k];
      persist();
      openGroceryModal(dates);
    };
    document.getElementById('btnCloseGrocery').onclick = closeModal;
  }

  // ============================================================================
  // TAB 3: WORKOUT (REFERENCE GO PANEL + STRENGTH/OPENGYM + LONG-TERM PLAN)
  // ============================================================================
  function getActiveActivityId() {
    const cat = ui.selectedSportCategory;
    if (cat === 'run' || cat === 'all') return ui.sportEnv === 'indoor' ? 'treadmill_run' : 'outdoor_run';
    if (cat === 'incline') return 'treadmill_incline';
    if (cat === 'stairmaster') return 'stairmaster';
    if (cat === 'strength') return 'strength_training';
    if (cat === 'swimming') return 'swimming';
    if (cat === 'hiking') return 'hiking';
    if (cat === 'walking') return ui.sportEnv === 'indoor' ? 'treadmill_incline' : 'walking';
    if (cat === 'cycling') return 'cycling';
    return 'outdoor_run';
  }

  function computeMonthlyStat(category) {
    const monthPrefix = Storage.todayIso().slice(0, 7);
    let totalKm = 0;
    let totalMin = 0;
    let sessions = 0;
    const recent = [];

    const dates = Object.keys(state.dailyLogs || {}).sort().reverse();
    for (const d of dates) {
      const workouts = (state.dailyLogs[d] && state.dailyLogs[d].workouts) || [];
      for (const w of workouts) {
        if (w.completed === false) continue;
        const sport = WorkoutTracker.SPORT_CATALOG[w.activityType];
        const matchCat = category === 'all' || (sport && sport.category === category);
        if (matchCat) {
          recent.push({ date: d, ...w });
          if (d.startsWith(monthPrefix)) {
            totalKm += Number(w.distanceKm) || 0;
            totalMin += Number(w.actualMin != null ? w.actualMin : w.plannedMin) || 0;
            sessions += 1;
          }
        }
      }
    }

    const goals = state.profile.monthlyGoals || {};
    if (category === 'run' || category === 'swimming' || category === 'hiking' || category === 'walking' || category === 'cycling') {
      const goal = Number(goals[category]) || 30;
      const titleMap = { run: '本月跑量', swimming: '本月泳距', hiking: '本月爬山', walking: '本月健走', cycling: '本月骑行' };
      return { title: titleMap[category] || '本月里程', value: totalKm.toFixed(2), goal, unit: '公里', recent };
    }
    if (category === 'strength') {
      const goal = Number(goals.strength) || 12;
      return { title: '本月力量次数', value: String(sessions), goal, unit: '次', recent };
    }
    const goal = Number(goals[category]) || 12;
    return { title: '本月累计运动', value: (totalMin / 60).toFixed(1), goal, unit: '小时', recent };
  }

  function renderWorkoutTab(ctx) {
    els.main.innerHTML = `
      <div class="top-bar">
        <div>
          <div class="page-kicker">计时 · GPS 路线 · 力量肌群 · AI 课表</div>
          <h1 class="page-title">运动</h1>
        </div>
        <button id="btnWorkoutGarmin" class="status-pill ai-ready" type="button">⌚ 佳明导入</button>
      </div>

      <div class="segmented">
        <button id="segWorkoutGo" class="segmented-btn ${ui.workoutSubTab === 'go' ? 'active' : ''}" type="button">开始运动 GO</button>
        <button id="segWorkoutPlan" class="segmented-btn ${ui.workoutSubTab === 'plan' ? 'active' : ''}" type="button">长期计划与课表</button>
      </div>

      <div id="workoutSubContainer" style="display:flex; flex-direction:column; gap:12px;"></div>
    `;

    document.getElementById('btnWorkoutGarmin').onclick = openGarminImportModal;
    document.getElementById('segWorkoutGo').onclick = () => { ui.workoutSubTab = 'go'; render(); };
    document.getElementById('segWorkoutPlan').onclick = () => { ui.workoutSubTab = 'plan'; render(); };

    const container = document.getElementById('workoutSubContainer');
    if (ui.workoutSubTab === 'go') {
      renderWorkoutGoSubView(container, ctx);
    } else {
      renderLongTermPlanSubView(container, ctx);
    }
  }

  function renderWorkoutGoSubView(container, ctx) {
    const pills = [
      { id: 'all', label: '全部' },
      { id: 'run', label: '跑步' },
      { id: 'incline', label: '爬坡' },
      { id: 'stairmaster', label: '爬楼机' },
      { id: 'strength', label: '力量训练' },
      { id: 'swimming', label: '游泳' },
      { id: 'hiking', label: '爬山' },
      { id: 'walking', label: '健走' },
      { id: 'cycling', label: '骑行' }
    ];

    const activeId = getActiveActivityId();
    const sport = WorkoutTracker.SPORT_CATALOG[activeId];
    const monthly = computeMonthlyStat(ui.selectedSportCategory);
    const latestWithRoute = monthly.recent.find((r) => Array.isArray(r.routePoints) && r.routePoints.length > 1);
    const showEnvToggle = ui.selectedSportCategory === 'run' || ui.selectedSportCategory === 'walking' || ui.selectedSportCategory === 'all';
    const isStrength = ui.selectedSportCategory === 'strength';

    container.innerHTML = `
      <!-- Horizontal Sport Category Pills -->
      <div class="pill-scroll">
        ${pills.map((p) => `
          <button type="button" class="sport-pill ${ui.selectedSportCategory === p.id ? 'active' : ''}" data-sport-cat="${p.id}">${p.label}</button>
        `).join('')}
      </div>

      <!-- Reference-Inspired GO Hero Card -->
      <section class="go-hero-card">
        <div class="go-canvas-wrap">
          ${Charts.renderGpsRouteSvg(latestWithRoute ? latestWithRoute.routePoints : [], { width: 380, height: 228 })}
          <div class="go-monthly-overlay">
            <div id="btnEditMonthlyGoal" class="go-monthly-box" title="点击修改月目标">
              <div class="go-monthly-k">${monthly.title} ›</div>
              <div class="go-monthly-v">${monthly.value}<span> / ${monthly.goal} ${monthly.unit}</span></div>
            </div>
            <span class="badge ${sport.supportsGps ? 'badge-green' : 'badge-blue'}" style="background:rgba(255,255,255,0.92);">
              ${sport.supportsGps ? '📍 GPS 路线 + 计时' : '⏱ 室内手动计时'}
            </span>
          </div>
        </div>
        <div class="go-controls-panel">
          ${showEnvToggle ? `
            <div class="env-switch">
              <button type="button" class="env-btn ${ui.sportEnv === 'outdoor' ? 'active' : ''}" data-env="outdoor">户外</button>
              <button type="button" class="env-btn ${ui.sportEnv === 'indoor' ? 'active' : ''}" data-env="indoor">室内</button>
            </div>
          ` : `<div style="font-size:13px; font-weight:700; color:var(--text-secondary);">${esc(sport.label)} · 点击 GO 立即开始计时</div>`}

          <div class="go-action-row">
            <button id="btnGoQuickManual" class="go-side-btn" type="button" title="补录运动">
              <span style="font-size:15px;">✎</span>
              <span>补录</span>
            </button>
            <button id="btnPressGo" class="go-main-btn" type="button">GO</button>
            <button id="btnGoGarmin" class="go-side-btn" type="button" title="佳明255截图导入">
              <span style="font-size:15px;">⌚</span>
              <span>佳明</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Strength Training Exclusive Panel (openGym Muscle Map + Dumbbell/Bodyweight Picker + Routines) -->
      ${isStrength ? renderStrengthSectionHtml(ctx.todayStr) : ''}

      <!-- Recent Workout Records -->
      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">${ui.selectedSportCategory === 'all' ? '全部运动记录' : sport.shortLabel + '记录'}</span>
          <span class="badge badge-gray">共 ${monthly.recent.length} 条</span>
        </div>
        ${monthly.recent.length === 0 ? '<div style="font-size:12.5px; color:var(--text-secondary);">暂无该项记录，点击上方绿色 GO 开始计时或导入佳明 255 截图。</div>' : `
          <div class="list-stack">
            ${monthly.recent.slice(0, 8).map((w) => `
              <div class="list-item" data-view-workout="${esc(w.date)}|${esc(w.id)}" style="cursor:pointer;">
                <div class="list-item-main">
                  <div class="list-item-title">${esc(w.title || (WorkoutTracker.SPORT_CATALOG[w.activityType] && WorkoutTracker.SPORT_CATALOG[w.activityType].label) || '运动')}</div>
                  <div class="list-item-sub">
                    ${w.date} · ${w.actualMin || w.plannedMin || 30}分钟 · ${w.burnKcal} kcal
                    ${w.distanceKm ? ` · ${w.distanceKm} km` : ''}
                    ${w.totalVolumeKg ? ` · 容量 ${w.totalVolumeKg} kg` : ''}
                    ${w.avgHr ? ` · 均心率 ${w.avgHr}` : ''}
                  </div>
                </div>
                <span class="badge ${w.source === 'garmin_screenshot' ? 'badge-blue' : 'badge-green'}">${w.source === 'garmin_screenshot' ? '佳明' : (w.routePoints && w.routePoints.length > 1 ? '路线' : '计时')} ›</span>
              </div>
            `).join('')}
          </div>
        `}
      </section>
    `;

    container.querySelectorAll('[data-sport-cat]').forEach((btn) => {
      btn.onclick = () => { ui.selectedSportCategory = btn.dataset.sportCat; render(); };
    });
    container.querySelectorAll('[data-env]').forEach((btn) => {
      btn.onclick = () => { ui.sportEnv = btn.dataset.env; render(); };
    });
    document.getElementById('btnPressGo').onclick = () => startLiveWorkoutFromType(activeId, state.profile.dailyWorkoutMinutes || 30);
    document.getElementById('btnGoGarmin').onclick = openGarminImportModal;
    document.getElementById('btnGoQuickManual').onclick = () => openManualWorkoutCheckinModal(
      PlanEngine.buildWorkoutTemplate(activeId, 30, ctx.targets.weightKg, 1),
      ctx.targets
    );
    document.getElementById('btnEditMonthlyGoal').onclick = () => {
      const cat = ui.selectedSportCategory === 'all' ? 'run' : ui.selectedSportCategory;
      const cur = (state.profile.monthlyGoals && state.profile.monthlyGoals[cat]) || monthly.goal;
      const next = prompt(`设置「${monthly.title}」月度目标（${monthly.unit}）：`, String(cur));
      if (next != null && Number(next) > 0) {
        state.profile.monthlyGoals[cat] = Number(next);
        persist();
        render();
      }
    };

    container.querySelectorAll('[data-view-workout]').forEach((el) => {
      el.onclick = () => {
        const [d, id] = el.dataset.viewWorkout.split('|');
        const w = (state.dailyLogs[d] && state.dailyLogs[d].workouts || []).find((x) => x.id === id);
        if (w) openWorkoutDetailModal(d, w);
      };
    });

    if (isStrength) bindStrengthSectionEvents(container);
  }

  function renderStrengthSectionHtml(todayStr) {
    const muscleMap = StrengthLibrary.computeMuscleRecoveryMap(todayStr, state.dailyLogs);
    const filtered = StrengthLibrary.filterExercises({
      equipment: ui.strengthEquipFilter,
      muscleGroup: ui.strengthGroupFilter
    });
    const selectedIds = new Set(ui.selectedStrengthExercises.map((x) => x.exerciseId));

    return `
      <!-- openGym-Inspired Muscle Recovery Heat Map -->
      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">人体肌群恢复热力图</span>
          <span class="badge badge-blue">借鉴 openGym</span>
        </div>
        ${Charts.renderMuscleMapSvg(muscleMap)}
      </section>

      <!-- Custom Routines Templates -->
      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">我的训练模板 (Routines)</span>
          <button id="btnSaveCurrentRoutine" class="btn btn-sm btn-gray btn-pill" type="button">+ 存为模板</button>
        </div>
        ${(state.strengthRoutines || []).length === 0 ? `
          <div style="font-size:12.5px; color:var(--text-secondary);">暂无已保存模板，请在下方动作库勾选想练的哑铃/徒手动作，可随时点右上角「+ 存为模板」复用。</div>
        ` : `
          <div class="list-stack">
            ${(state.strengthRoutines || []).map((rt) => `
              <div class="list-item">
                <div class="list-item-main">
                  <div class="list-item-title">${esc(rt.name)}</div>
                  <div class="list-item-sub">${esc(rt.equipmentTag || '自定义')} · ${rt.exercises.length} 个动作</div>
                </div>
                <button class="btn btn-sm btn-green" data-apply-routine="${esc(rt.id)}" type="button">套用</button>
              </div>
            `).join('')}
          </div>
        `}
      </section>

      <!-- Dumbbell + Bodyweight Dual Exercise Picker -->
      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">哑铃 &amp; 无器械徒手动作库</span>
          <span class="badge badge-green">已选 ${ui.selectedStrengthExercises.length} 项</span>
        </div>
        <div class="segmented" style="margin-bottom:10px;">
          <button type="button" class="segmented-btn ${ui.strengthEquipFilter === 'all' ? 'active' : ''}" data-eq-filter="all">全部 (${StrengthLibrary.EXERCISES.length})</button>
          <button type="button" class="segmented-btn ${ui.strengthEquipFilter === 'dumbbell' ? 'active' : ''}" data-eq-filter="dumbbell">哑铃动作</button>
          <button type="button" class="segmented-btn ${ui.strengthEquipFilter === 'bodyweight' ? 'active' : ''}" data-eq-filter="bodyweight">无器械徒手</button>
        </div>
        <div class="pill-scroll" style="margin-bottom:8px;">
          ${StrengthLibrary.GROUP_FILTERS.map((g) => `
            <button type="button" class="chip ${ui.strengthGroupFilter === g.id ? 'active' : ''}" data-grp-filter="${g.id}">${g.label}</button>
          `).join('')}
        </div>
        <div class="list-stack" style="max-height:360px; overflow-y:auto;">
          ${filtered.map((ex) => {
            const isSel = selectedIds.has(ex.id);
            const recHint = ex.recordType === 'duration_sec' ? `${ex.defaultSets}组×${ex.defaultDurationSec}秒`
              : (ex.recordType === 'reps_only' ? `${ex.defaultSets}组×${ex.defaultReps}次` : `${ex.defaultWeightKg}kg · ${ex.defaultSets}×${ex.defaultReps}`);
            return `
              <div class="list-item" style="${isSel ? 'background:#EAF8EE; border:1px solid rgba(52,199,89,0.35);' : ''}">
                <button type="button" class="ex-demo-thumb-btn" data-demo-ex="${ex.id}" aria-label="查看${esc(ex.name)}动作动图">
                  ${ExerciseDemos ? ExerciseDemos.renderThumbnail(ex.id) : ''}
                  <span class="ex-demo-pill">动图</span>
                </button>
                <div class="list-item-main" data-demo-ex="${ex.id}" style="cursor:pointer;">
                  <div class="list-item-title">
                    ${esc(ex.name)}
                    <span class="badge ${ex.equipment === 'bodyweight' ? 'badge-green' : 'badge-blue'}" style="margin-left:4px; font-size:10.5px;">${ex.equipment === 'bodyweight' ? '无器械' : '哑铃'}</span>
                  </div>
                  <div class="list-item-sub">${recHint} · 点击动图看步骤</div>
                </div>
                <button type="button" class="btn btn-sm ${isSel ? 'btn-green' : 'btn-white'}" style="white-space:nowrap; flex-shrink:0;" data-toggle-ex="${ex.id}">${isSel ? '✓ 已选' : '+ 加入'}</button>
              </div>
            `;
          }).join('')}
        </div>
        <button id="btnGoStrengthNow" class="btn btn-green btn-full" style="margin-top:12px;" type="button">▶ 按已选 ${ui.selectedStrengthExercises.length} 个动作开始力量计时</button>
      </section>
    `;
  }

  function bindStrengthSectionEvents(container) {
    container.querySelectorAll('[data-eq-filter]').forEach((b) => {
      b.onclick = () => { ui.strengthEquipFilter = b.dataset.eqFilter; render(); };
    });
    container.querySelectorAll('[data-grp-filter]').forEach((b) => {
      b.onclick = () => { ui.strengthGroupFilter = b.dataset.grpFilter; render(); };
    });
    container.querySelectorAll('[data-demo-ex]').forEach((el) => {
      el.onclick = () => openExerciseDemoModal(el.dataset.demoEx, { fromLive: false });
    });
    container.querySelectorAll('[data-toggle-ex]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.toggleEx;
        const exists = ui.selectedStrengthExercises.findIndex((x) => x.exerciseId === id);
        if (exists >= 0) {
          ui.selectedStrengthExercises.splice(exists, 1);
        } else {
          const ex = StrengthLibrary.EXERCISE_BY_ID[id];
          ui.selectedStrengthExercises.push({
            exerciseId: id,
            sets: ex.defaultSets || 3,
            reps: ex.defaultReps || 12,
            weightKg: ex.defaultWeightKg || 0,
            durationSec: ex.defaultDurationSec || 0
          });
        }
        render();
      };
    });
    container.querySelectorAll('[data-apply-routine]').forEach((b) => {
      b.onclick = () => {
        const rt = (state.strengthRoutines || []).find((r) => r.id === b.dataset.applyRoutine);
        if (!rt) return;
        ui.selectedStrengthExercises = JSON.parse(JSON.stringify(rt.exercises));
        showToast(`已套用「${rt.name}」`);
        render();
      };
    });
    const saveRt = document.getElementById('btnSaveCurrentRoutine');
    if (saveRt) {
      saveRt.onclick = () => {
        if (ui.selectedStrengthExercises.length === 0) { showToast('请先选择至少 1 个动作'); return; }
        const name = prompt('给这套训练模板起个名字：', '我的自定义力量组合');
        if (!name) return;
        const hasDb = ui.selectedStrengthExercises.some((x) => StrengthLibrary.EXERCISE_BY_ID[x.exerciseId]?.equipment === 'dumbbell');
        const hasBw = ui.selectedStrengthExercises.some((x) => StrengthLibrary.EXERCISE_BY_ID[x.exerciseId]?.equipment === 'bodyweight');
        state.strengthRoutines.unshift({
          id: 'rt_' + Date.now(),
          name: name.trim(),
          equipmentTag: hasDb && hasBw ? '哑铃 + 徒手' : (hasDb ? '哑铃' : '无器械徒手'),
          exercises: JSON.parse(JSON.stringify(ui.selectedStrengthExercises))
        });
        persist();
        showToast('模板已保存！');
        render();
      };
    }
    const goStrength = document.getElementById('btnGoStrengthNow');
    if (goStrength) {
      goStrength.onclick = () => startLiveWorkoutFromType('strength_training', state.profile.dailyWorkoutMinutes || 30);
    }
  }

  function renderLongTermPlanSubView(container, ctx) {
    const plan = state.activePlan || PlanEngine.generateLocalLongTermPlan(state.profile, ctx.todayStr);
    const currentW = NutritionMath.getEffectiveWeightForDate(ctx.todayStr, state.dailyLogs, state.profile.startWeightKg);
    const totalToLose = Math.max(0.5, state.profile.startWeightKg - state.profile.targetWeightKg);
    const lostSoFar = Math.max(0, Number((state.profile.startWeightKg - currentW).toFixed(2)));
    const progressPct = Math.min(100, Math.round((lostSoFar / totalToLose) * 100));
    const reviewHint = PlanEngine.detectReviewTrigger(ctx.todayStr, state.dailyLogs, plan);
    const dayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    const timeline = PlanEngine.evaluateTimelineBudget(state.profile, currentW, ctx.todayStr);
    const rawPhase = String(plan.phaseTitle || '阶段一 · 稳步减脂期').split('——')[0].trim();
    const displayPhaseTitle = rawPhase.length > 18 ? rawPhase.slice(0, 18) : rawPhase;
    const rawSummary = String(plan.reviewSummary || '');
    const hasTechLeak = /\b(intakeKcal|hasMeals|hasWorkouts|loadScore|detrained|baseTDEE|BMR|TDEE)\b/i.test(rawSummary);
    const displaySummary = (!rawSummary || hasTechLeak || rawSummary.length > 95)
      ? `每天饮食约 ${plan.baseDailyCalorieTarget} 大卡，搭配每日 ${state.profile.dailyWorkoutMinutes || 30} 分钟训练，预计每周稳步减重 ${plan.weeklyTargetLossKg} kg。`
      : rawSummary;

    container.innerHTML = `
      <section class="card">
        <div class="card-header">
          <div>
            <div class="card-kicker">${esc(displayPhaseTitle)}</div>
            <div class="card-title" style="margin-top:3px;">目标 ${state.profile.startWeightKg} → ${state.profile.targetWeightKg} kg</div>
            <div style="font-size:11.5px; color:var(--text-tertiary); margin-top:3px;">周期：${timeline.startDate} 至 ${timeline.targetEndDate}</div>
          </div>
          <span class="badge badge-green">进度 ${progressPct}%</span>
        </div>
        <div class="bar-track" style="height:8px; margin-bottom:12px;">
          <div class="bar-fill" style="width:${progressPct}%; background:var(--green);"></div>
        </div>
        <div class="kpi-grid" style="margin-top:0;">
          <div class="kpi-tile">
            <div class="kpi-k">当前体重</div>
            <div class="kpi-v">${currentW} kg</div>
            <div class="kpi-sub">累计已减 ${lostSoFar} kg</div>
          </div>
          <div class="kpi-tile">
            <div class="kpi-k">距目标结束日</div>
            <div class="kpi-v">剩 ${timeline.remainingDays} 天</div>
            <div class="kpi-sub">预计每周 -${plan.weeklyTargetLossKg} kg</div>
          </div>
        </div>
        ${plan.paceWarning ? `<div style="margin-top:10px; padding:8px 10px; border-radius:10px; background:var(--amber-soft); color:#9A5200; font-size:12px; line-height:1.45;">⚠ ${esc(plan.paceWarning)}</div>` : ''}
        <div class="coach-note">
          <strong style="color:var(--text);">教练小结：</strong>${esc(displaySummary)}
        </div>
        ${reviewHint.shouldSuggestReview ? `<div style="margin-top:8px; font-size:12px; color:var(--blue); font-weight:600;">💡 ${esc(reviewHint.reason)}</div>` : ''}
        <button id="btnAiReviewPlan" class="btn btn-blue btn-full" style="margin-top:12px;" type="button">✦ AI 复盘并更新计划</button>
      </section>

      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">从起始日开始的 7 天课表</span>
          <span class="badge badge-gray">${esc(timeline.startDate)} 起</span>
        </div>
        <div class="list-stack">
          ${(() => {
            const elapsedFromStart = NutritionMath.diffDays(timeline.startDate, ctx.todayStr);
            const cycleWeekOffset = elapsedFromStart >= 0 ? Math.floor(elapsedFromStart / 7) * 7 : 0;
            return (plan.weeklySchedule || []).map((d, idx) => {
              const dateForSlot = NutritionMath.addDays(timeline.startDate, cycleWeekOffset + idx);
              const dayNum = cycleWeekOffset + idx + 1;
              const isTodaySlot = dateForSlot === ctx.todayStr;
              return `
                <div class="schedule-row" data-inspect-day="${idx}" style="${isTodaySlot ? 'background:var(--blue-soft); border:1px solid rgba(0,122,255,0.28);' : ''}">
                  <div class="schedule-row-body">
                    <div class="schedule-meta">
                      <span class="badge ${isTodaySlot ? 'badge-blue' : 'badge-gray'}">第${dayNum}天 · ${formatFriendlyDate(dateForSlot)}</span>
                      <span style="font-size:11.5px; color:var(--text-secondary);">${d.durationMin} 分钟 · ${d.estBurnKcal} kcal</span>
                    </div>
                    <div class="schedule-title">${esc(d.title)}</div>
                    <div class="schedule-sub">${esc(d.intensityDetail || d.targetHrZone || '')}</div>
                  </div>
                  <span class="schedule-arrow">指导 ›</span>
                </div>
              `;
            }).join('');
          })()}
        </div>
      </section>
    `;

    container.querySelectorAll('[data-inspect-day]').forEach((el) => {
      el.onclick = () => {
        const d = plan.weeklySchedule[Number(el.dataset.inspectDay)];
        if (d) openWorkoutCoachingModal(d, ctx.targets);
      };
    });

    document.getElementById('btnAiReviewPlan').onclick = async () => {
      const btn = document.getElementById('btnAiReviewPlan');
      const dates14 = NutritionMath.getDateRange(ctx.todayStr, 14);
      const recentSummaries = dates14.map((d) => NutritionMath.calculateDailyLedger(d, { profile: state.profile, dailyLogs: state.dailyLogs }));
      const muscleMap = StrengthLibrary.computeMuscleRecoveryMap(ctx.todayStr, state.dailyLogs);
      const curWeight = NutritionMath.getEffectiveWeightForDate(ctx.todayStr, state.dailyLogs, state.profile.startWeightKg);
      const floor = NutritionMath.calculateCalorieFloor(state.profile, curWeight);
      const fallback = PlanEngine.generateLocalLongTermPlan({ ...state.profile, startWeightKg: curWeight }, ctx.todayStr);

      if (!hasAiKey()) {
        state.activePlan = fallback;
        state.planAdjustments.unshift({ date: ctx.todayStr, source: 'local', title: '本地周期重算', summary: fallback.reviewSummary });
        persist();
        showToast('已按最新体重重算本地计划（填入 DeepSeek API Key 可开启 AI 深度复盘）');
        render();
        return;
      }

      btn.disabled = true;
      btn.textContent = 'DeepSeek 正在分析近 14 天数据...';
      try {
        const nextPlan = await GeminiClient.generateOrReviewPlan({
          aiSettings: state.aiSettings,
          profile: { ...state.profile, currentWeightKg: curWeight },
          recentSummaries,
          muscleMap,
          calorieFloor: floor,
          fallbackPlan: fallback
        });
        state.activePlan = nextPlan;
        state.planAdjustments.unshift({ date: ctx.todayStr, source: 'ai', title: nextPlan.adjustmentReason, summary: nextPlan.reviewSummary });
        persist();
        showToast('DeepSeek 已根据近 14 天数据更新你的长期减脂计划！');
      } catch (err) {
        showToast(`AI 复盘失败：${err.message}`);
      } finally {
        render();
      }
    };
  }

  // ============================================================================
  // MONTHLY CALENDAR COMPONENT (SHARED BY TRENDS TAB & QUICK CALENDAR MODAL)
  // ============================================================================
  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1 + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }

  function renderCalendarCardHtml(todayStr) {
    const ym = ui.calendarMonth || todayStr.slice(0, 7);
    const [year, month] = ym.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Monday-first offset: Mon=0 .. Sun=6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const budget = state.activePlan ? state.activePlan.baseDailyCalorieTarget : 1800;

    let loggedDays = 0;
    let dietOkDays = 0;
    let workoutDays = 0;
    let monthNetDeficit = 0;

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push('<div class="cal-cell empty"></div>');
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const log = state.dailyLogs[dateStr];
      const led = NutritionMath.calculateDailyLedger(dateStr, { profile: state.profile, dailyLogs: state.dailyLogs });
      const hasAny = led.hasMeals || led.hasWorkouts || (log && (log.weightKg != null || log.bodyFatPct != null));

      if (led.hasMeals || led.hasWorkouts) {
        loggedDays += 1;
        monthNetDeficit += led.netDeficit;
      }
      const dietOk = led.hasMeals && led.intakeKcal <= budget + 80;
      const dietOver = led.hasMeals && led.intakeKcal > budget + 80;
      if (dietOk) dietOkDays += 1;
      if (led.hasWorkouts) workoutDays += 1;

      let valHtml = '<span class="cal-val">&nbsp;</span>';
      if (ui.calendarMetric === 'weight') {
        if (log && log.weightKg != null) valHtml = `<span class="cal-val">${Number(log.weightKg).toFixed(1)}</span>`;
      } else if (ui.calendarMetric === 'bodyfat') {
        if (log && log.bodyFatPct != null) valHtml = `<span class="cal-val" style="color:#B25E00;">${Number(log.bodyFatPct).toFixed(1)}%</span>`;
      } else if (ui.calendarMetric === 'burn') {
        if (led.exerciseBurnKcal > 0) valHtml = `<span class="cal-val" style="color:var(--coral);">${led.exerciseBurnKcal}</span>`;
      } else {
        if (led.hasMeals || led.hasWorkouts) {
          const txt = led.netDeficit >= 0 ? `-${led.netDeficit}` : `+${Math.abs(led.netDeficit)}`;
          valHtml = `<span class="cal-val ${led.netDeficit >= 0 ? 'pos' : 'neg'}">${txt}</span>`;
        }
      }

      const isToday = dateStr === todayStr;
      const isSelected = dateStr === ui.calendarSelectedDate;

      cells.push(`
        <button type="button" class="cal-cell ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}" data-cal-day="${dateStr}">
          <span class="cal-num">${day}</span>
          <span class="cal-dots">
            ${dietOk ? '<span class="cal-dot cal-dot-ok" title="饮食达标"></span>' : ''}
            ${dietOver ? '<span class="cal-dot cal-dot-over" title="饮食超标"></span>' : ''}
            ${led.hasWorkouts ? '<span class="cal-dot cal-dot-work" title="已运动"></span>' : ''}
            ${!dietOk && !dietOver && !led.hasWorkouts && hasAny ? '<span class="cal-dot" style="background:#007AFF;"></span>' : ''}
          </span>
          ${valHtml}
        </button>
      `);
    }

    // Selected day detail panel
    const selDate = ui.calendarSelectedDate || todayStr;
    const selLog = state.dailyLogs[selDate] || { meals: [], workouts: [] };
    const selLed = NutritionMath.calculateDailyLedger(selDate, { profile: state.profile, dailyLogs: state.dailyLogs });
    const selMeals = selLog.meals || [];
    const selWorkouts = (selLog.workouts || []).filter((w) => w.completed !== false);

    return `
      <div class="cal-nav">
        <div style="display:flex; align-items:center; gap:6px;">
          <button type="button" class="date-step-btn" data-cal-shift="-1">‹</button>
          <span class="cal-month-title">${year}年${month}月</span>
          <button type="button" class="date-step-btn" data-cal-shift="1">›</button>
        </div>
        <div class="env-switch">
          <button type="button" class="env-btn ${ui.calendarMetric === 'deficit' ? 'active' : ''}" style="padding:4px 8px; font-size:11px;" data-cal-metric="deficit">缺口</button>
          <button type="button" class="env-btn ${ui.calendarMetric === 'weight' ? 'active' : ''}" style="padding:4px 8px; font-size:11px;" data-cal-metric="weight">体重</button>
          <button type="button" class="env-btn ${ui.calendarMetric === 'bodyfat' ? 'active' : ''}" style="padding:4px 8px; font-size:11px;" data-cal-metric="bodyfat">体脂</button>
          <button type="button" class="env-btn ${ui.calendarMetric === 'burn' ? 'active' : ''}" style="padding:4px 8px; font-size:11px;" data-cal-metric="burn">运动</button>
        </div>
      </div>

      <div class="cal-summary-row">
        <div class="cal-sum-box">
          <div class="cal-sum-v">${loggedDays}天</div>
          <div class="cal-sum-k">已记录</div>
        </div>
        <div class="cal-sum-box">
          <div class="cal-sum-v" style="color:var(--green-dark);">${dietOkDays}天</div>
          <div class="cal-sum-k">饮食达标</div>
        </div>
        <div class="cal-sum-box">
          <div class="cal-sum-v" style="color:var(--coral);">${workoutDays}天</div>
          <div class="cal-sum-k">运动打卡</div>
        </div>
        <div class="cal-sum-box">
          <div class="cal-sum-v" style="color:var(--blue);">${(monthNetDeficit / 7700).toFixed(2)}kg</div>
          <div class="cal-sum-k">理论减脂</div>
        </div>
      </div>

      <div class="cal-weekdays">
        <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
      </div>
      <div class="cal-grid">${cells.join('')}</div>

      <div class="cal-legend">
        <span><i style="background:var(--green);"></i>饮食达标</span>
        <span><i style="background:var(--amber);"></i>饮食超标</span>
        <span><i style="background:var(--coral);"></i>完成运动</span>
      </div>

      <div class="cal-detail-card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:13.5px; font-weight:700;">${formatFriendlyDate(selDate)} 详情</span>
          <button type="button" class="btn btn-sm btn-blue btn-pill" data-cal-jump="${selDate}">查看 / 补录这一天 ›</button>
        </div>
        ${(selMeals.length === 0 && selWorkouts.length === 0 && selLog.weightKg == null && selLog.bodyFatPct == null) ? `
          <div style="font-size:12.5px; color:var(--text-secondary);">这一天暂无饮食、运动或体测记录，点击右上角可补录。</div>
        ` : `
          <div style="display:flex; flex-wrap:wrap; gap:8px; font-size:12px;">
            ${selLog.weightKg != null ? `<span class="badge badge-gray">体重 ${selLog.weightKg} kg</span>` : ''}
            ${selLog.bodyFatPct != null ? `<span class="badge badge-amber">体脂 ${selLog.bodyFatPct}%</span>` : ''}
            <span class="badge ${selLed.intakeKcal <= budget + 80 ? 'badge-green' : 'badge-amber'}">摄入 ${selLed.intakeKcal} kcal</span>
            <span class="badge badge-coral">运动 ${selLed.exerciseBurnKcal} kcal</span>
            <span class="badge badge-blue">净缺口 ${selLed.netDeficit >= 0 ? '-' + selLed.netDeficit : '+' + Math.abs(selLed.netDeficit)} kcal</span>
          </div>
          ${selMeals.length > 0 ? `<div style="font-size:12px; color:var(--text-secondary);">🍽 饮食：${selMeals.map((m) => `${esc(m.inputText || '餐食')}(${m.totalKcal})`).join('、')}</div>` : ''}
          ${selWorkouts.length > 0 ? `<div style="font-size:12px; color:var(--text-secondary);">🏃 运动：${selWorkouts.map((w) => `${esc(w.title || '运动')}(${w.actualMin || 30}分/${w.burnKcal}kcal)`).join('、')}</div>` : ''}
        `}
      </div>
    `;
  }

  function bindCalendarEvents(rootEl, rerenderFn) {
    rootEl.querySelectorAll('[data-cal-shift]').forEach((b) => {
      b.onclick = () => {
        ui.calendarMonth = shiftMonth(ui.calendarMonth, Number(b.dataset.calShift));
        rerenderFn();
      };
    });
    rootEl.querySelectorAll('[data-cal-metric]').forEach((b) => {
      b.onclick = () => {
        ui.calendarMetric = b.dataset.calMetric;
        rerenderFn();
      };
    });
    rootEl.querySelectorAll('[data-cal-day]').forEach((b) => {
      b.onclick = () => {
        ui.calendarSelectedDate = b.dataset.calDay;
        rerenderFn();
      };
    });
    rootEl.querySelectorAll('[data-cal-jump]').forEach((b) => {
      b.onclick = () => {
        ui.selectedDate = b.dataset.calJump;
        ui.activeTab = 'today';
        closeModal();
        render();
      };
    });
  }

  function openCalendarModal() {
    const todayStr = Storage.todayIso();
    openModal(`
      <div class="card-title" style="margin-bottom:2px;">📅 月度每日执行日历</div>
      <div id="modalCalBody">${renderCalendarCardHtml(todayStr)}</div>
    `);
    bindCalendarEvents(document.getElementById('modalCalBody'), openCalendarModal);
  }

  // ============================================================================
  // TAB 4: TRENDS (MONTHLY CALENDAR + FINE-GRAINED ANALYTICS)
  // ============================================================================
  function renderTrendsTab(ctx) {
    const today = ctx.todayStr;
    const allDates = Object.keys(state.dailyLogs || {}).sort();
    const daysCount = ui.trendRange === 999
      ? Math.max(7, allDates.length > 0 ? NutritionMath.diffDays(allDates[0], today) + 1 : 14)
      : ui.trendRange;
    const dates = NutritionMath.getDateRange(today, daysCount);
    const weightSeries = NutritionMath.calculateMovingAverageSeries(dates, state.dailyLogs, 7);
    const bodyFatSeries = NutritionMath.calculateBodyFatSeries(dates, state.dailyLogs);
    const validBf = bodyFatSeries.filter((s) => s.bodyFatPct != null);
    const startBf = validBf.length > 0 ? validBf[0].bodyFatPct : null;
    const endBf = validBf.length > 0 ? validBf[validBf.length - 1].bodyFatPct : null;
    const deltaBf = (startBf != null && endBf != null) ? Number((endBf - startBf).toFixed(1)) : null;
    const latestWeightForComp = NutritionMath.getEffectiveWeightForDate(today, state.dailyLogs, state.profile.startWeightKg);
    const latestComp = NutritionMath.calculateBodyComposition(latestWeightForComp, endBf);
    const summary = NutritionMath.calculateCumulativeSummary(dates, state.dailyLogs, state.profile);
    const dailyLedgers = dates.map((d) => NutritionMath.calculateDailyLedger(d, { profile: state.profile, dailyLogs: state.dailyLogs }));

    const validMa = weightSeries.filter((s) => s.ma7 != null);
    const startMa = validMa.length > 0 ? validMa[0].ma7 : state.profile.startWeightKg;
    const endMa = validMa.length > 0 ? validMa[validMa.length - 1].ma7 : state.profile.startWeightKg;
    const actualDeltaKg = Number((endMa - startMa).toFixed(2));
    const budget = state.activePlan ? state.activePlan.baseDailyCalorieTarget : 1800;
    const onTrackDays = dailyLedgers.filter((d) => d.hasMeals && d.intakeKcal <= budget + 100).length;
    const adherencePct = summary.loggedDaysCount > 0 ? Math.round((onTrackDays / summary.loggedDaysCount) * 100) : 0;
    const todayLog = ensureDayLog(today);

    els.main.innerHTML = `
      <div class="top-bar">
        <div>
          <div class="page-kicker">精细化数据追踪 · 热量账本</div>
          <h1 class="page-title">趋势分析</h1>
        </div>
        <button id="btnExportCsvQuick" class="status-pill local-mode" type="button">↓ 导出 CSV</button>
      </div>

      <!-- Apple-Style Monthly Calendar Card -->
      <section class="card" id="trendsCalendarCard">
        ${renderCalendarCardHtml(today)}
      </section>

      <div class="segmented">
        ${[7, 14, 30, 999].map((r) => `
          <button type="button" class="segmented-btn ${ui.trendRange === r ? 'active' : ''}" data-range="${r}">${r === 999 ? '全部' : r + '天'}</button>
        `).join('')}
      </div>

      <!-- Weight 7-Day Moving Average Card -->
      <section class="card">
        <div class="card-header">
          <div>
            <div class="card-kicker">体重曲线（浅灰原始点 / 绿线 7 日均线）</div>
            <div style="font-size:21px; font-weight:800; margin-top:2px;">${startMa} → ${endMa} <small style="font-size:13px; color:var(--text-secondary);">kg</small></div>
          </div>
          <span class="badge ${actualDeltaKg <= 0 ? 'badge-green' : 'badge-amber'}">${actualDeltaKg <= 0 ? '' : '+'}${actualDeltaKg} kg</span>
        </div>
        ${Charts.renderWeightTrendSvg(weightSeries, state.profile.targetWeightKg)}
      </section>

      <!-- Body Fat & Body Composition Trend Card -->
      <section class="card">
        <div class="card-header">
          <div>
            <div class="card-kicker">体脂率趋势${state.profile.targetBodyFatPct ? ` · 目标 ${state.profile.targetBodyFatPct}%` : ''}</div>
            <div style="font-size:21px; font-weight:800; margin-top:2px;">${startBf != null ? `${startBf}% → ${endBf}%` : '--'}</div>
          </div>
          ${deltaBf != null ? `<span class="badge ${deltaBf <= 0 ? 'badge-green' : 'badge-amber'}">${deltaBf <= 0 ? '' : '+'}${deltaBf}%</span>` : '<span class="badge badge-gray">待记录</span>'}
        </div>
        ${Charts.renderBodyFatTrendSvg(bodyFatSeries, state.profile.targetBodyFatPct)}
        ${latestComp.leanMassKg != null ? `
          <div class="kpi-grid">
            <div class="kpi-tile">
              <div class="kpi-k">当前脂肪重量</div>
              <div class="kpi-v" style="color:#B25E00;">${latestComp.fatMassKg} kg</div>
            </div>
            <div class="kpi-tile">
              <div class="kpi-k">去脂体重（瘦体重）</div>
              <div class="kpi-v" style="color:var(--green-dark);">${latestComp.leanMassKg} kg</div>
            </div>
          </div>
        ` : ''}
      </section>

      <!-- Fine-Grained Deficit Ledger Comparison -->
      <section class="card">
        <div class="card-header" style="margin-bottom:4px;">
          <span class="card-title" style="font-size:15px;">净热量缺口与理论减脂核对</span>
          <span class="badge badge-blue">达成率 ${adherencePct}%</span>
        </div>
        <div class="kpi-grid">
          <div class="kpi-tile">
            <div class="kpi-k">周期累计净缺口</div>
            <div class="kpi-v" style="color:var(--green-dark);">${summary.totalNetDeficitKcal >= 0 ? '-' : '+'}${Math.abs(summary.totalNetDeficitKcal)} kcal</div>
          </div>
          <div class="kpi-tile">
            <div class="kpi-k">理论减脂 (7700kcal/kg)</div>
            <div class="kpi-v">${summary.theoreticalFatLossKg >= 0 ? '-' : '+'}${Math.abs(summary.theoreticalFatLossKg)} kg</div>
          </div>
          <div class="kpi-tile">
            <div class="kpi-k">日均饮食摄入</div>
            <div class="kpi-v">${summary.avgIntakeKcal} kcal</div>
          </div>
          <div class="kpi-tile">
            <div class="kpi-k">日均运动消耗</div>
            <div class="kpi-v" style="color:var(--coral);">${summary.avgBurnKcal} kcal</div>
          </div>
        </div>
      </section>

      <!-- Calorie Intake Bar Chart -->
      <section class="card">
        <div class="card-header">
          <span class="card-kicker">每日饮食摄入 vs 预算虚线 (${budget} kcal)</span>
          <span class="badge badge-gray">记录 ${summary.loggedDaysCount} 天</span>
        </div>
        ${Charts.renderCalorieBarSvg(dailyLedgers.slice(-14), budget)}
        <div style="font-size:12px; color:var(--text-secondary); margin-top:8px; display:flex; justify-content:space-between;">
          <span>均蛋白 ${summary.avgProteinG}g</span>
          <span>均碳水 ${summary.avgCarbsG}g</span>
          <span>均脂肪 ${summary.avgFatG}g</span>
        </div>
      </section>

      <!-- Optional Waist & Body Fat Tracking -->
      <section class="card">
        <div class="card-header">
          <span class="card-title" style="font-size:15px;">围度与体脂精细记录</span>
          <span class="badge badge-gray">今日可选</span>
        </div>
        <div class="grid-2">
          <div class="field">
            <label>腰围 (cm)</label>
            <input id="waistInput" class="input" type="number" step="0.1" placeholder="如 82.5" value="${todayLog.waistCm != null ? todayLog.waistCm : ''}" />
          </div>
          <div class="field">
            <label>体脂率 (%)</label>
            <input id="bodyFatInput" class="input" type="number" step="0.1" placeholder="如 21.5" value="${todayLog.bodyFatPct != null ? todayLog.bodyFatPct : ''}" />
          </div>
        </div>
        <button id="btnSaveBodyMetrics" class="btn btn-gray btn-full" style="margin-top:10px;" type="button">保存今日围度 / 体脂</button>
      </section>
    `;

    bindCalendarEvents(document.getElementById('trendsCalendarCard'), render);

    els.main.querySelectorAll('[data-range]').forEach((b) => {
      b.onclick = () => { ui.trendRange = Number(b.dataset.range); render(); };
    });
    document.getElementById('btnExportCsvQuick').onclick = () => {
      Storage.triggerDownload(`定制减肥计划_数据报表_${today}.csv`, Storage.exportDailyCsv(state), 'text/csv;charset=utf-8');
      showToast('已导出 UTF-8 BOM CSV，Excel 可直接打开');
    };
    document.getElementById('btnSaveBodyMetrics').onclick = () => {
      const wVal = parseFloat(document.getElementById('waistInput').value);
      const bfVal = parseFloat(document.getElementById('bodyFatInput').value);
      if (!Number.isNaN(wVal)) todayLog.waistCm = wVal;
      if (!Number.isNaN(bfVal)) todayLog.bodyFatPct = bfVal;
      persist();
      showToast('已保存身体围度与体脂记录');
      render();
    };
  }

  // ============================================================================
  // MODALS: MEAL AI / QUICK / MANUAL, COACHING, GARMIN, SETTINGS
  // ============================================================================
  function openMealAiModal(mode) {
    ui.pendingMealPhoto = null;
    const hour = new Date().getHours();
    const defaultType = hour < 10 ? 'breakfast' : (hour < 15 ? 'lunch' : (hour < 21 ? 'dinner' : 'snack'));

    openModal(`
      <div class="card-title">${mode === 'photo' ? '📷 拍照 / 选图 AI 识餐' : '💬 自然语言 / 语音记餐'}</div>
      <div class="grid-2">
        <div class="field">
          <label>餐次</label>
          <select id="aiMealType" class="select">
            <option value="breakfast" ${defaultType === 'breakfast' ? 'selected' : ''}>早餐</option>
            <option value="lunch" ${defaultType === 'lunch' ? 'selected' : ''}>午餐</option>
            <option value="dinner" ${defaultType === 'dinner' ? 'selected' : ''}>晚餐</option>
            <option value="snack" ${defaultType === 'snack' ? 'selected' : ''}>加餐</option>
          </select>
        </div>
        <div class="field">
          <label>添加餐盘照片</label>
          <button id="btnPickMealPhoto" class="btn btn-gray" type="button" style="height:41px;">选择 / 拍照</button>
        </div>
      </div>
      <div id="mealPhotoPreviewWrap" class="hidden" style="text-align:center;">
        <img id="mealPhotoPreviewImg" style="max-height:150px; border-radius:14px; max-width:100%; object-fit:cover;" alt="餐盘预览" />
      </div>
      <div class="field">
        <label>描述你吃了什么（手机可直接点键盘麦克风语音输入）</label>
        <textarea id="aiMealText" class="textarea" placeholder="例如：中午吃了一碗清汤牛肉面只吃2/3，加了一个卤蛋和一小盘烫油麦菜"></textarea>
      </div>
      <button id="btnRunMealAi" class="btn btn-blue btn-full" type="button">✦ 让 AI 拆解热量与营养素</button>
      <div id="aiMealResultBox" class="hidden"></div>
    `);

    document.getElementById('btnPickMealPhoto').onclick = () => {
      els.mealPhotoInput.value = '';
      els.mealPhotoInput.click();
    };
    if (mode === 'photo') {
      // Let user click or immediately pick photo cleanly
      document.getElementById('btnPickMealPhoto').textContent = '📷 点击拍照/选图';
    }

    document.getElementById('btnRunMealAi').onclick = async () => {
      const mealType = document.getElementById('aiMealType').value;
      const userText = document.getElementById('aiMealText').value.trim();
      if (!userText && !ui.pendingMealPhoto) {
        showToast('请拍一张照片或输入餐食描述');
        return;
      }

      const btn = document.getElementById('btnRunMealAi');
      btn.disabled = true;
      btn.textContent = '正在分析食材与热量...';

      try {
        let result;
        if (hasAiKey()) {
          result = await GeminiClient.analyzeMeal({
            aiSettings: state.aiSettings,
            userText,
            mealType,
            imageBase64: ui.pendingMealPhoto ? ui.pendingMealPhoto.base64 : null,
            mimeType: ui.pendingMealPhoto ? ui.pendingMealPhoto.mimeType : null
          });
        } else {
          // Smart local trial estimate so user can test full confirm/adjust UI even before plugging in API key!
          result = {
            mealSummary: userText || '轻食健康餐（本地演示估算）',
            confidence: 'medium',
            items: [
              { name: userText ? userText.slice(0, 14) : '主蛋白餐食', grams: 160, kcal: 260, proteinG: 32, carbsG: 12, fatG: 8 },
              { name: '主食碳水搭配', grams: 140, kcal: 175, proteinG: 4, carbsG: 38, fatG: 1 },
              { name: '配菜与烹调用油', grams: 150, kcal: 95, proteinG: 3, carbsG: 10, fatG: 5 }
            ],
            totalKcal: 530, proteinG: 39, carbsG: 60, fatG: 14,
            coachTip: '当前为未配置 DeepSeek API Key 的本地估算，填入 Key 后即可真实识图拆解。'
          };
        }
        renderMealConfirmResult(result, mealType, userText);
      } catch (err) {
        showToast(`识别失败：${err.message}`, 3600);
      } finally {
        btn.disabled = false;
        btn.textContent = '✦ 重新识别';
      }
    };
  }

  function renderMealConfirmResult(result, mealType, userText) {
    const box = document.getElementById('aiMealResultBox');
    if (!box) return;
    box.classList.remove('hidden');
    let scale = 1.0;

    const draw = () => {
      const scaledItems = result.items.map((it) => ({
        ...it,
        grams: Math.round(it.grams * scale),
        kcal: Math.round(it.kcal * scale),
        proteinG: Math.round(it.proteinG * scale),
        carbsG: Math.round(it.carbsG * scale),
        fatG: Math.round(it.fatG * scale)
      }));
      const totals = scaledItems.reduce((a, i) => {
        a.totalKcal += i.kcal; a.proteinG += i.proteinG; a.carbsG += i.carbsG; a.fatG += i.fatG;
        return a;
      }, { totalKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });

      box.innerHTML = `
        <div class="divider"></div>
        <div class="card-header" style="margin-bottom:6px;">
          <span class="card-title" style="font-size:15px;">${esc(result.mealSummary)}</span>
          <span class="badge badge-green">${totals.totalKcal} kcal</span>
        </div>
        <div style="font-size:12px; color:var(--text-secondary); margin-bottom:8px;">
          蛋白 ${totals.proteinG}g · 碳水 ${totals.carbsG}g · 脂肪 ${totals.fatG}g
        </div>
        <div class="chip-wrap" style="margin-bottom:10px;">
          ${[0.5, 0.75, 1, 1.25, 1.5].map((r) => `
            <button type="button" class="chip ${scale === r ? 'active' : ''}" data-mscale="${r}">${r}x 份量</button>
          `).join('')}
        </div>
        <div style="background:var(--card-subtle); border-radius:12px; padding:8px 10px; margin-bottom:8px;">
          ${scaledItems.map((it) => `
            <div class="ing-row"><span>${esc(it.name)} (${it.grams}g)</span><span>${it.kcal} kcal</span></div>
          `).join('')}
        </div>
        ${result.coachTip ? `<div class="coach-note" style="margin-top:0; margin-bottom:10px;">💡 ${esc(result.coachTip)}</div>` : ''}
        <label style="display:flex; align-items:center; gap:6px; font-size:12.5px; margin-bottom:10px; color:var(--text-secondary);">
          <input id="chkSaveQuickMeal" type="checkbox" /> 同时收藏到「常用快捷餐」
        </label>
        <button id="btnConfirmSaveAiMeal" class="btn btn-green btn-full" type="button">确认记入饮食账本 (${totals.totalKcal} kcal)</button>
      `;

      box.querySelectorAll('[data-mscale]').forEach((b) => {
        b.onclick = () => { scale = Number(b.dataset.mscale); draw(); };
      });
      document.getElementById('btnConfirmSaveAiMeal').onclick = async () => {
        let photoId = null;
        if (ui.pendingMealPhoto && ui.pendingMealPhoto.file) {
          photoId = 'img_' + Date.now();
          await MediaDB.savePhotoThumbnail(photoId, ui.pendingMealPhoto.file);
        }
        const now = new Date();
        const entry = {
          id: 'm_' + Date.now(),
          mealType,
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          inputText: userText || result.mealSummary,
          photoId,
          items: scaledItems,
          ...totals
        };
        ensureDayLog(ui.selectedDate).meals.push(entry);
        if (document.getElementById('chkSaveQuickMeal').checked) {
          state.quickMeals.unshift({ id: 'qm_' + Date.now(), name: entry.inputText, mealType, items: scaledItems, ...totals });
        }
        persist();
        closeModal();
        showToast(`已记入 ${totals.totalKcal} kcal`);
        render();
      };
    };
    draw();
  }

  function openQuickMealsModal() {
    openModal(`
      <div class="card-title">⚡ 我的常用快捷餐（离线秒记）</div>
      ${(state.quickMeals || []).length === 0 ? `
        <div style="font-size:13px; color:var(--text-secondary); padding:10px 0;">
          暂无常用快捷餐。使用「拍照/文字识餐」确认入账时勾选“同时收藏到常用快捷餐”，以后即可一键秒记。
        </div>
      ` : `
        <div class="list-stack">
          ${(state.quickMeals || []).map((qm) => `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${esc(qm.name)}</div>
                <div class="list-item-sub">${qm.totalKcal} kcal · 蛋白 ${qm.proteinG}g / 碳水 ${qm.carbsG}g / 脂肪 ${qm.fatG}g</div>
              </div>
              <button class="btn btn-sm btn-green" data-use-qm="${esc(qm.id)}" type="button">记入</button>
            </div>
          `).join('')}
        </div>
      `}
    `);
    els.modalSheet.querySelectorAll('[data-use-qm]').forEach((b) => {
      b.onclick = () => {
        const qm = state.quickMeals.find((x) => x.id === b.dataset.useQm);
        if (!qm) return;
        const now = new Date();
        ensureDayLog(ui.selectedDate).meals.push({
          id: 'm_' + Date.now(),
          mealType: qm.mealType || 'lunch',
          time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
          inputText: qm.name,
          items: qm.items || [{ name: qm.name, grams: 200, kcal: qm.totalKcal, proteinG: qm.proteinG, carbsG: qm.carbsG, fatG: qm.fatG }],
          totalKcal: qm.totalKcal, proteinG: qm.proteinG, carbsG: qm.carbsG, fatG: qm.fatG
        });
        persist();
        closeModal();
        showToast(`已秒记「${qm.name}」${qm.totalKcal} kcal`);
        render();
      };
    });
  }

  function openManualMealModal() {
    openModal(`
      <div class="card-title">✎ 手动记录饮食</div>
      <div class="grid-2">
        <div class="field">
          <label>餐次</label>
          <select id="manMealType" class="select">
            <option value="breakfast">早餐</option>
            <option value="lunch" selected>午餐</option>
            <option value="dinner">晚餐</option>
            <option value="snack">加餐</option>
          </select>
        </div>
        <div class="field">
          <label>热量 (kcal)</label>
          <input id="manKcal" class="input" type="number" placeholder="如 520" />
        </div>
      </div>
      <div class="field">
        <label>食物名称</label>
        <input id="manName" class="input" placeholder="如 鸡胸肉糙米饭" />
      </div>
      <div class="grid-3">
        <div class="field"><label>蛋白质 (g)</label><input id="manP" class="input" type="number" value="30" /></div>
        <div class="field"><label>碳水 (g)</label><input id="manC" class="input" type="number" value="50" /></div>
        <div class="field"><label>脂肪 (g)</label><input id="manF" class="input" type="number" value="14" /></div>
      </div>
      <button id="btnSaveManMeal" class="btn btn-green btn-full" type="button">保存记录</button>
    `);
    document.getElementById('btnSaveManMeal').onclick = () => {
      const name = document.getElementById('manName').value.trim() || '手动餐食';
      const kcal = Math.max(0, Math.round(Number(document.getElementById('manKcal').value) || 0));
      if (kcal <= 0) { showToast('请填写有效热量'); return; }
      const p = Math.max(0, Math.round(Number(document.getElementById('manP').value) || 0));
      const c = Math.max(0, Math.round(Number(document.getElementById('manC').value) || 0));
      const f = Math.max(0, Math.round(Number(document.getElementById('manF').value) || 0));
      const now = new Date();
      ensureDayLog(ui.selectedDate).meals.push({
        id: 'm_' + Date.now(),
        mealType: document.getElementById('manMealType').value,
        time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        inputText: name,
        items: [{ name, grams: 200, kcal, proteinG: p, carbsG: c, fatG: f }],
        totalKcal: kcal, proteinG: p, carbsG: c, fatG: f
      });
      persist();
      closeModal();
      showToast(`已记录 ${name} (${kcal} kcal)`);
      render();
    };
  }

  function openWorkoutCoachingModal(sched, targets) {
    openModal(`
      <div class="card-header" style="margin-bottom:2px;">
        <div>
          <div class="card-kicker">30 分钟结构化训练指导 · ${esc(sched.targetHrZone || '')}</div>
          <div class="card-title">${esc(sched.title)}</div>
        </div>
        <span class="badge badge-green">${targets.workoutDurationMin} 分钟</span>
      </div>
      <div class="coach-note" style="margin-top:0;"><strong>AI 教练建议：</strong>${esc(sched.coachReason)}</div>
      <div>
        <div class="card-kicker" style="margin-bottom:5px;">1. 热身激活 (3~5 分钟)</div>
        ${(sched.warmup || []).map((w) => `<div class="recipe-step">• ${esc(w)}</div>`).join('')}
      </div>
      <div>
        <div class="card-kicker" style="margin-bottom:6px;">2. 主训练细则</div>
        <div class="list-stack">
          ${(sched.mainBlocks || []).map((b) => `
            <div class="list-item" style="flex-direction:column; align-items:flex-start; gap:3px;">
              <div class="list-item-title">${esc(b.name)}</div>
              <div style="font-size:12.5px; color:var(--blue); font-weight:600;">${esc(b.detail)}</div>
              ${b.cue ? `<div class="list-item-sub">要点：${esc(b.cue)}</div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
      <div>
        <div class="card-kicker" style="margin-bottom:5px;">3. 冷身拉伸 (3~5 分钟)</div>
        ${(sched.cooldown || []).map((c) => `<div class="recipe-step">• ${esc(c)}</div>`).join('')}
      </div>
      ${sched.nutritionTip ? `<div class="coach-note" style="margin-top:0;">🥗 <strong>练后营养贴士：</strong>${esc(sched.nutritionTip)}</div>` : ''}
      <div class="btn-row">
        <button id="btnCoachGo" class="btn btn-green" type="button">▶ GO 立即开练</button>
        <button id="btnCoachClose" class="btn btn-gray" type="button">关闭</button>
      </div>
    `);
    document.getElementById('btnCoachGo').onclick = () => {
      closeModal();
      startLiveWorkoutFromType(sched.activityType, targets.workoutDurationMin);
    };
    document.getElementById('btnCoachClose').onclick = closeModal;
  }

  function openManualWorkoutCheckinModal(sched, targets) {
    const sports = Object.values(WorkoutTracker.SPORT_CATALOG);
    openModal(`
      <div class="card-title">✓ 运动打卡 / 手录手表实测数据</div>
      <div class="field">
        <label>运动项目</label>
        <select id="chkSportType" class="select">
          ${sports.map((s) => `<option value="${s.id}" ${s.id === sched.activityType ? 'selected' : ''}>${s.label}</option>`).join('')}
        </select>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>实际时长 (分钟)</label>
          <input id="chkMin" class="input" type="number" value="${targets.workoutDurationMin}" />
        </div>
        <div class="field">
          <label>消耗热量 (kcal，可填佳明实测)</label>
          <input id="chkBurn" class="input" type="number" value="${targets.burnTarget}" />
        </div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>距离 (km，选填)</label>
          <input id="chkDist" class="input" type="number" step="0.01" placeholder="如 5.0" />
        </div>
        <div class="field">
          <label>平均心率 (bpm，选填)</label>
          <input id="chkHr" class="input" type="number" placeholder="如 142" />
        </div>
      </div>
      <div class="field">
        <label>练后体感反馈（将影响 AI 明日排课强度）</label>
        <div class="chip-wrap" id="rpeChips">
          <button type="button" class="chip" data-rpe="easy">😌 轻松</button>
          <button type="button" class="chip active" data-rpe="good">💪 刚好</button>
          <button type="button" class="chip" data-rpe="hard">🥵 偏累</button>
        </div>
      </div>
      <button id="btnConfirmCheckin" class="btn btn-green btn-full" type="button">保存打卡记录</button>
    `);

    let rpe = 'good';
    document.getElementById('rpeChips').onclick = (e) => {
      const b = e.target.closest('[data-rpe]');
      if (!b) return;
      rpe = b.dataset.rpe;
      document.querySelectorAll('#rpeChips .chip').forEach((c) => c.classList.toggle('active', c === b));
    };

    const recalcBurn = () => {
      const t = document.getElementById('chkSportType').value;
      const m = Number(document.getElementById('chkMin').value) || 30;
      document.getElementById('chkBurn').value = WorkoutTracker.estimateWorkoutBurn({ activityType: t, durationMin: m, weightKg: targets.weightKg });
    };
    document.getElementById('chkSportType').onchange = recalcBurn;
    document.getElementById('chkMin').onchange = recalcBurn;

    document.getElementById('btnConfirmCheckin').onclick = () => {
      const actType = document.getElementById('chkSportType').value;
      const sport = WorkoutTracker.SPORT_CATALOG[actType];
      const mins = Math.max(1, Math.round(Number(document.getElementById('chkMin').value) || 30));
      const burn = Math.max(10, Math.round(Number(document.getElementById('chkBurn').value) || 200));
      const dist = parseFloat(document.getElementById('chkDist').value);
      const hr = parseInt(document.getElementById('chkHr').value, 10);

      ensureDayLog(ui.selectedDate).workouts.push({
        id: 'w_' + Date.now(),
        source: 'manual',
        activityType: actType,
        environment: sport ? sport.environment : 'indoor',
        title: sport ? sport.label : sched.title,
        plannedMin: targets.workoutDurationMin,
        actualMin: mins,
        burnKcal: burn,
        distanceKm: Number.isNaN(dist) ? null : dist,
        avgHr: Number.isNaN(hr) ? null : hr,
        rpe,
        completed: true
      });
      persist();
      closeModal();
      showToast(`运动打卡成功！消耗 ${burn} kcal`);
      render();
    };
  }

  function openGarminImportModal() {
    openModal(`
      <div class="card-title">⌚ 佳明 255 运动截图一键导入</div>
      <div style="font-size:12.5px; color:var(--text-secondary); line-height:1.5;">
        在 Garmin Connect 查看运动总结页并截图，上传后由 DeepSeek AI 自动识别<strong>运动类型、精准时长、手表实测大卡、配速、平均/最大心率与训练效果</strong>并覆盖入账。
      </div>
      <button id="btnPickGarminImg" class="btn btn-blue btn-full" type="button">📷 选择佳明运动总结截图</button>
      <div id="garminParseBox" class="hidden"></div>
    `);
    document.getElementById('btnPickGarminImg').onclick = () => {
      els.garminPhotoInput.value = '';
      els.garminPhotoInput.click();
    };
  }

  function openWorkoutDetailModal(dateStr, w) {
    openModal(`
      <div class="card-header">
        <div>
          <div class="card-kicker">${dateStr} · ${w.source === 'garmin_screenshot' ? '佳明 255 导入' : 'App 运动记录'}</div>
          <div class="card-title">${esc(w.title)}</div>
        </div>
        <span class="badge badge-green">${w.burnKcal} kcal</span>
      </div>
      ${w.routePoints && w.routePoints.length > 1 ? `
        <div style="border-radius:18px; overflow:hidden; height:180px;">
          ${Charts.renderGpsRouteSvg(w.routePoints, { width: 360, height: 180 })}
        </div>
      ` : ''}
      <div class="kpi-grid">
        <div class="kpi-tile"><div class="kpi-k">时长</div><div class="kpi-v">${w.actualMin || w.plannedMin || 30} 分钟</div></div>
        <div class="kpi-tile"><div class="kpi-k">消耗热量</div><div class="kpi-v">${w.burnKcal} kcal</div></div>
        ${w.distanceKm ? `<div class="kpi-tile"><div class="kpi-k">距离 / 配速</div><div class="kpi-v">${w.distanceKm} km ${w.avgPace || ''}</div></div>` : ''}
        ${w.avgHr ? `<div class="kpi-tile"><div class="kpi-k">心率 / 效果</div><div class="kpi-v">${w.avgHr} bpm ${w.trainingEffect || ''}</div></div>` : ''}
        ${w.totalVolumeKg ? `<div class="kpi-tile"><div class="kpi-k">力量总容量</div><div class="kpi-v">${w.totalVolumeKg} kg</div></div>` : ''}
        ${w.elevationGainM ? `<div class="kpi-tile"><div class="kpi-k">累计爬升</div><div class="kpi-v">${w.elevationGainM} m</div></div>` : ''}
      </div>
      <div class="btn-row">
        <button id="btnDeleteWorkout" class="btn btn-coral" type="button">删除记录</button>
        <button id="btnCloseWDetail" class="btn btn-gray" type="button">关闭</button>
      </div>
    `);
    document.getElementById('btnCloseWDetail').onclick = closeModal;
    document.getElementById('btnDeleteWorkout').onclick = () => {
      state.dailyLogs[dateStr].workouts = (state.dailyLogs[dateStr].workouts || []).filter((x) => x.id !== w.id);
      persist();
      closeModal();
      showToast('已删除该条运动记录');
      render();
    };
  }

  // ============================================================================
  // LIVE FULL-SCREEN WORKOUT TIMER & GPS TRACKER
  // ============================================================================
  function startLiveWorkoutFromType(activityType, plannedMin) {
    const sport = WorkoutTracker.SPORT_CATALOG[activityType] || WorkoutTracker.SPORT_CATALOG.outdoor_run;
    const weightKg = NutritionMath.getEffectiveWeightForDate(Storage.todayIso(), state.dailyLogs, state.profile.startWeightKg);
    ui.liveDimmed = false;
    ui.restTimerSec = 0;

    if (activityType === 'strength_training') {
      if (ui.selectedStrengthExercises.length === 0) {
        ui.activeTab = 'workout';
        ui.workoutSubTab = 'go';
        ui.selectedSportCategory = 'strength';
        render();
        showToast('请先在下方动作库勾选至少 1 个力量动作，再点击 GO 开练', 3000);
        return;
      }
      const seed = ui.selectedStrengthExercises;
      ui.liveStrengthState = seed.map((item) => {
        const ex = StrengthLibrary.EXERCISE_BY_ID[item.exerciseId] || StrengthLibrary.EXERCISES[0];
        const sets = [];
        for (let i = 0; i < (item.sets || 3); i++) {
          sets.push({
            weightKg: item.weightKg || ex.defaultWeightKg || 0,
            reps: item.reps || ex.defaultReps || 12,
            durationSec: item.durationSec || ex.defaultDurationSec || 45,
            isWarmup: false,
            completed: false
          });
        }
        return { exerciseId: ex.id, ex, sets };
      });
    } else {
      ui.liveStrengthState = null;
    }

    ui.liveController = GpsSession.createSessionController({
      activityType,
      weightKg,
      onTick: (snap) => renderLiveOverlay(snap, sport, plannedMin),
      onGpsError: (msg) => showToast(msg, 3500)
    });

    els.liveOverlay.classList.remove('hidden');
    ui.liveController.start();
  }

  function startRestCountdown(seconds) {
    ui.restTimerSec = seconds;
    if (ui.restTimerHandle) clearInterval(ui.restTimerHandle);
    ui.restTimerHandle = setInterval(() => {
      ui.restTimerSec -= 1;
      if (ui.restTimerSec <= 0) {
        clearInterval(ui.restTimerHandle);
        ui.restTimerHandle = null;
        ui.restTimerSec = 0;
        showToast('组间休息结束，准备下一组！');
      }
      if (ui.liveController) {
        renderLiveOverlay(ui.liveController.getSnapshot(), WorkoutTracker.SPORT_CATALOG[ui.liveController.getSnapshot().activityType], 30);
      }
    }, 1000);
  }

  function renderLiveOverlay(snap, sport, plannedMin) {
    els.liveOverlay.classList.toggle('dimmed', ui.liveDimmed);
    const isStrength = snap.activityType === 'strength_training';
    const isIncline = snap.activityType === 'treadmill_incline';
    const isStair = snap.activityType === 'stairmaster';
    const isSwim = snap.activityType === 'swimming';

    const strengthMetrics = isStrength && ui.liveStrengthState
      ? StrengthLibrary.calculateSessionStrengthMetrics(ui.liveStrengthState, state.profile.startWeightKg)
      : null;

    els.liveOverlay.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span class="badge ${snap.paused ? 'badge-amber' : 'badge-green'}">${snap.paused ? '已暂停' : '● 运动计时中'}</span>
          <span style="font-size:16px; font-weight:700; margin-left:6px;">${esc(sport.label)}</span>
        </div>
        <div style="display:flex; gap:6px;">
          ${sport.supportsGps ? `<button id="btnSimGps" class="btn btn-sm btn-white" type="button">模拟轨迹</button>` : ''}
          <button id="btnToggleDim" class="btn btn-sm btn-gray" type="button">${ui.liveDimmed ? '☀ 亮屏' : '🌙 暗屏保活'}</button>
        </div>
      </div>

      ${ui.restTimerSec > 0 ? `
        <div class="rest-banner">
          <span>⏱ 组间休息倒计时</span>
          <span>${ui.restTimerSec} 秒 <button id="btnSkipRest" class="btn btn-sm btn-white" style="margin-left:8px; padding:3px 8px;" type="button">跳过</button></span>
        </div>
      ` : ''}

      <div class="card" style="text-align:center;">
        <div class="card-kicker">已用时长（防休眠已开启）</div>
        <div class="timer-giant">${formatClock(snap.elapsedSec)}</div>
        <div class="kpi-grid" style="margin-top:12px;">
          <div class="kpi-tile">
            <div class="kpi-k">${sport.supportsGps ? '累计距离' : (isStrength ? '总训练容量' : '实时消耗')}</div>
            <div class="kpi-v">${sport.supportsGps ? snap.distanceKm.toFixed(2) + ' km' : (isStrength ? strengthMetrics.totalVolumeKg + ' kg' : snap.burnKcal + ' kcal')}</div>
          </div>
          <div class="kpi-tile">
            <div class="kpi-k">${sport.supportsGps ? (snap.activityType === 'hiking' ? '累计爬升 / 配速' : '平均配速') : (isStrength ? '已完成正式组' : '估算目标')}</div>
            <div class="kpi-v">${sport.supportsGps ? (snap.activityType === 'hiking' ? `${snap.elevationGainM}m · ${snap.avgPace}` : snap.avgPace) : (isStrength ? `${strengthMetrics.workingSets} 组` : `${plannedMin} 分钟`)}</div>
          </div>
        </div>
      </div>

      ${sport.supportsGps ? `
        <div class="card" style="padding:10px;">
          <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-secondary); margin-bottom:6px; padding:0 4px;">
            <span>实时矢量路线 (${snap.points.length} 采样点)</span>
            <span>状态：${{ waiting: '等待定位', locating: '搜索卫星中…', locked: 'GPS 已锁定', simulated: '模拟演示轨迹', error: '请保持前台/可点模拟轨迹' }[snap.gpsStatus] || snap.gpsStatus}</span>
          </div>
          <div style="border-radius:16px; overflow:hidden; height:190px;">
            ${Charts.renderGpsRouteSvg(snap.points, { width: 360, height: 190 })}
          </div>
        </div>
      ` : ''}

      ${isIncline ? `
        <div class="card">
          <div class="card-kicker" style="margin-bottom:8px;">跑步机实时参数（自动联动热量估算）</div>
          <div class="grid-2">
            <div class="field"><label>坡度 (%)</label><input id="liveIncline" class="input" type="number" value="${snap.params.inclinePct}" min="0" max="20" /></div>
            <div class="field"><label>速度 (km/h)</label><input id="liveSpeed" class="input" type="number" step="0.2" value="${snap.params.speedKmh}" min="2" max="16" /></div>
          </div>
        </div>
      ` : ''}

      ${isStair ? `
        <div class="card">
          <div class="field"><label>爬楼机挡位 (1~15)</label><input id="liveLevel" class="input" type="number" value="${snap.params.level}" min="1" max="15" /></div>
        </div>
      ` : ''}

      ${isSwim ? `
        <div class="card">
          <div class="field"><label>泳池总距离 (米，可游完填写)</label><input id="liveSwimMeters" class="input" type="number" step="50" placeholder="如 1000" /></div>
        </div>
      ` : ''}

      ${isStrength && ui.liveStrengthState ? `
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${ui.liveStrengthState.map((item, eIdx) => `
            <div class="card" style="padding:13px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                <span style="font-weight:700; font-size:14.5px; min-width:0; flex:1;">${esc(item.ex.name)}</span>
                <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                  <button type="button" class="btn btn-sm btn-gray btn-pill" style="padding:4px 9px; font-size:11.5px;" data-live-demo="${item.ex.id}">🎬 动图</button>
                  <span class="badge ${item.ex.equipment === 'bodyweight' ? 'badge-green' : 'badge-blue'}">${item.ex.equipment === 'bodyweight' ? '徒手' : '哑铃'}</span>
                </div>
              </div>
              <div style="font-size:11.5px; color:var(--text-secondary); margin-bottom:6px;">${esc(item.ex.cue)}</div>
              ${item.sets.map((s, sIdx) => `
                <div class="set-row">
                  <button type="button" class="set-tag ${s.isWarmup ? 'warmup' : ''}" data-set-w="${eIdx}|${sIdx}" title="点击切换热身组/正式组">${s.isWarmup ? 'W' : (sIdx + 1)}</button>
                  ${item.ex.recordType === 'weight_reps'
                    ? `<input class="input" style="padding:6px 8px; font-size:13px;" type="number" step="0.5" value="${s.weightKg}" data-set-kg="${eIdx}|${sIdx}" aria-label="重量kg" />
                       <input class="input" style="padding:6px 8px; font-size:13px;" type="number" value="${s.reps}" data-set-reps="${eIdx}|${sIdx}" aria-label="次数" />`
                    : (item.ex.recordType === 'duration_sec'
                      ? `<span style="font-size:12px; color:var(--text-secondary);">静力计时</span>
                         <input class="input" style="padding:6px 8px; font-size:13px;" type="number" value="${s.durationSec}" data-set-sec="${eIdx}|${sIdx}" aria-label="秒数" />`
                      : `<span style="font-size:12px; color:var(--text-secondary);">自重徒手</span>
                         <input class="input" style="padding:6px 8px; font-size:13px;" type="number" value="${s.reps}" data-set-reps="${eIdx}|${sIdx}" aria-label="次数" />`)
                  }
                  <button type="button" class="set-check ${s.completed ? 'done' : ''}" data-set-done="${eIdx}|${sIdx}">✓</button>
                </div>
              `).join('')}
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div class="btn-row" style="margin-top:auto; padding-top:8px;">
        <button id="btnLivePause" class="btn btn-white" type="button">${snap.paused ? '▶ 继续' : '⏸ 暂停'}</button>
        <button id="btnLiveFinish" class="btn btn-green" type="button">✓ 结束并保存</button>
        <button id="btnLiveCancel" class="btn btn-coral" style="flex:0.6;" type="button">放弃</button>
      </div>
    `;

    const simBtn = document.getElementById('btnSimGps');
    if (simBtn) simBtn.onclick = () => { ui.liveController.startSimulatedRoute(); showToast('已开启模拟户外 GPS 轨迹演示'); };
    document.getElementById('btnToggleDim').onclick = () => { ui.liveDimmed = !ui.liveDimmed; renderLiveOverlay(ui.liveController.getSnapshot(), sport, plannedMin); };
    const skipRest = document.getElementById('btnSkipRest');
    if (skipRest) skipRest.onclick = () => { if (ui.restTimerHandle) clearInterval(ui.restTimerHandle); ui.restTimerSec = 0; renderLiveOverlay(ui.liveController.getSnapshot(), sport, plannedMin); };

    const incEl = document.getElementById('liveIncline');
    if (incEl) incEl.onchange = () => ui.liveController.updateParams({ inclinePct: Number(incEl.value) });
    const spdEl = document.getElementById('liveSpeed');
    if (spdEl) spdEl.onchange = () => ui.liveController.updateParams({ speedKmh: Number(spdEl.value) });
    const lvlEl = document.getElementById('liveLevel');
    if (lvlEl) lvlEl.onchange = () => ui.liveController.updateParams({ level: Number(lvlEl.value) });

    if (isStrength && ui.liveStrengthState) {
      els.liveOverlay.querySelectorAll('[data-live-demo]').forEach((b) => {
        b.onclick = () => openExerciseDemoModal(b.dataset.liveDemo, { fromLive: true });
      });
      els.liveOverlay.querySelectorAll('[data-set-w]').forEach((b) => {
        b.onclick = () => {
          const [ei, si] = b.dataset.setW.split('|').map(Number);
          ui.liveStrengthState[ei].sets[si].isWarmup = !ui.liveStrengthState[ei].sets[si].isWarmup;
          renderLiveOverlay(ui.liveController.getSnapshot(), sport, plannedMin);
        };
      });
      els.liveOverlay.querySelectorAll('[data-set-kg]').forEach((inp) => {
        inp.onchange = () => { const [ei, si] = inp.dataset.setKg.split('|').map(Number); ui.liveStrengthState[ei].sets[si].weightKg = Number(inp.value) || 0; };
      });
      els.liveOverlay.querySelectorAll('[data-set-reps]').forEach((inp) => {
        inp.onchange = () => { const [ei, si] = inp.dataset.setReps.split('|').map(Number); ui.liveStrengthState[ei].sets[si].reps = Number(inp.value) || 0; };
      });
      els.liveOverlay.querySelectorAll('[data-set-sec]').forEach((inp) => {
        inp.onchange = () => { const [ei, si] = inp.dataset.setSec.split('|').map(Number); ui.liveStrengthState[ei].sets[si].durationSec = Number(inp.value) || 0; };
      });
      els.liveOverlay.querySelectorAll('[data-set-done]').forEach((b) => {
        b.onclick = () => {
          const [ei, si] = b.dataset.setDone.split('|').map(Number);
          const s = ui.liveStrengthState[ei].sets[si];
          s.completed = !s.completed;
          if (s.completed) startRestCountdown(45);
          renderLiveOverlay(ui.liveController.getSnapshot(), sport, plannedMin);
        };
      });
    }

    document.getElementById('btnLivePause').onclick = () => {
      if (snap.paused) ui.liveController.resume(); else ui.liveController.pause();
    };
    document.getElementById('btnLiveCancel').onclick = () => {
      if (ui.restTimerHandle) clearInterval(ui.restTimerHandle);
      ui.liveController.stop();
      ui.liveController = null;
      els.liveOverlay.classList.add('hidden');
    };
    document.getElementById('btnLiveFinish').onclick = () => {
      const swimMeters = document.getElementById('liveSwimMeters') ? Number(document.getElementById('liveSwimMeters').value) || 0 : 0;
      if (ui.restTimerHandle) clearInterval(ui.restTimerHandle);
      const finalSnap = ui.liveController.stop();
      ui.liveController = null;
      els.liveOverlay.classList.add('hidden');

      const durationMin = Math.max(1, Math.round(finalSnap.elapsedSec / 60));
      let burnKcal = finalSnap.burnKcal;
      let totalVolumeKg = null;
      let strengthExercises = null;

      if (isStrength && ui.liveStrengthState) {
        const sm = StrengthLibrary.calculateSessionStrengthMetrics(ui.liveStrengthState, state.profile.startWeightKg);
        totalVolumeKg = sm.totalVolumeKg;
        burnKcal = Math.max(burnKcal, sm.estBurnKcal);
        strengthExercises = ui.liveStrengthState.map((item) => ({
          exerciseId: item.exerciseId,
          sets: item.sets.filter((s) => s.completed)
        })).filter((x) => x.sets.length > 0);
      } else if (burnKcal < 10) {
        burnKcal = WorkoutTracker.estimateWorkoutBurn({ activityType: finalSnap.activityType, durationMin, weightKg: state.profile.startWeightKg });
      }

      const distanceKm = isSwim && swimMeters > 0 ? Number((swimMeters / 1000).toFixed(2)) : (finalSnap.distanceKm > 0 ? finalSnap.distanceKm : null);
      ensureDayLog(Storage.todayIso()).workouts.push({
        id: 'w_' + Date.now(),
        source: sport.supportsGps ? 'gps_timer' : 'timer',
        activityType: finalSnap.activityType,
        environment: sport.environment,
        title: sport.label,
        plannedMin,
        actualMin: durationMin,
        burnKcal,
        distanceKm,
        elevationGainM: finalSnap.elevationGainM || null,
        avgPace: distanceKm ? finalSnap.avgPace : null,
        totalVolumeKg,
        strengthExercises,
        routePoints: finalSnap.simplifiedRoute || [],
        rpe: 'good',
        completed: true
      });
      persist();
      showToast(`已完成「${sport.label}」，消耗 ${burnKcal} kcal！`);
      render();
    };
  }

  // ============================================================================
  // SETTINGS MODAL
  // ============================================================================
  function openSettingsModal() {
    const ai = state.aiSettings;
    const p = state.profile;
    openModal(`
      <div class="card-title">⚙ 设置 · DeepSeek AI 与个人档案</div>

      <div class="field">
        <label>DeepSeek 模型快捷切换</label>
        <div class="segmented" id="dsModelSwitch">
          <button type="button" class="segmented-btn ${ai.model !== 'deepseek-v4-pro' ? 'active' : ''}" data-ds-model="deepseek-flash">V4.1 Flash（极速 · 推荐）</button>
          <button type="button" class="segmented-btn ${ai.model === 'deepseek-v4-pro' ? 'active' : ''}" data-ds-model="deepseek-v4-pro">V4 Pro（深度复盘）</button>
        </div>
      </div>

      <div class="field">
        <label>API Key（仅存本机）</label>
        <input id="setApiKey" class="input" type="password" value="${esc(ai.apiKey)}" placeholder="填入 DeepSeek API Key (sk-...)" />
      </div>
      <div class="grid-2">
        <div class="field">
          <label>接口 Base URL</label>
          <input id="setBaseUrl" class="input" value="${esc(ai.baseUrl)}" placeholder="https://api.deepseek.com" />
        </div>
        <div class="field">
          <label>模型名称</label>
          <input id="setModel" class="input" value="${esc(ai.model)}" placeholder="deepseek-flash" />
        </div>
      </div>
      <div class="btn-row">
        <button id="btnProbeModels" class="btn btn-sm btn-gray" type="button">🔍 检测模型</button>
        <button id="btnTestAi" class="btn btn-sm btn-white" type="button">测试连接</button>
        <button id="btnSaveSettings" class="btn btn-sm btn-blue" type="button">保存设置</button>
      </div>
      <div id="aiTestStatus" class="hidden" style="font-size:12px; padding:8px 10px; border-radius:10px; line-height:1.45;"></div>
      <div id="modelPickerRow" class="chip-wrap hidden"></div>

      <div class="divider"></div>
      <div class="card-kicker">减脂目标与计划起止日期</div>
      <div class="grid-2">
        <div class="field"><label>起始日期</label><input id="setStartDate" class="input" type="date" value="${esc(p.startDate || Storage.todayIso())}" /></div>
        <div class="field"><label>结束日期</label><input id="setEndDate" class="input" type="date" value="${esc(p.targetEndDate || NutritionMath.addDays(p.startDate || Storage.todayIso(), 84))}" /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>目标体重 (kg)</label><input id="setTargetW" class="input" type="number" step="0.1" value="${p.targetWeightKg || ''}" /></div>
        <div class="field"><label>目标体脂率 %（选填）</label><input id="setTargetBf" class="input" type="number" step="0.1" placeholder="如 16.0" value="${p.targetBodyFatPct != null ? p.targetBodyFatPct : ''}" /></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>日常运动分钟</label><input id="setMins" class="input" type="number" value="${p.dailyWorkoutMinutes || ''}" /></div>
        <div class="field"><label>超标分摊天数</label><input id="setSpread" class="input" type="number" min="3" max="5" value="${p.defaultSpreadDays || 3}" /></div>
      </div>
      <div id="timelinePreviewBox" style="font-size:12px; padding:8px 10px; border-radius:10px; line-height:1.45; background:var(--card-subtle); color:var(--text-secondary);"></div>
      <button id="btnSaveAndAiReplan" class="btn btn-green btn-full btn-sm" type="button">✦ 保存周期并让 DeepSeek 重新分配每日饮食与运动</button>

      <div class="divider"></div>
      <div class="card-kicker">数据备份与重置</div>
      <label style="display:flex; align-items:center; gap:6px; font-size:12px; color:var(--text-secondary);">
        <input id="chkExportKey" type="checkbox" /> 导出 JSON 备份时包含 API Key（默认脱敏不包含）
      </label>
      <div class="btn-row">
        <button id="btnExportJson" class="btn btn-sm btn-gray" type="button">导出 JSON 备份</button>
        <button id="btnImportJson" class="btn btn-sm btn-gray" type="button">恢复 JSON</button>
        <button id="btnExportCsv" class="btn btn-sm btn-gray" type="button">导出 CSV</button>
      </div>
      <button id="btnResetAll" class="btn btn-sm btn-coral btn-full" type="button">清空全部数据并重新建档</button>
    `);

    const collectAi = () => ({
      protocol: 'openai',
      apiKey: document.getElementById('setApiKey').value.trim(),
      baseUrl: document.getElementById('setBaseUrl').value.trim() || 'https://api.deepseek.com',
      model: document.getElementById('setModel').value.trim() || 'deepseek-flash'
    });

    const showAiStatus = (text, kind) => {
      const box = document.getElementById('aiTestStatus');
      if (!box) return;
      box.classList.remove('hidden');
      box.textContent = text;
      if (kind === 'ok') {
        box.style.background = 'var(--green-soft)';
        box.style.color = 'var(--green-dark)';
      } else if (kind === 'err') {
        box.style.background = 'var(--coral-soft)';
        box.style.color = 'var(--coral)';
      } else {
        box.style.background = 'var(--blue-soft)';
        box.style.color = 'var(--blue)';
      }
    };

    document.getElementById('dsModelSwitch').onclick = (e) => {
      const b = e.target.closest('[data-ds-model]');
      if (!b) return;
      document.getElementById('setModel').value = b.dataset.dsModel;
      document.querySelectorAll('#dsModelSwitch .segmented-btn').forEach((btn) => btn.classList.toggle('active', btn === b));
      showAiStatus(`已切换模型为 ${b.dataset.dsModel}，点击「保存设置」即可生效`, 'info');
    };

    document.getElementById('btnProbeModels').onclick = async () => {
      const btn = document.getElementById('btnProbeModels');
      const row = document.getElementById('modelPickerRow');
      btn.disabled = true;
      btn.textContent = '检测中...';
      row.classList.remove('hidden');
      row.innerHTML = '';
      showAiStatus('正在检测 DeepSeek 可用模型与响应速度...', 'info');

      const renderProbeChips = (results) => {
        row.innerHTML = results.map((r) => `
          <button type="button" class="chip" data-pick-model="${esc(r.model)}" style="${r.ok
            ? 'background:var(--green-soft); border-color:var(--green); color:var(--green-dark);'
            : 'background:var(--coral-soft); border-color:rgba(255,59,48,0.3); color:var(--coral); opacity:0.75;'
          }">${r.ok ? '✅' : '❌'} ${esc(r.model)} (${esc(r.reason)})</button>
        `).join('');
      };

      try {
        const results = await GeminiClient.probeWorkingModels(collectAi(), ({ testing, results: partial }) => {
          renderProbeChips(partial);
          if (testing) showAiStatus(`正在测试模型：${testing}...`, 'info');
        });
        renderProbeChips(results);
        row.onclick = (e) => {
          const b = e.target.closest('[data-pick-model]');
          if (!b) return;
          document.getElementById('setModel').value = b.dataset.pickModel;
          showAiStatus(`已选中模型：${b.dataset.pickModel}，点击「保存设置」即可生效`, 'ok');
        };
        const working = results.filter((r) => r.ok).sort((a, b) => a.elapsedSec - b.elapsedSec);
        if (working.length > 0) {
          document.getElementById('setModel').value = working[0].model;
          showAiStatus(`✅ 检测到 ${working.length} 个可连模型！已自动选中最快的 ${working[0].model} (${working[0].elapsedSec}s)`, 'ok');
        } else {
          showAiStatus('❌ 未检测到可连模型，请检查 API Key 或网络状态', 'err');
        }
      } catch (err) {
        showAiStatus(`❌ 检测失败：${err.message}`, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔍 检测模型';
      }
    };

    document.getElementById('btnTestAi').onclick = async () => {
      const btn = document.getElementById('btnTestAi');
      btn.disabled = true;
      btn.textContent = '测试中...';
      showAiStatus('正在测试 DeepSeek 接口连通性...', 'info');
      try {
        const res = await GeminiClient.testConnection(collectAi());
        showAiStatus(`✅ ${res.message}（模型：${collectAi().model}）`, 'ok');
        showToast(`✅ ${res.message}`);
      } catch (err) {
        showAiStatus(`❌ ${err.message}`, 'err');
        showToast('❌ 连接失败', 3000);
      } finally {
        btn.disabled = false;
        btn.textContent = '测试连接';
      }
    };

    const curWeightNow = NutritionMath.getEffectiveWeightForDate(Storage.todayIso(), state.dailyLogs, state.profile.startWeightKg);

    const refreshTimelinePreview = () => {
      const box = document.getElementById('timelinePreviewBox');
      if (!box) return;
      const sd = document.getElementById('setStartDate').value || Storage.todayIso();
      const ed = document.getElementById('setEndDate').value || NutritionMath.addDays(sd, 84);
      const tw = Number(document.getElementById('setTargetW').value) || state.profile.targetWeightKg;
      if (ed <= sd) {
        box.style.background = 'var(--coral-soft)';
        box.style.color = 'var(--coral)';
        box.textContent = '⚠ 结束日期必须晚于起始日期';
        return;
      }
      const tl = PlanEngine.evaluateTimelineBudget({ ...state.profile, startDate: sd, targetEndDate: ed, targetWeightKg: tw }, curWeightNow, Storage.todayIso());
      if (tl.isAggressive) {
        box.style.background = 'var(--amber-soft)';
        box.style.color = '#9A5200';
        box.textContent = `周期共 ${tl.totalDays} 天（剩余 ${tl.remainingDays} 天），还需减 ${tl.lossNeededKg} kg → 原需日均缺口 ${tl.rawRequiredDailyDeficit} kcal/天，偏激进；系统与 AI 会按安全底线上限（750 kcal/天）稳健分配。`;
      } else {
        box.style.background = 'var(--green-soft)';
        box.style.color = 'var(--green-dark)';
        box.textContent = `周期共 ${tl.totalDays} 天（剩余 ${tl.remainingDays} 天），还需减 ${tl.lossNeededKg} kg → 建议日均净缺口 ${tl.desiredDailyDeficit} kcal/天（科学健康节奏）。`;
      }
    };
    ['setStartDate', 'setEndDate', 'setTargetW'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', refreshTimelinePreview);
    });
    refreshTimelinePreview();

    const applyProfileEdits = () => {
      const sd = document.getElementById('setStartDate').value || state.profile.startDate;
      const ed = document.getElementById('setEndDate').value || state.profile.targetEndDate;
      if (ed <= sd) {
        showToast('结束日期必须晚于起始日期');
        return false;
      }
      const prevKey = `${state.profile.targetWeightKg}|${state.profile.startDate}|${state.profile.targetEndDate}|${state.profile.dailyWorkoutMinutes}`;
      state.aiSettings = collectAi();
      state.profile.startDate = sd;
      state.profile.targetEndDate = ed;
      state.profile.targetWeightKg = Number(document.getElementById('setTargetW').value) || state.profile.targetWeightKg;
      const tBfRaw = document.getElementById('setTargetBf').value.trim();
      const tBfVal = parseFloat(tBfRaw);
      state.profile.targetBodyFatPct = (tBfRaw !== '' && !Number.isNaN(tBfVal) && tBfVal > 3 && tBfVal < 70) ? Number(tBfVal.toFixed(1)) : null;
      state.profile.dailyWorkoutMinutes = Math.max(15, Math.min(90, Number(document.getElementById('setMins').value) || 30));
      state.profile.defaultSpreadDays = Math.max(3, Math.min(5, Number(document.getElementById('setSpread').value) || 3));
      const nextKey = `${state.profile.targetWeightKg}|${state.profile.startDate}|${state.profile.targetEndDate}|${state.profile.dailyWorkoutMinutes}`;
      if (prevKey !== nextKey) {
        state.activePlan = PlanEngine.generateLocalLongTermPlan({ ...state.profile, startWeightKg: curWeightNow }, Storage.todayIso());
      }
      persist();
      return true;
    };

    document.getElementById('btnSaveSettings').onclick = () => {
      if (!applyProfileEdits()) return;
      closeModal();
      showToast('设置已保存，每日饮食预算与运动周期已更新');
      render();
    };

    document.getElementById('btnSaveAndAiReplan').onclick = async () => {
      if (!applyProfileEdits()) return;
      const btn = document.getElementById('btnSaveAndAiReplan');
      const today = Storage.todayIso();
      const dates14 = NutritionMath.getDateRange(today, 14);
      const recentSummaries = dates14.map((d) => NutritionMath.calculateDailyLedger(d, { profile: state.profile, dailyLogs: state.dailyLogs }));
      const muscleMap = StrengthLibrary.computeMuscleRecoveryMap(today, state.dailyLogs);
      const floor = NutritionMath.calculateCalorieFloor(state.profile, curWeightNow);
      const fallback = PlanEngine.generateLocalLongTermPlan({ ...state.profile, startWeightKg: curWeightNow }, today);

      if (!hasAiKey()) {
        state.activePlan = fallback;
        persist();
        closeModal();
        showToast('已按新周期本地重算计划（填入 API Key 可启用 DeepSeek 重算）');
        render();
        return;
      }

      btn.disabled = true;
      btn.textContent = 'DeepSeek 正在按新起止日期重新分配计划...';
      try {
        const nextPlan = await GeminiClient.generateOrReviewPlan({
          aiSettings: state.aiSettings,
          profile: { ...state.profile, currentWeightKg: curWeightNow },
          recentSummaries,
          muscleMap,
          calorieFloor: floor,
          fallbackPlan: fallback
        });
        state.activePlan = nextPlan;
        state.planAdjustments.unshift({ date: today, source: 'ai', title: `按新周期(${state.profile.startDate}~${state.profile.targetEndDate})重算`, summary: nextPlan.reviewSummary });
        persist();
        closeModal();
        showToast('✅ DeepSeek 已按新目标体重和起止日期重新分配每日饮食与运动！');
        render();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '✦ 保存周期并让 DeepSeek 重新分配每日饮食与运动';
        showAiStatus(`❌ AI 重算失败：${err.message}`, 'err');
      }
    };

    document.getElementById('btnExportJson').onclick = () => {
      const inc = document.getElementById('chkExportKey').checked;
      Storage.triggerDownload(`定制减肥计划_备份_${Storage.todayIso()}.json`, Storage.exportJsonBackup(state, inc), 'application/json');
      showToast('已导出 JSON 备份');
    };
    document.getElementById('btnImportJson').onclick = () => { els.backupRestoreInput.value = ''; els.backupRestoreInput.click(); };
    document.getElementById('btnExportCsv').onclick = () => {
      Storage.triggerDownload(`定制减肥计划_数据_${Storage.todayIso()}.csv`, Storage.exportDailyCsv(state), 'text/csv;charset=utf-8');
      showToast('已导出 CSV');
    };
    document.getElementById('btnResetAll').onclick = () => {
      if (!confirm('确定清空全部本地记录并回到初始建档页？')) return;
      state = Storage.createEmptyState();
      ui.selectedStrengthExercises = [];
      persist();
      closeModal();
      render();
    };
  }

  // ============================================================================
  // GLOBAL FILE INPUT LISTENERS
  // ============================================================================
  els.mealPhotoInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const comp = await MediaDB.compressImageFile(file, 1024, 0.78);
      ui.pendingMealPhoto = { ...comp, file };
      const wrap = document.getElementById('mealPhotoPreviewWrap');
      const img = document.getElementById('mealPhotoPreviewImg');
      if (wrap && img) {
        img.src = comp.dataUrl;
        wrap.classList.remove('hidden');
      }
      showToast('照片已就绪，点击「让 Gemini 拆解热量」开始识别');
    } catch (err) {
      showToast('图片处理失败：' + err.message);
    }
  });

  els.garminPhotoInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const box = document.getElementById('garminParseBox');
    if (box) { box.classList.remove('hidden'); box.innerHTML = '<div style="text-align:center; padding:12px; font-size:13px;">正在解析佳明 255 截图...</div>'; }
    try {
      const comp = await MediaDB.compressImageFile(file, 1024, 0.8);
      let g;
      if (hasAiKey()) {
        g = await GeminiClient.analyzeGarminScreenshot({ aiSettings: state.aiSettings, imageBase64: comp.base64, mimeType: comp.mimeType });
      } else {
        g = {
          activityType: 'outdoor_run', title: '佳明 255 户外跑步（本地演示解析）', date: ui.selectedDate,
          durationMin: 32, burnKcal: 336, distanceKm: 5.15, avgPace: "6'12\"", avgHr: 145, maxHr: 161,
          trainingEffect: '有氧 3.2', recoveryNote: '心率控制理想，填入 Gemini Key 后即可真实读取截图数值。'
        };
      }
      if (box) {
        box.innerHTML = `
          <div class="divider"></div>
          <div class="card-title" style="font-size:15px;">${esc(g.title)}</div>
          <div class="kpi-grid">
            <div class="kpi-tile"><div class="kpi-k">时长 / 消耗</div><div class="kpi-v">${g.durationMin}分 · ${g.burnKcal} kcal</div></div>
            <div class="kpi-tile"><div class="kpi-k">心率 / 距离</div><div class="kpi-v">${g.avgHr || '--'} bpm · ${g.distanceKm || '--'} km</div></div>
          </div>
          ${g.recoveryNote ? `<div class="coach-note">${esc(g.recoveryNote)}</div>` : ''}
          <button id="btnConfirmGarmin" class="btn btn-green btn-full" style="margin-top:10px;" type="button">确认导入并覆盖今日消耗</button>
        `;
        document.getElementById('btnConfirmGarmin').onclick = () => {
          const targetDate = g.date || ui.selectedDate;
          ensureDayLog(targetDate).workouts.push({
            id: 'w_garmin_' + Date.now(),
            source: 'garmin_screenshot',
            activityType: g.activityType,
            environment: WorkoutTracker.SPORT_CATALOG[g.activityType]?.environment || 'outdoor',
            title: g.title,
            plannedMin: state.profile.dailyWorkoutMinutes || 30,
            actualMin: g.durationMin,
            burnKcal: g.burnKcal,
            distanceKm: g.distanceKm,
            avgPace: g.avgPace,
            avgHr: g.avgHr,
            maxHr: g.maxHr,
            trainingEffect: g.trainingEffect,
            rpe: 'good',
            completed: true
          });
          persist();
          closeModal();
          showToast(`已导入佳明记录（实测 ${g.burnKcal} kcal）`);
          render();
        };
      }
    } catch (err) {
      showToast('佳明截图识别失败：' + err.message, 3600);
    }
  });

  els.backupRestoreInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state = Storage.parseJsonBackup(reader.result, state);
        persist();
        closeModal();
        showToast('JSON 备份恢复成功！');
        render();
      } catch (err) {
        showToast('恢复失败：' + err.message);
      }
    };
    reader.readAsText(file);
  });

  // ============================================================================
  // NAVIGATION & MAIN RENDER
  // ============================================================================
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.activeTab = btn.dataset.tab;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  els.fab.addEventListener('click', () => openMealAiModal('text'));

  function render() {
    if (!state.onboarded) {
      renderOnboarding();
      return;
    }
    els.dock.classList.remove('hidden');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === ui.activeTab);
    });

    const ctx = computeContext();
    if (ui.activeTab === 'today') renderTodayTab(ctx);
    else if (ui.activeTab === 'diet') renderDietTab(ctx);
    else if (ui.activeTab === 'workout') renderWorkoutTab(ctx);
    else if (ui.activeTab === 'trends') renderTrendsTab(ctx);
    if (ExerciseDemos) ExerciseDemos.startAnimationLoop();
  }

  // Support ?demo=1 (and optional ?tab=today|diet|workout|trends&sub=...) for instant browser trial preview
  try {
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('demo') === '1' && !state.onboarded) {
      state = Storage.createDemoState();
      persist();
    }
    const qTab = params.get('tab');
    if (['today', 'diet', 'workout', 'trends'].includes(qTab)) ui.activeTab = qTab;
    const qSub = params.get('sub');
    if (qSub === 'plan' && ui.activeTab === 'diet') ui.dietSubTab = 'plan';
    if (qSub === 'plan' && ui.activeTab === 'workout') ui.workoutSubTab = 'plan';
    const qSport = params.get('sport');
    if (qSport) ui.selectedSportCategory = qSport;
  } catch (_e) {
    // ignore URL parsing on restricted hosts
  }

  render();
}(typeof globalThis !== 'undefined' ? globalThis : this));
