(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./nutrition-math.js'),
      require('./plan-engine.js'),
      require('./workout-tracker.js')
    );
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.GeminiParser = factory(
      root.FitCore.NutritionMath,
      root.FitCore.PlanEngine,
      root.FitCore.WorkoutTracker
    );
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (NutritionMath, PlanEngine, WorkoutTracker) {
  'use strict';

  function extractJsonPayload(rawText) {
    if (rawText && typeof rawText === 'object') return rawText;
    const text = String(rawText || '').trim();
    if (!text) throw new Error('AI 返回内容为空');

    // Strip ```json ... ``` or ``` ... ``` fences
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : text;
    try {
      return JSON.parse(candidate);
    } catch (_e) {
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start !== -1 && end > start) {
        return JSON.parse(candidate.slice(start, end + 1));
      }
      throw new Error('无法解析 AI 返回的 JSON 结构');
    }
  }

  function clampNum(val, min, max, fallback) {
    const n = Number(val);
    if (Number.isNaN(n) || !Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function sanitizeMealAnalysis(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items = rawItems
      .filter((it) => it && (it.name || it.foodName))
      .map((it) => ({
        name: String(it.name || it.foodName).trim(),
        portionDesc: String(it.portionDesc || it.portion || '').trim(),
        grams: Math.round(clampNum(it.grams, 0, 5000, 100)),
        kcal: Math.round(clampNum(it.kcal != null ? it.kcal : it.calories, 0, 5000, 0)),
        proteinG: Math.round(clampNum(it.proteinG != null ? it.proteinG : it.protein, 0, 400, 0)),
        carbsG: Math.round(clampNum(it.carbsG != null ? it.carbsG : it.carbs, 0, 600, 0)),
        fatG: Math.round(clampNum(it.fatG != null ? it.fatG : it.fat, 0, 300, 0))
      }));

    // Strictly recompute totals from sanitized items (never trust LLM arithmetic)
    const totals = items.reduce((acc, it) => {
      acc.totalKcal += it.kcal;
      acc.proteinG += it.proteinG;
      acc.carbsG += it.carbsG;
      acc.fatG += it.fatG;
      return acc;
    }, { totalKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });

    return {
      mealSummary: String(obj.mealSummary || (items[0] ? items[0].name : 'AI 识别餐食')).trim(),
      confidence: ['high', 'medium', 'low'].includes(obj.confidence) ? obj.confidence : 'medium',
      items,
      ...totals,
      coachTip: String(obj.coachTip || '').trim()
    };
  }

  function sanitizeGarminAnalysis(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const validTypes = Object.keys(WorkoutTracker.SPORT_CATALOG);
    const activityType = validTypes.includes(obj.activityType) ? obj.activityType : 'outdoor_run';
    return {
      activityType,
      title: String(obj.title || WorkoutTracker.SPORT_CATALOG[activityType].label).trim(),
      date: typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date) ? obj.date : null,
      durationMin: Math.round(clampNum(obj.durationMin, 1, 600, 30)),
      burnKcal: Math.round(clampNum(obj.burnKcal, 0, 5000, 250)),
      distanceKm: obj.distanceKm != null ? Number(clampNum(obj.distanceKm, 0, 200, 0).toFixed(2)) : null,
      avgPace: obj.avgPace ? String(obj.avgPace).trim() : null,
      avgHr: obj.avgHr != null ? Math.round(clampNum(obj.avgHr, 40, 220, 0)) || null : null,
      maxHr: obj.maxHr != null ? Math.round(clampNum(obj.maxHr, 40, 230, 0)) || null : null,
      trainingEffect: obj.trainingEffect ? String(obj.trainingEffect).trim() : null,
      recoveryNote: obj.recoveryNote ? String(obj.recoveryNote).trim() : ''
    };
  }

  function sanitizePlanResponse(raw, profile, fallbackPlan) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const fb = fallbackPlan || PlanEngine.generateLocalLongTermPlan(profile, NutritionMath.formatDateStr(new Date()));
    const weightKg = Number(profile.startWeightKg) || 70;
    const floor = NutritionMath.calculateCalorieFloor(profile, weightKg);
    const maxMins = Math.max(15, Math.min(60, Number(profile.dailyWorkoutMinutes) || 30));
    const allowedEquip = new Set((profile.equipment || []).concat(['walking']));

    const rawSched = Array.isArray(obj.weeklySchedule) ? obj.weeklySchedule : [];
    const weeklySchedule = fb.weeklySchedule.map((fbDay, idx) => {
      const cand = rawSched.find((d) => Number(d.dayOfWeek) === idx + 1) || rawSched[idx];
      if (!cand) return fbDay;
      const actType = (WorkoutTracker.SPORT_CATALOG[cand.activityType] && allowedEquip.has(cand.activityType))
        ? cand.activityType
        : fbDay.activityType;
      const durationMin = Math.round(clampNum(cand.durationMin, 15, maxMins, fbDay.durationMin));
      const estBurnKcal = Math.round(clampNum(
        cand.estBurnKcal,
        80,
        900,
        WorkoutTracker.estimateWorkoutBurn({ activityType: actType, durationMin, weightKg })
      ));
      return {
        dayOfWeek: idx + 1,
        activityType: actType,
        title: String(cand.title || fbDay.title).trim(),
        durationMin,
        intensityDetail: String(cand.intensityDetail || fbDay.intensityDetail).trim(),
        estBurnKcal,
        targetHrZone: String(cand.targetHrZone || fbDay.targetHrZone).trim(),
        coachReason: String(cand.coachReason || fbDay.coachReason).trim(),
        warmup: Array.isArray(cand.warmup) && cand.warmup.length > 0 ? cand.warmup.map(String) : fbDay.warmup,
        mainBlocks: Array.isArray(cand.mainBlocks) && cand.mainBlocks.length > 0
          ? cand.mainBlocks.map((b) => ({
            name: String(b.name || '主训练段'),
            detail: String(b.detail || ''),
            cue: String(b.cue || '')
          }))
          : fbDay.mainBlocks,
        cooldown: Array.isArray(cand.cooldown) && cand.cooldown.length > 0 ? cand.cooldown.map(String) : fbDay.cooldown,
        nutritionTip: String(cand.nutritionTip || fbDay.nutritionTip).trim()
      };
    });

    const baseDailyCalorieTarget = Math.max(floor, Math.round(clampNum(obj.baseDailyCalorieTarget, floor, 4000, fb.baseDailyCalorieTarget)));
    const avgBurn = Math.round(weeklySchedule.reduce((s, d) => s + d.estBurnKcal, 0) / 7);

    return {
      id: 'plan_ai_' + Date.now(),
      createdAt: new Date().toISOString(),
      source: 'ai',
      startDate: fb.startDate,
      targetEndDate: fb.targetEndDate,
      remainingDays: fb.remainingDays,
      requiredDailyDeficit: fb.requiredDailyDeficit,
      paceWarning: fb.paceWarning || '',
      phaseTitle: String(obj.phaseTitle || fb.phaseTitle).trim(),
      estimatedWeeks: Math.round(clampNum(obj.estimatedWeeks, 2, 104, fb.estimatedWeeks)),
      weeklyTargetLossKg: Number(clampNum(obj.weeklyTargetLossKg, 0.2, 1.0, fb.weeklyTargetLossKg).toFixed(2)),
      baseDailyCalorieTarget,
      baseDailyBurnTarget: avgBurn,
      weeklySchedule,
      reviewSummary: String(obj.reviewSummary || fb.reviewSummary).trim(),
      adjustmentReason: String(obj.adjustmentReason || 'Gemini AI 动态规划与复盘').trim()
    };
  }

  function sanitizeMealRecipe(rawMeal, fallbackType) {
    const obj = rawMeal && typeof rawMeal === 'object' ? rawMeal : {};
    const mealType = ['breakfast', 'lunch', 'dinner', 'snack'].includes(obj.mealType) ? obj.mealType : (fallbackType || 'lunch');
    const ingredients = (Array.isArray(obj.ingredients) ? obj.ingredients : [])
      .filter((i) => i && i.name)
      .map((i) => ({
        name: String(i.name).trim(),
        category: String(i.category || '常用食材').trim(),
        grams: Math.round(clampNum(i.grams, 0, 2000, 100)),
        kcal: Math.round(clampNum(i.kcal, 0, 3000, 0)),
        proteinG: Math.round(clampNum(i.proteinG, 0, 250, 0)),
        carbsG: Math.round(clampNum(i.carbsG, 0, 350, 0)),
        fatG: Math.round(clampNum(i.fatG, 0, 200, 0))
      }));

    const totals = ingredients.reduce((acc, i) => {
      acc.totalKcal += i.kcal;
      acc.proteinG += i.proteinG;
      acc.carbsG += i.carbsG;
      acc.fatG += i.fatG;
      return acc;
    }, { totalKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });

    return {
      mealType,
      recipeName: String(obj.recipeName || '定制减脂餐').trim(),
      prepTimeMin: Math.round(clampNum(obj.prepTimeMin, 3, 90, 15)),
      steps: Array.isArray(obj.steps) && obj.steps.length > 0 ? obj.steps.map(String) : ['按食材克重少油烹调装盘即可'],
      tip: String(obj.tip || '').trim(),
      ingredients,
      ...totals
    };
  }

  function sanitizeMealPlanResponse(raw, startDateStr, daysCount, fallbackPlans) {
    const clampedDays = Math.max(1, Math.min(7, Math.round(Number(daysCount) || 3)));
    const obj = raw && typeof raw === 'object' ? raw : {};
    const rawDays = Array.isArray(obj.days) ? obj.days : [];
    const out = {};

    for (let i = 0; i < clampedDays; i++) {
      const dateStr = NutritionMath.addDays(startDateStr, i);
      const fb = fallbackPlans && fallbackPlans[dateStr];
      const cand = rawDays.find((d) => d.date === dateStr) || rawDays[i];
      if (!cand || !Array.isArray(cand.meals) || cand.meals.length === 0) {
        if (fb) out[dateStr] = fb;
        continue;
      }
      const meals = cand.meals.map((m, idx) => sanitizeMealRecipe(m, ['breakfast', 'lunch', 'dinner', 'snack'][idx] || 'lunch'));
      out[dateStr] = {
        date: dateStr,
        source: 'gemini',
        targetKcal: Math.round(clampNum(cand.targetKcal, 1200, 4000, (fb && fb.targetKcal) || 1800)),
        meals
      };
    }
    return out;
  }

  // Prompt builders
  function buildMealAnalysisPrompt(userText, mealType) {
    const mealLabel = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐' }[mealType] || '正餐';
    return `你是一位专业中国注册营养师。请根据用户提供的餐食描述和/或餐盘图片，拆解出具体食物与克重并估算热量及三大营养素（蛋白质/碳水/脂肪）。
餐次：${mealLabel}
用户描述：${userText || '（请根据图片识别食物与份量）'}
请严格只输出 JSON 对象，不要包含任何多余文字，格式如下：
{
  "mealSummary": "一句话菜品概括",
  "confidence": "high|medium|low",
  "items": [
    { "name": "食物名", "portionDesc": "如半碗/1个", "grams": 150, "kcal": 220, "proteinG": 24, "carbsG": 18, "fatG": 6 }
  ],
  "coachTip": "一句简短贴心的营养小建议"
}`;
  }

  function buildGarminScreenshotPrompt() {
    return `请识别这张佳明(Garmin Connect)运动总结页截图中的运动数据，严格只输出 JSON 对象：
{
  "activityType": "outdoor_run|treadmill_run|treadmill_incline|stairmaster|strength_training|swimming|hiking|walking|cycling",
  "title": "运动标题",
  "date": "YYYY-MM-DD 或 null",
  "durationMin": 30,
  "burnKcal": 280,
  "distanceKm": 5.0,
  "avgPace": "6'10\\" 或 null",
  "avgHr": 142,
  "maxHr": 160,
  "trainingEffect": "如 有氧 3.1 或 null",
  "recoveryNote": "基于心率/训练效果的一句话恢复建议"
}`;
  }

  function buildPlanReviewPrompt({ profile, recentSummaries, muscleMap, calorieFloor }) {
    const timeline = PlanEngine.evaluateTimelineBudget(profile, profile.currentWeightKg || profile.startWeightKg, NutritionMath.formatDateStr(new Date()));
    return `你是一位资深私人减脂与体能教练。请结合用户档案、减脂周期起止日期、近 7~14 天真实执行记录及肌群疲劳状态，制定/更新长期减脂计划与未来一周 7 天每日 ${profile.dailyWorkoutMinutes} 分钟结构化训练指导。
减脂周期与目标：
- 起始日期：${timeline.startDate}，目标结束日期：${timeline.targetEndDate}（剩余 ${timeline.remainingDays} 天）
- 当前体重：${profile.currentWeightKg || profile.startWeightKg} kg → 目标体重：${profile.targetWeightKg} kg（还需减重 ${timeline.lossNeededKg} kg）${profile.targetBodyFatPct ? `；目标体脂率：${profile.targetBodyFatPct}%` : ''}
- 按结束日期测算需日均净缺口：${timeline.rawRequiredDailyDeficit} kcal（安全推荐日均缺口上限 750 kcal）
约束：
1. baseDailyCalorieTarget 必须 >= ${calorieFloor} kcal（不可低于安全代谢底线），并围绕目标周期科学分配每日饮食预算与运动强度。
2. 每周 7 天课表的 activityType 只能从 [${(profile.equipment || []).join(', ')}, walking] 中选择，durationMin <= ${profile.dailyWorkoutMinutes}。
3. 力量训练同时支持哑铃与无器械徒手动作，需避开当前 fatigued 肌群。
用户档案：${JSON.stringify(profile)}
近14天执行摘要：${JSON.stringify(recentSummaries)}
肌群状态：${JSON.stringify(muscleMap)}
请严格只输出 JSON：
{
  "phaseTitle": "阶段名称",
  "estimatedWeeks": 12,
  "weeklyTargetLossKg": 0.5,
  "baseDailyCalorieTarget": 1850,
  "weeklySchedule": [
    {
      "dayOfWeek": 1,
      "activityType": "strength_training",
      "title": "标题",
      "durationMin": 30,
      "intensityDetail": "强度说明",
      "estBurnKcal": 240,
      "targetHrZone": "Zone 2 (125-140 bpm)",
      "coachReason": "为什么今天安排这项",
      "warmup": ["热身1", "热身2"],
      "mainBlocks": [{ "name": "动作或分段名", "detail": "组数次数或坡度配速", "cue": "发力要点" }],
      "cooldown": ["拉伸1"],
      "nutritionTip": "练后营养提示"
    }
  ],
  "reviewSummary": "近两周数据复盘总结（2~3句）",
  "adjustmentReason": "本次微调核心原因"
}`;
  }

  function buildMealPlanPrompt({ startDateStr, daysCount, targetKcalByDate, profile, weeklySchedule }) {
    const prefs = profile.dietPreferences || {};
    return `你是一位擅长中式家常减脂餐的注册营养师。请为用户提前规划从 ${startDateStr} 开始连续 ${daysCount} 天（最多7天）的每日餐食食谱（早餐、午餐、晚餐），精确到每种食材克重与极简做法步骤。
每日目标热量：${JSON.stringify(targetKcalByDate)}
蛋白质保肌底线：约 ${Math.round((profile.targetWeightKg || 65) * (profile.proteinPerKgTarget || 1.6))}g/天
饮食偏好：烹饪方式=${prefs.cookingStyle || 'home_quick'}，忌口=${prefs.dislikes || '无'}
训练日程参考：${JSON.stringify((weeklySchedule || []).map((d) => ({ day: d.dayOfWeek, title: d.title })))}
请严格只输出 JSON：
{
  "days": [
    {
      "date": "${startDateStr}",
      "targetKcal": 1800,
      "meals": [
        {
          "mealType": "breakfast|lunch|dinner",
          "recipeName": "菜谱名",
          "prepTimeMin": 15,
          "steps": ["步骤1", "步骤2", "步骤3"],
          "tip": "营养提示",
          "ingredients": [
            { "name": "鸡胸肉", "category": "肉禽海鲜|奶蛋豆类|蔬菜水果|主食谷物|油盐调味", "grams": 160, "kcal": 212, "proteinG": 38, "carbsG": 0, "fatG": 5 }
          ]
        }
      ]
    }
  ]
}`;
  }

  function buildSwapMealPrompt({ mealType, targetKcal, currentRecipeName, profile }) {
    const prefs = profile.dietPreferences || {};
    return `请替换用户的减脂${mealType}食谱，不要与「${currentRecipeName}」重复，目标热量约 ${targetKcal} kcal，忌口：${prefs.dislikes || '无'}，偏好：${prefs.cookingStyle || '家常快手'}。
严格只输出单个餐次 JSON：
{
  "mealType": "${mealType}",
  "recipeName": "新菜谱名",
  "prepTimeMin": 15,
  "steps": ["步骤1", "步骤2"],
  "tip": "提示",
  "ingredients": [{ "name": "食材", "category": "肉禽海鲜|奶蛋豆类|蔬菜水果|主食谷物|油盐调味", "grams": 150, "kcal": 200, "proteinG": 30, "carbsG": 10, "fatG": 4 }]
}`;
  }

  return {
    extractJsonPayload,
    sanitizeMealAnalysis,
    sanitizeGarminAnalysis,
    sanitizePlanResponse,
    sanitizeMealRecipe,
    sanitizeMealPlanResponse,
    buildMealAnalysisPrompt,
    buildGarminScreenshotPrompt,
    buildPlanReviewPrompt,
    buildMealPlanPrompt,
    buildSwapMealPrompt
  };
}));
