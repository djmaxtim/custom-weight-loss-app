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

    const cleanSummary = String(obj.reviewSummary || fb.reviewSummary)
      .replace(/\b(intakeKcal|hasMeals|hasWorkouts|loadScore|detrained|baseTDEE|BMR|TDEE|netDeficit|ma7)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return {
      id: 'plan_ai_' + Date.now(),
      createdAt: new Date().toISOString(),
      source: 'ai',
      startDate: fb.startDate,
      targetEndDate: fb.targetEndDate,
      remainingDays: fb.remainingDays,
      requiredDailyDeficit: fb.requiredDailyDeficit,
      paceWarning: fb.paceWarning || '',
      phaseTitle: String(obj.phaseTitle || fb.phaseTitle).trim().slice(0, 18),
      estimatedWeeks: Math.round(clampNum(obj.estimatedWeeks, 2, 104, fb.estimatedWeeks)),
      weeklyTargetLossKg: Number(clampNum(obj.weeklyTargetLossKg, 0.2, 1.0, fb.weeklyTargetLossKg).toFixed(2)),
      baseDailyCalorieTarget,
      baseDailyBurnTarget: avgBurn,
      weeklySchedule,
      reviewSummary: cleanSummary.length > 90 ? cleanSummary.slice(0, 88) + '…' : cleanSummary,
      adjustmentReason: String(obj.adjustmentReason || 'AI 周期优化').trim().slice(0, 24)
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
    const logged = (recentSummaries || []).filter((d) => d.hasMeals || d.hasWorkouts);
    const recentDesc = logged.length === 0
      ? '用户刚建档，近两周尚未开始正式打卡记录。'
      : `近两周共记录 ${logged.length} 天，日均摄入 ${Math.round(logged.reduce((s, d) => s + d.intakeKcal, 0) / logged.length)} 大卡，日均运动消耗 ${Math.round(logged.reduce((s, d) => s + d.exerciseBurnKcal, 0) / logged.length)} 大卡。`;
    const fatiguedMuscles = Object.values(muscleMap || {}).filter((m) => m.status === 'fatigued').map((m) => m.label);
    const muscleDesc = fatiguedMuscles.length > 0 ? `近期偏疲劳需恢复的部位：${fatiguedMuscles.join('、')}` : '全身各部位目前状态良好，无疲劳积累';

    return `你是一位说话亲切接地气的私人减脂教练。请根据用户目标周期和执行情况，制定未来 7 天（从起始日 ${timeline.startDate} 起每天 ${profile.dailyWorkoutMinutes} 分钟）的减脂与训练计划。
目标与现状：
- 周期：${timeline.startDate} 至 ${timeline.targetEndDate}（剩余 ${timeline.remainingDays} 天）
- 体重：${profile.currentWeightKg || profile.startWeightKg} kg → ${profile.targetWeightKg} kg（需减 ${timeline.lossNeededKg} kg）${profile.targetBodyFatPct ? `；目标体脂 ${profile.targetBodyFatPct}%` : ''}
- 执行概况：${recentDesc}
- 身体状态：${muscleDesc}
- 可用运动：[${(profile.equipment || []).join(', ')}, walking]
硬性要求：
1. baseDailyCalorieTarget 必须 >= ${calorieFloor}（保护基础代谢）。
2. 每周 7 天课表的 activityType 只能从可用运动中选择，durationMin <= ${profile.dailyWorkoutMinutes}，标题简短（≤ 12 字）。
3. phaseTitle 必须简短（≤ 12 个汉字，如「阶段一 · 稳步启动期」）。
4. reviewSummary 必须用通俗大白话写 1~2 句（总计 ≤ 55 字），告诉用户接下来每天吃多少、怎么练最稳妥；**严禁出现任何英文单词、代码字段名或学术术语**（绝不要写 BMR、TDEE、kcal、loadScore、detrained 等）。
请严格只输出 JSON：
{
  "phaseTitle": "阶段一 · 稳步启动期",
  "estimatedWeeks": 12,
  "weeklyTargetLossKg": 0.5,
  "baseDailyCalorieTarget": 1850,
  "weeklySchedule": [
    {
      "dayOfWeek": 1,
      "activityType": "strength_training",
      "title": "全身基础力量",
      "durationMin": 30,
      "intensityDetail": "哑铃+徒手全身循环，循序渐进",
      "estBurnKcal": 240,
      "targetHrZone": "心率 115-135",
      "coachReason": "一句话大白话说明为什么这样安排",
      "warmup": ["开合跳 60 秒", "关节动态拉伸 2 分钟"],
      "mainBlocks": [{ "name": "动作或分段名", "detail": "组数次数或坡度配速", "cue": "一句动作要点" }],
      "cooldown": ["全身拉伸 3 分钟"],
      "nutritionTip": "一句练后饮食提醒"
    }
  ],
  "reviewSummary": "前几周以建立规律为主，每天吃约1850大卡、练30分钟，力量和有氧交替最容易坚持。",
  "adjustmentReason": "按起始日与目标周期定制"
}`;
  }

  function buildMealPlanPrompt({ startDateStr, daysCount, targetKcalByDate, profile, weeklySchedule }) {
    const prefs = profile.dietPreferences || {};
    const datesList = [];
    for (let i = 0; i < daysCount; i++) {
      datesList.push(NutritionMath.addDays(startDateStr, i));
    }
    return `你是中式减脂营养师。请严格生成 ${datesList.join('、')} 共 ${daysCount} 天的早/午/晚餐食谱（严格只返回精简 JSON，不要多余文字）。
约束：
1. 每日目标热量：${JSON.stringify(targetKcalByDate)}；蛋白质约 ${Math.round((profile.targetWeightKg || 65) * (profile.proteinPerKgTarget || 1.6))}g/天。
2. 必须严格避开忌口：${prefs.dislikes || '无'}（若含“嘌呤高/低嘌呤”，严禁海鲜/贝壳/浓肉汤/菌菇/内脏，优先鸡蛋、牛奶、去皮鸡胸、瘦牛肉、低嘌呤蔬菜与杂粮）。
3. 烹饪偏好：${prefs.cookingStyle || 'home_quick'}；每餐 3~4 种核心食材（精确克重），steps 精简为 2~3 句短步骤以加快生成。
4. 训练参考：${JSON.stringify((weeklySchedule || []).slice(0, daysCount).map((d, idx) => ({ day: idx + 1, title: d.title })))}
严格 JSON 格式：
{
  "days": [
    {
      "date": "${startDateStr}",
      "targetKcal": 1800,
      "meals": [
        {
          "mealType": "breakfast|lunch|dinner",
          "recipeName": "菜谱名",
          "prepTimeMin": 12,
          "steps": ["步骤1", "步骤2"],
          "tip": "简短提示",
          "ingredients": [
            { "name": "鸡胸肉", "category": "肉禽海鲜|奶蛋豆类|蔬菜水果|主食谷物|油盐调味", "grams": 150, "kcal": 200, "proteinG": 36, "carbsG": 0, "fatG": 4 }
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
