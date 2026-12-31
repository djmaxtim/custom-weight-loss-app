(function (root) {
  'use strict';

  const STORAGE_KEY = 'custom_weight_loss_app_state_v1';
  const SCHEMA_VERSION = 1;

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function createDefaultQuickMeals() {
    return [
      { id: 'qm_egg_milk', name: '水煮蛋2个 + 低脂奶250ml', mealType: 'breakfast', totalKcal: 260, proteinG: 21, carbsG: 13, fatG: 14, items: [{ name: '水煮蛋', grams: 100, kcal: 144, proteinG: 13, carbsG: 1, fatG: 10 }, { name: '低脂牛奶', grams: 250, kcal: 116, proteinG: 8, carbsG: 12, fatG: 4 }] },
      { id: 'qm_chicken_bowl', name: '轻食鸡胸肉糙米沙拉碗', mealType: 'lunch', totalKcal: 540, proteinG: 46, carbsG: 52, fatG: 16, items: [{ name: '香煎鸡胸肉', grams: 150, kcal: 245, proteinG: 39, carbsG: 0, fatG: 5 }, { name: '藜麦糙米饭', grams: 130, kcal: 155, proteinG: 4, carbsG: 33, fatG: 2 }, { name: '牛油果与西兰花', grams: 180, kcal: 140, proteinG: 3, carbsG: 19, fatG: 9 }] },
      { id: 'qm_beef_noodle', name: '清汤牛肉面（2/3碗）+ 卤蛋', mealType: 'lunch', totalKcal: 555, proteinG: 33, carbsG: 66, fatG: 17, items: [{ name: '清汤牛肉面（2/3碗）', grams: 320, kcal: 470, proteinG: 26, carbsG: 65, fatG: 11 }, { name: '卤蛋', grams: 55, kcal: 85, proteinG: 7, carbsG: 1, fatG: 6 }] },
      { id: 'qm_fish_dinner', name: '清蒸巴沙鱼豆腐 + 蔬菜', mealType: 'dinner', totalKcal: 420, proteinG: 42, carbsG: 28, fatG: 13, items: [{ name: '巴沙鱼柳', grams: 180, kcal: 162, proteinG: 29, carbsG: 0, fatG: 4 }, { name: '嫩豆腐', grams: 150, kcal: 85, proteinG: 9, carbsG: 3, fatG: 4 }, { name: '蒸南瓜与菠菜', grams: 280, kcal: 173, proteinG: 4, carbsG: 25, fatG: 5 }] }
    ];
  }

  function getDefaultAiSettings() {
    const local = (root.FitLocalSecrets && typeof root.FitLocalSecrets === 'object') ? root.FitLocalSecrets : null;
    const key = local && local.apiKey ? String(local.apiKey).trim() : '';
    return {
      protocol: (local && local.protocol) || 'openai',
      apiKey: key,
      baseUrl: (local && local.baseUrl) || 'https://api.deepseek.com',
      model: (local && local.model) || 'deepseek-flash'
    };
  }

  function createEmptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      onboarded: false,
      profile: {
        gender: '',
        age: null,
        heightCm: null,
        startWeightKg: null,
        targetWeightKg: null,
        startBodyFatPct: null,
        targetBodyFatPct: null,
        neatFactor: 1.2,
        proteinPerKgTarget: 1.6,
        dailyWorkoutMinutes: null,
        equipment: [],
        defaultSpreadDays: 3,
        monthlyGoals: {},
        dietPreferences: { cookingStyle: 'home_quick', dislikes: '', mealsPerDay: 3 },
        startDate: '',
        targetEndDate: ''
      },
      aiSettings: getDefaultAiSettings(),
      activePlan: null,
      amortizationModeOverrides: {},
      dailyLogs: {},
      mealPlans: {},
      groceryChecked: {},
      quickMeals: [],
      strengthRoutines: [],
      planAdjustments: []
    };
  }

  function createDemoState() {
    const NutritionMath = root.FitCore.NutritionMath;
    const PlanEngine = root.FitCore.PlanEngine;
    const MealPlanner = root.FitCore.MealPlanner;
    const StrengthLibrary = root.FitCore.StrengthLibrary;
    const today = todayIso();
    const startDate = NutritionMath.addDays(today, -13);

    const state = createEmptyState();
    state.onboarded = true;
    state.profile.gender = 'male';
    state.profile.age = 30;
    state.profile.heightCm = 175;
    state.profile.dailyWorkoutMinutes = 30;
    state.profile.equipment = ['outdoor_run', 'stairmaster', 'treadmill_run', 'treadmill_incline', 'strength_training'];
    state.profile.monthlyGoals = { run: 30, incline: 12, stairmaster: 10, strength: 12, swimming: 10, hiking: 20, walking: 40, cycling: 60 };
    state.profile.startDate = startDate;
    state.profile.targetEndDate = NutritionMath.addDays(startDate, 84);
    state.profile.startWeightKg = 70.4;
    state.profile.targetWeightKg = 64.0;
    state.quickMeals = createDefaultQuickMeals();
    state.strengthRoutines = StrengthLibrary ? JSON.parse(JSON.stringify(StrengthLibrary.DEFAULT_ROUTINES)) : [];
    state.activePlan = PlanEngine.generateLocalLongTermPlan(state.profile, startDate);

    // Seed 14 days of realistic downward weight trend, meals, workouts (including GPS route & strength exercises)
    const weights = [70.4, 70.2, 70.3, 69.9, 69.7, 69.8, 69.5, 69.3, 69.1, 69.2, 68.9, 68.7, 68.6, 68.4];
    const baseBudget = state.activePlan.baseDailyCalorieTarget;

    for (let i = 0; i < 14; i++) {
      const d = NutritionMath.addDays(startDate, i);
      const isYesterday = (i === 12);
      const isToday = (i === 13);
      const scheduled = PlanEngine.getScheduledWorkoutForDate(d, state.activePlan);

      const meals = [];
      if (isToday) {
        meals.push(
          { id: 'm_' + i + '_b', mealType: 'breakfast', time: '08:15', inputText: '燕麦牛奶 + 水煮蛋2个', items: [{ name: '燕麦牛奶', grams: 300, kcal: 300, proteinG: 15, carbsG: 45, fatG: 7 }, { name: '水煮蛋', grams: 100, kcal: 144, proteinG: 13, carbsG: 1, fatG: 10 }], totalKcal: 444, proteinG: 28, carbsG: 46, fatG: 17 },
          { id: 'm_' + i + '_l', mealType: 'lunch', time: '12:30', inputText: '香煎鸡胸肉藜麦牛油果碗', items: [{ name: '香煎鸡胸肉', grams: 150, kcal: 245, proteinG: 39, carbsG: 0, fatG: 5 }, { name: '藜麦杂粮饭', grams: 130, kcal: 155, proteinG: 4, carbsG: 33, fatG: 2 }, { name: '牛油果与西兰花', grams: 180, kcal: 140, proteinG: 3, carbsG: 19, fatG: 9 }], totalKcal: 540, proteinG: 46, carbsG: 52, fatG: 16 }
        );
      } else {
        // Yesterday had a social dinner overage (+240 kcal) so user immediately sees AI Elastic Adjustment live!
        const extra = isYesterday ? 240 : ((i % 3 === 0) ? -70 : 20);
        const dayTotal = Math.max(1450, baseBudget + extra);
        const bKcal = Math.round(dayTotal * 0.27);
        const lKcal = Math.round(dayTotal * 0.39);
        const dKcal = dayTotal - bKcal - lKcal;
        meals.push(
          { id: 'm_' + i + '_b', mealType: 'breakfast', time: '08:10', inputText: '全麦吐司鸡蛋牛奶', items: [{ name: '全麦吐司鸡蛋牛奶', grams: 350, kcal: bKcal, proteinG: 26, carbsG: 48, fatG: 14 }], totalKcal: bKcal, proteinG: 26, carbsG: 48, fatG: 14 },
          { id: 'm_' + i + '_l', mealType: 'lunch', time: '12:25', inputText: '瘦牛肉杂粮饭配时蔬', items: [{ name: '瘦牛肉杂粮饭配时蔬', grams: 450, kcal: lKcal, proteinG: 42, carbsG: 64, fatG: 17 }], totalKcal: lKcal, proteinG: 42, carbsG: 64, fatG: 17 },
          { id: 'm_' + i + '_d', mealType: 'dinner', time: '19:15', inputText: isYesterday ? '朋友聚餐烤肉与主食' : '清蒸鱼豆腐蔬菜餐', items: [{ name: isYesterday ? '朋友聚餐烤肉与主食' : '清蒸鱼豆腐蔬菜餐', grams: 420, kcal: dKcal, proteinG: 40, carbsG: isYesterday ? 76 : 42, fatG: isYesterday ? 28 : 13 }], totalKcal: dKcal, proteinG: 40, carbsG: isYesterday ? 76 : 42, fatG: isYesterday ? 28 : 13 }
        );
      }

      const workouts = [];
      if (!isToday && i !== 6) {
        const act = scheduled ? scheduled.activityType : 'treadmill_incline';
        const w = {
          id: 'w_' + i,
          source: (i === 11) ? 'garmin_screenshot' : (act === 'outdoor_run' ? 'gps_timer' : 'timer'),
          activityType: act,
          environment: act === 'outdoor_run' ? 'outdoor' : 'indoor',
          title: scheduled ? scheduled.title : '跑步机爬坡 12%',
          plannedMin: 30,
          actualMin: 30,
          burnKcal: scheduled ? scheduled.estBurnKcal : 280,
          distanceKm: act === 'outdoor_run' ? 4.85 : (act === 'treadmill_incline' ? 2.6 : null),
          avgPace: act === 'outdoor_run' ? "6'12\"" : null,
          avgHr: (i === 11 || i === 12) ? 140 : null,
          maxHr: (i === 11 || i === 12) ? 156 : null,
          trainingEffect: (i === 11) ? '有氧 3.1' : null,
          rpe: 'good',
          completed: true
        };
        if (act === 'strength_training') {
          w.strengthExercises = [
            { exerciseId: 'db_goblet_squat', sets: [{ weightKg: 12, reps: 12, completed: true }, { weightKg: 12, reps: 12, completed: true }, { weightKg: 12, reps: 12, completed: true }] },
            { exerciseId: 'db_floor_press', sets: [{ weightKg: 10, reps: 12, completed: true }, { weightKg: 10, reps: 12, completed: true }, { weightKg: 10, reps: 12, completed: true }] },
            { exerciseId: 'bw_plank', sets: [{ durationSec: 45, completed: true }, { durationSec: 45, completed: true }] }
          ];
          w.totalVolumeKg = 792;
        }
        if (act === 'outdoor_run') {
          w.routePoints = [
            [31.2304, 121.4737], [31.2314, 121.4744], [31.2326, 121.4756],
            [31.2335, 121.4771], [31.2332, 121.4792], [31.2318, 121.4801],
            [31.2305, 121.4789], [31.2298, 121.4765], [31.2304, 121.4742]
          ];
        }
        workouts.push(w);
      }

      state.dailyLogs[d] = {
        weightKg: weights[i],
        bodyFatPct: i === 0 ? 22.8 : (i === 13 ? 21.6 : null),
        waistCm: i === 0 ? 85.0 : (i === 13 ? 82.8 : null),
        waterMl: isToday ? 1250 : 2000,
        meals,
        workouts
      };
    }

    // Generate 7-day advance AI/local meal plan starting today
    const targetByDate = {};
    for (let k = 0; k < 7; k++) {
      targetByDate[NutritionMath.addDays(today, k)] = state.activePlan.baseDailyCalorieTarget;
    }
    state.mealPlans = MealPlanner.generateLocalMealPlan({
      startDateStr: today,
      daysCount: 7,
      targetKcalByDate: targetByDate,
      defaultTargetKcal: state.activePlan.baseDailyCalorieTarget,
      profile: state.profile
    });

    state.planAdjustments = [
      {
        date: startDate,
        source: 'local',
        title: '初始定制减脂计划生成',
        summary: state.activePlan.reviewSummary
      }
    ];

    return state;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const def = createEmptyState();
      const mergedAi = { ...def.aiSettings, ...(parsed.aiSettings || {}) };
      delete mergedAi.providers;
      delete mergedAi.activeProvider;
      if ((!mergedAi.apiKey || String(mergedAi.apiKey).startsWith('AQ.')) && def.aiSettings.apiKey) {
        mergedAi.apiKey = def.aiSettings.apiKey;
        mergedAi.protocol = def.aiSettings.protocol;
        mergedAi.baseUrl = def.aiSettings.baseUrl;
        mergedAi.model = def.aiSettings.model;
      }
      return {
        ...def,
        ...parsed,
        profile: { ...def.profile, ...(parsed.profile || {}), dietPreferences: { ...def.profile.dietPreferences, ...((parsed.profile && parsed.profile.dietPreferences) || {}) }, monthlyGoals: { ...def.profile.monthlyGoals, ...((parsed.profile && parsed.profile.monthlyGoals) || {}) } },
        aiSettings: mergedAi
      };
    } catch (_e) {
      return null;
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('saveState failed:', err);
      return false;
    }
  }

  function exportJsonBackup(state, includeApiKey) {
    const clone = JSON.parse(JSON.stringify(state));
    if (!includeApiKey && clone.aiSettings) {
      clone.aiSettings.apiKey = '';
      if (clone.aiSettings.providers) {
        for (const p of Object.values(clone.aiSettings.providers)) {
          if (p) p.apiKey = '';
        }
      }
    }
    clone.exportedAt = new Date().toISOString();
    return JSON.stringify(clone, null, 2);
  }

  function parseJsonBackup(jsonText, currentState) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      throw new Error('备份文件格式不正确，缺少 profile 字段');
    }
    const def = createEmptyState();
    const merged = {
      ...def,
      ...parsed,
      onboarded: true,
      profile: { ...def.profile, ...(parsed.profile || {}) },
      aiSettings: {
        ...def.aiSettings,
        ...(parsed.aiSettings || {}),
        apiKey: (parsed.aiSettings && parsed.aiSettings.apiKey)
          ? parsed.aiSettings.apiKey
          : ((currentState && currentState.aiSettings && currentState.aiSettings.apiKey) || '')
      }
    };
    return merged;
  }

  function exportDailyCsv(state) {
    const NutritionMath = root.FitCore.NutritionMath;
    const dates = Object.keys(state.dailyLogs || {}).sort();
    const rows = [
      ['日期', '体重(kg)', '基础消耗(kcal)', '饮食摄入(kcal)', '蛋白质(g)', '碳水(g)', '脂肪(g)', '运动时长(分)', '运动消耗(kcal)', '当日净缺口(kcal)', '饮水(ml)', '腰围(cm)', '体脂率(%)']
    ];
    for (const d of dates) {
      const log = state.dailyLogs[d] || {};
      const led = NutritionMath.calculateDailyLedger(d, { profile: state.profile, dailyLogs: state.dailyLogs });
      rows.push([
        d,
        log.weightKg != null ? log.weightKg : '',
        led.baseTDEE,
        led.intakeKcal,
        led.proteinG,
        led.carbsG,
        led.fatG,
        led.exerciseMin,
        led.exerciseBurnKcal,
        led.netDeficit,
        log.waterMl || 0,
        log.waistCm != null ? log.waistCm : '',
        log.bodyFatPct != null ? log.bodyFatPct : ''
      ]);
    }
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    return '\uFEFF' + csv;
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  root.FitApp = root.FitApp || {};
  root.FitApp.Storage = {
    todayIso,
    createEmptyState,
    createDemoState,
    loadState,
    saveState,
    exportJsonBackup,
    parseJsonBackup,
    exportDailyCsv,
    triggerDownload
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
