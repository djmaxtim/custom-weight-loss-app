(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./nutrition-math.js'));
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.MealPlanner = factory(root.FitCore.NutritionMath);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (NutritionMath) {
  'use strict';

  // Curated 7-day Chinese healthy home-cooking meal templates (~1800 kcal baseline: 26% breakfast / 40% lunch / 34% dinner)
  const RECIPE_TEMPLATES = {
    breakfast: [
      {
        recipeName: '燕麦牛奶水煮蛋配蓝莓',
        prepTimeMin: 8,
        tip: '全谷物慢碳 + 双重优质蛋白，饱腹感可持续至中午',
        steps: ['纯牛奶与即食燕麦片混合微波高火加热 2 分钟', '鸡蛋冷水下锅水开后煮 7 分钟过凉剥壳', '表面撒上洗净的蓝莓即可享用'],
        ingredients: [
          { name: '即食燕麦片', category: '主食谷物', grams: 50, kcal: 185, proteinG: 7, carbsG: 33, fatG: 3 },
          { name: '低脂纯牛奶', category: '奶蛋豆类', grams: 250, kcal: 115, proteinG: 8, carbsG: 12, fatG: 4 },
          { name: '鸡蛋', category: '奶蛋豆类', grams: 100, kcal: 144, proteinG: 13, carbsG: 1, fatG: 10 },
          { name: '蓝莓', category: '蔬菜水果', grams: 60, kcal: 34, proteinG: 0, carbsG: 9, fatG: 0 }
        ]
      },
      {
        recipeName: '全麦鸡胸肉生菜三明治 + 无糖豆浆',
        prepTimeMin: 10,
        tip: '低脂高蛋白快手通勤早餐，可提前一晚切好食材',
        steps: ['全麦吐司平底锅干烤 1 分钟至微脆', '依次铺上生菜、切片即食鸡胸肉与煎蛋', '搭配温热无糖豆浆一起食用'],
        ingredients: [
          { name: '全麦吐司', category: '主食谷物', grams: 70, kcal: 175, proteinG: 7, carbsG: 32, fatG: 2 },
          { name: '鸡胸肉', category: '肉禽海鲜', grams: 80, kcal: 106, proteinG: 19, carbsG: 0, fatG: 2 },
          { name: '鸡蛋', category: '奶蛋豆类', grams: 50, kcal: 72, proteinG: 6, carbsG: 1, fatG: 5 },
          { name: '无糖豆浆', category: '奶蛋豆类', grams: 300, kcal: 90, proteinG: 9, carbsG: 5, fatG: 4 },
          { name: '生菜', category: '蔬菜水果', grams: 60, kcal: 10, proteinG: 1, carbsG: 2, fatG: 0 }
        ]
      },
      {
        recipeName: '蒸紫薯嫩滑蛋羹配小番茄',
        prepTimeMin: 12,
        tip: '紫薯升糖平稳且富含花青素，肠胃负担极小',
        steps: ['紫薯切块上锅大火蒸 10 分钟至软糯', '两颗鸡蛋加温水 1:1.5 打匀撇去浮沫，同锅蒸 8 分钟淋少许生抽', '搭配洗净的小番茄'],
        ingredients: [
          { name: '紫薯', category: '主食谷物', grams: 160, kcal: 176, proteinG: 3, carbsG: 40, fatG: 0 },
          { name: '鸡蛋', category: '奶蛋豆类', grams: 100, kcal: 144, proteinG: 13, carbsG: 1, fatG: 10 },
          { name: '脱脂酸奶', category: '奶蛋豆类', grams: 120, kcal: 84, proteinG: 8, carbsG: 10, fatG: 1 },
          { name: '小番茄', category: '蔬菜水果', grams: 100, kcal: 22, proteinG: 1, carbsG: 5, fatG: 0 }
        ]
      },
      {
        recipeName: '杂粮玉米虾仁滑蛋早餐盘',
        prepTimeMin: 10,
        tip: '高蛋白零油腻，特别适合上午有力量训练的日子',
        steps: ['甜玉米提前煮熟或微波加热 3 分钟', '不粘锅刷 4g 橄榄油倒入虾仁翻炒变色后倒蛋液快炒凝固', '撒黑胡椒海盐出锅'],
        ingredients: [
          { name: '甜玉米', category: '主食谷物', grams: 160, kcal: 170, proteinG: 5, carbsG: 36, fatG: 2 },
          { name: '虾仁', category: '肉禽海鲜', grams: 90, kcal: 85, proteinG: 18, carbsG: 1, fatG: 1 },
          { name: '鸡蛋', category: '奶蛋豆类', grams: 100, kcal: 144, proteinG: 13, carbsG: 1, fatG: 10 },
          { name: '橄榄油', category: '油盐调味', grams: 4, kcal: 36, proteinG: 0, carbsG: 0, fatG: 4 }
        ]
      }
    ],
    lunch: [
      {
        recipeName: '黑椒香煎鸡胸配糙米西兰花',
        prepTimeMin: 15,
        tip: '经典高效减脂黄金比例，蛋白质充足不易掉肌肉',
        steps: ['鸡胸肉片薄，用黑胡椒、少许生抽腌制 5 分钟', '平底锅刷 5g 橄榄油中小火双面各煎 3 分钟至微焦', '西兰花焯水 90 秒，与热糙米饭装盘'],
        ingredients: [
          { name: '鸡胸肉', category: '肉禽海鲜', grams: 170, kcal: 226, proteinG: 41, carbsG: 0, fatG: 5 },
          { name: '糙米饭（熟重）', category: '主食谷物', grams: 180, kcal: 216, proteinG: 5, carbsG: 45, fatG: 2 },
          { name: '西兰花', category: '蔬菜水果', grams: 200, kcal: 68, proteinG: 6, carbsG: 12, fatG: 1 },
          { name: '牛油果', category: '蔬菜水果', grams: 50, kcal: 80, proteinG: 1, carbsG: 4, fatG: 7 },
          { name: '橄榄油', category: '油盐调味', grams: 5, kcal: 45, proteinG: 0, carbsG: 0, fatG: 5 }
        ]
      },
      {
        recipeName: '番茄炖瘦牛肉盖杂粮饭',
        prepTimeMin: 18,
        tip: '瘦牛肉富含血红素铁与肌酸，提升耐力与力量表现',
        steps: ['瘦牛肉切薄片加少许料酒生抽抓匀', '5g 橄榄油炒出番茄汁加水煮沸，放入牛肉片滑煮 3 分钟', '浇在杂粮饭上，配白灼油麦菜'],
        ingredients: [
          { name: '瘦牛肉', category: '肉禽海鲜', grams: 150, kcal: 210, proteinG: 34, carbsG: 0, fatG: 7 },
          { name: '杂粮米饭（熟重）', category: '主食谷物', grams: 190, kcal: 228, proteinG: 5, carbsG: 48, fatG: 2 },
          { name: '番茄', category: '蔬菜水果', grams: 200, kcal: 38, proteinG: 2, carbsG: 8, fatG: 0 },
          { name: '油麦菜', category: '蔬菜水果', grams: 180, kcal: 32, proteinG: 3, carbsG: 5, fatG: 0 },
          { name: '橄榄油', category: '油盐调味', grams: 6, kcal: 54, proteinG: 0, carbsG: 0, fatG: 6 }
        ]
      },
      {
        recipeName: '蒜蓉芦笋炒虾仁配藜麦饭',
        prepTimeMin: 12,
        tip: '海鲜类蛋白极易吸收且几乎零饱和脂肪，午后不犯困',
        steps: ['芦笋去老根切段焯水 1 分钟捞出', '热锅下 5g 橄榄油爆香蒜末，放入虾仁炒至变红', '倒入芦笋大火快炒 1 分钟加少许盐出锅配藜麦饭'],
        ingredients: [
          { name: '虾仁', category: '肉禽海鲜', grams: 180, kcal: 171, proteinG: 36, carbsG: 2, fatG: 2 },
          { name: '藜麦饭（熟重）', category: '主食谷物', grams: 200, kcal: 240, proteinG: 8, carbsG: 44, fatG: 4 },
          { name: '芦笋', category: '蔬菜水果', grams: 180, kcal: 40, proteinG: 4, carbsG: 7, fatG: 0 },
          { name: '鸡蛋', category: '奶蛋豆类', grams: 50, kcal: 72, proteinG: 6, carbsG: 1, fatG: 5 },
          { name: '橄榄油', category: '油盐调味', grams: 6, kcal: 54, proteinG: 0, carbsG: 0, fatG: 6 }
        ]
      },
      {
        recipeName: '香菇滑鸡腿肉焖荞麦面',
        prepTimeMin: 15,
        tip: '去皮鸡腿肉口感鲜嫩不柴，荞麦面低 GI 持久供能',
        steps: ['去皮鸡腿肉切丁腌制，干荞麦面煮熟过凉水防粘', '平底锅 5g 油炒香香菇片与鸡肉丁至熟透', '拌入荞麦面、生菜和一勺低盐酱油焖 1 分钟'],
        ingredients: [
          { name: '去皮鸡腿肉', category: '肉禽海鲜', grams: 160, kcal: 224, proteinG: 32, carbsG: 0, fatG: 10 },
          { name: '荞麦面（干重）', category: '主食谷物', grams: 75, kcal: 255, proteinG: 9, carbsG: 52, fatG: 1 },
          { name: '鲜香菇', category: '蔬菜水果', grams: 100, kcal: 26, proteinG: 2, carbsG: 5, fatG: 0 },
          { name: '生菜', category: '蔬菜水果', grams: 150, kcal: 24, proteinG: 2, carbsG: 4, fatG: 0 },
          { name: '橄榄油', category: '油盐调味', grams: 5, kcal: 45, proteinG: 0, carbsG: 0, fatG: 5 }
        ]
      }
    ],
    dinner: [
      {
        recipeName: '清蒸巴沙鱼豆腐配白灼菠菜 + 蒸南瓜',
        prepTimeMin: 15,
        tip: '晚餐控碳高蛋白，易消化且显著降低次日晨起水肿',
        steps: ['巴沙鱼柳铺在嫩豆腐上，放姜丝大火蒸 8 分钟淋蒸鱼豉油', '贝贝南瓜切块同锅蒸熟', '菠菜沸水焯 40 秒控干水份即可'],
        ingredients: [
          { name: '巴沙鱼柳', category: '肉禽海鲜', grams: 180, kcal: 162, proteinG: 29, carbsG: 0, fatG: 4 },
          { name: '嫩豆腐', category: '奶蛋豆类', grams: 150, kcal: 85, proteinG: 9, carbsG: 3, fatG: 4 },
          { name: '贝贝南瓜', category: '主食谷物', grams: 160, kcal: 144, proteinG: 3, carbsG: 32, fatG: 0 },
          { name: '菠菜', category: '蔬菜水果', grams: 200, kcal: 48, proteinG: 5, carbsG: 7, fatG: 1 },
          { name: '橄榄油', category: '油盐调味', grams: 5, kcal: 45, proteinG: 0, carbsG: 0, fatG: 5 }
        ]
      },
      {
        recipeName: '口蘑黑椒牛肉粒配凉拌黄瓜 + 玉米',
        prepTimeMin: 14,
        tip: '晚间锻炼后吃这一盘，恢复体力且零负担',
        steps: ['口蘑切片不放油煸出鲜汁，盛出备用', '锅中 5g 橄榄油大火快煎牛肉粒 2 分钟后倒入口蘑撒黑胡椒翻匀', '搭配拍黄瓜与半根蒸玉米'],
        ingredients: [
          { name: '瘦牛肉', category: '肉禽海鲜', grams: 150, kcal: 210, proteinG: 34, carbsG: 0, fatG: 7 },
          { name: '口蘑', category: '蔬菜水果', grams: 150, kcal: 36, proteinG: 4, carbsG: 5, fatG: 0 },
          { name: '甜玉米', category: '主食谷物', grams: 120, kcal: 128, proteinG: 4, carbsG: 27, fatG: 1 },
          { name: '黄瓜', category: '蔬菜水果', grams: 180, kcal: 28, proteinG: 1, carbsG: 6, fatG: 0 },
          { name: '橄榄油', category: '油盐调味', grams: 5, kcal: 45, proteinG: 0, carbsG: 0, fatG: 5 }
        ]
      },
      {
        recipeName: '番茄金针菇虾滑汤配蒸红薯',
        prepTimeMin: 15,
        tip: '暖胃低脂高饱腹感，特别适合晚上怕饿的时候',
        steps: ['番茄切块炒软加水煮开，下入洗净的金针菇与娃娃菜', '水微沸时挤入纯虾滑煮 3 分钟至浮起，撒葱花白胡椒', '配一小块蒸红薯补充适度碳水'],
        ingredients: [
          { name: '虾仁', category: '肉禽海鲜', grams: 160, kcal: 152, proteinG: 32, carbsG: 2, fatG: 2 },
          { name: '红薯', category: '主食谷物', grams: 140, kcal: 140, proteinG: 2, carbsG: 33, fatG: 0 },
          { name: '番茄', category: '蔬菜水果', grams: 180, kcal: 34, proteinG: 2, carbsG: 7, fatG: 0 },
          { name: '金针菇', category: '蔬菜水果', grams: 120, kcal: 38, proteinG: 3, carbsG: 7, fatG: 0 },
          { name: '娃娃菜', category: '蔬菜水果', grams: 160, kcal: 24, proteinG: 2, carbsG: 4, fatG: 0 },
          { name: '橄榄油', category: '油盐调味', grams: 4, kcal: 36, proteinG: 0, carbsG: 0, fatG: 4 }
        ]
      },
      {
        recipeName: '柠檬照烧煎三文鱼配西兰花杂粮饭',
        prepTimeMin: 14,
        tip: '富含 Omega-3 优质脂肪，抗炎护关节、改善皮肤状态',
        steps: ['三文鱼擦干表面水分，不粘锅免放油直接小火先煎鱼皮至酥脆', '翻面煎 2 分钟挤柠檬汁，撒黑胡椒海盐', '配焯水西兰花与小份熟糙米饭'],
        ingredients: [
          { name: '三文鱼', category: '肉禽海鲜', grams: 130, kcal: 245, proteinG: 26, carbsG: 0, fatG: 15 },
          { name: '糙米饭（熟重）', category: '主食谷物', grams: 120, kcal: 144, proteinG: 3, carbsG: 30, fatG: 1 },
          { name: '西兰花', category: '蔬菜水果', grams: 200, kcal: 68, proteinG: 6, carbsG: 12, fatG: 1 },
          { name: '圣女果', category: '蔬菜水果', grams: 100, kcal: 22, proteinG: 1, carbsG: 5, fatG: 0 }
        ]
      }
    ]
  };

  function scaleRecipeToTarget(template, mealType, targetKcal) {
    const baseKcal = template.ingredients.reduce((s, i) => s + i.kcal, 0) || 500;
    const rawScale = targetKcal / baseKcal;
    const scale = Math.max(0.65, Math.min(1.55, rawScale));

    const ingredients = template.ingredients.map((ing) => {
      const scaledGrams = ing.grams <= 10
        ? Math.max(2, Math.round(ing.grams * scale))
        : Math.max(10, Math.round((ing.grams * scale) / 5) * 5);
      const ratio = ing.grams > 0 ? (scaledGrams / ing.grams) : 1;
      return {
        name: ing.name,
        category: ing.category || '其他食材',
        grams: scaledGrams,
        kcal: Math.max(0, Math.round(ing.kcal * ratio)),
        proteinG: Math.max(0, Math.round(ing.proteinG * ratio)),
        carbsG: Math.max(0, Math.round(ing.carbsG * ratio)),
        fatG: Math.max(0, Math.round(ing.fatG * ratio))
      };
    });

    const totals = ingredients.reduce((acc, i) => {
      acc.totalKcal += i.kcal;
      acc.proteinG += i.proteinG;
      acc.carbsG += i.carbsG;
      acc.fatG += i.fatG;
      return acc;
    }, { totalKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });

    return {
      mealType,
      recipeName: template.recipeName,
      prepTimeMin: template.prepTimeMin,
      steps: template.steps.slice(),
      tip: template.tip,
      ingredients,
      ...totals
    };
  }

  function generateLocalMealPlan({ startDateStr, daysCount, targetKcalByDate, defaultTargetKcal, profile }) {
    const clampedDays = Math.max(1, Math.min(7, Math.round(Number(daysCount) || 3)));
    const baseKcal = Math.max(1200, Math.round(Number(defaultTargetKcal) || 1800));
    const dislikesRaw = (profile && profile.dietPreferences && profile.dietPreferences.dislikes) ? String(profile.dietPreferences.dislikes) : '';
    const rawTokens = dislikesRaw.split(/[,，、;\s]+/).map((s) => s.trim()).filter(Boolean);
    const dislikes = [];
    for (const tok of rawTokens) {
      dislikes.push(tok);
      // Expand common dietary terms like 嘌呤 / 海鲜 / 贝壳 so local recipes strictly respect them
      if (tok.includes('嘌呤')) {
        dislikes.push('虾', '三文鱼', '鱼', '贝', '香菇', '金针菇', '蘑菇', '肉汤', '浓汤');
      }
      if (tok.includes('海鲜') || tok.includes('贝壳')) {
        dislikes.push('虾', '鱼', '三文鱼', '贝', '蛤', '牡蛎');
      }
    }

    const pickSafeTemplate = (list, idx) => {
      for (let attempt = 0; attempt < list.length; attempt++) {
        const cand = list[(idx + attempt) % list.length];
        const hitDislike = dislikes.some((bad) =>
          cand.recipeName.includes(bad) || cand.ingredients.some((i) => i.name.includes(bad))
        );
        if (!hitDislike) return cand;
      }
      return list[idx % list.length];
    };

    const result = {};
    for (let i = 0; i < clampedDays; i++) {
      const dateStr = NutritionMath.addDays(startDateStr, i);
      const dayTarget = Math.max(1200, Math.round((targetKcalByDate && targetKcalByDate[dateStr]) || baseKcal));
      const bTarget = Math.round(dayTarget * 0.27);
      const lTarget = Math.round(dayTarget * 0.40);
      const dTarget = dayTarget - bTarget - lTarget;

      const meals = [
        scaleRecipeToTarget(pickSafeTemplate(RECIPE_TEMPLATES.breakfast, i), 'breakfast', bTarget),
        scaleRecipeToTarget(pickSafeTemplate(RECIPE_TEMPLATES.lunch, i), 'lunch', lTarget),
        scaleRecipeToTarget(pickSafeTemplate(RECIPE_TEMPLATES.dinner, i), 'dinner', dTarget)
      ];

      result[dateStr] = {
        date: dateStr,
        source: 'local',
        targetKcal: dayTarget,
        meals
      };
    }
    return result;
  }

  function swapLocalSingleMeal({ mealType, targetKcal, currentRecipeName, profile }) {
    const type = RECIPE_TEMPLATES[mealType] ? mealType : 'lunch';
    const list = RECIPE_TEMPLATES[type];
    const alternatives = list.filter((r) => r.recipeName !== currentRecipeName);
    const chosen = alternatives.length > 0
      ? alternatives[Math.floor(Math.random() * alternatives.length)]
      : list[0];
    return scaleRecipeToTarget(chosen, type, Math.max(250, Math.round(Number(targetKcal) || 550)));
  }

  function aggregateGroceryList(mealPlans, dateList) {
    const plans = mealPlans || {};
    const dates = Array.isArray(dateList) && dateList.length > 0 ? dateList : Object.keys(plans).sort();
    const map = new Map();

    for (const d of dates) {
      const dayPlan = plans[d];
      if (!dayPlan || !Array.isArray(dayPlan.meals)) continue;
      for (const meal of dayPlan.meals) {
        for (const ing of (meal.ingredients || [])) {
          const cleanName = String(ing.name || '').trim();
          if (!cleanName) continue;
          const prev = map.get(cleanName) || {
            name: cleanName,
            category: ing.category || '常用食材',
            totalGrams: 0,
            occurrences: 0
          };
          prev.totalGrams += Math.max(0, Math.round(Number(ing.grams) || 0));
          prev.occurrences += 1;
          map.set(cleanName, prev);
        }
      }
    }

    const catOrder = { '肉禽海鲜': 1, '奶蛋豆类': 2, '蔬菜水果': 3, '主食谷物': 4, '油盐调味': 5, '常用食材': 6 };
    return Array.from(map.values()).sort((a, b) => {
      const ca = catOrder[a.category] || 9;
      const cb = catOrder[b.category] || 9;
      if (ca !== cb) return ca - cb;
      return b.totalGrams - a.totalGrams;
    });
  }

  return {
    RECIPE_TEMPLATES,
    scaleRecipeToTarget,
    generateLocalMealPlan,
    swapLocalSingleMeal,
    aggregateGroceryList
  };
}));
