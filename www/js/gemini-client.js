(function (root) {
  'use strict';

  function normalizeBaseUrl(url, protocol) {
    const raw = String(url || '').trim().replace(/\/+$/, '');
    if (protocol === 'vertex') {
      return raw || 'https://aiplatform.googleapis.com';
    }
    if (protocol === 'openai') {
      return raw || 'https://api.openai.com';
    }
    return raw || 'https://generativelanguage.googleapis.com';
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    const ms = timeoutMs || 35000;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer = null;
    const timeoutPromise = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        if (ctrl) {
          try { ctrl.abort(); } catch (_e) { /* ignore */ }
        }
        reject(new Error(`请求超时（超过 ${Math.round(ms / 1000)} 秒未响应），请检查网络后重试`));
      }, ms);
    });
    try {
      const fetchPromise = fetch(url, ctrl ? { ...options, signal: ctrl.signal } : options);
      return await Promise.race([fetchPromise, timeoutPromise]);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error(`请求超时（超过 ${Math.round(ms / 1000)} 秒未响应），请检查网络后重试`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function callModel({ aiSettings, prompt, imageBase64, mimeType, timeoutMs, maxOutputTokens, disableThinking }) {
    const settings = aiSettings || {};
    const apiKey = String(settings.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('请先在右上角「设置」中填入 API Key');
    }
    const protocol = settings.protocol === 'openai'
      ? 'openai'
      : (settings.protocol === 'vertex' ? 'vertex' : 'gemini');
    const model = String(settings.model || 'gemini-flash-lite-latest').trim().replace(/^models\//, '');
    const baseUrl = normalizeBaseUrl(settings.baseUrl, protocol);

    if (protocol === 'openai') {
      const endpoint = baseUrl.endsWith('/v1')
        ? `${baseUrl}/chat/completions`
        : `${baseUrl}/v1/chat/completions`;
      const content = imageBase64
        ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mimeType || 'image/jpeg'};base64,${imageBase64}` } }
        ]
        : prompt;
      const isDeepSeek = /deepseek/i.test(baseUrl) || /deepseek/i.test(model);
      const bodyPayload = {
        model,
        temperature: 0.3,
        ...(maxOutputTokens ? { max_tokens: maxOutputTokens } : {}),
        ...(isDeepSeek && disableThinking !== false ? { thinking: { type: 'disabled' } } : {}),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are a precise Chinese nutrition and fitness AI assistant. Always respond strictly with valid JSON.' },
          { role: 'user', content }
        ]
      };
      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(bodyPayload)
      }, timeoutMs || 45000);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`AI 接口返回 ${res.status}：${errText.slice(0, 160)}`);
      }
      const data = await res.json();
      const choice = data && data.choices && data.choices[0];
      const text = choice && choice.message && choice.message.content;
      if (!text) {
        if (choice && choice.finish_reason === 'length') {
          throw new Error('模型输出达到长度上限，请稍后重试');
        }
        throw new Error('OpenAI 兼容接口未返回有效内容');
      }
      return text;
    }

    // Native Gemini Developer API (AI Studio) or explicit Vertex AI Express Mode
    const endpoint = protocol === 'vertex'
      ? `${baseUrl}/v1/publishers/google/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
      : `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const headers = { 'Content-Type': 'application/json' };
    if (protocol !== 'vertex') {
      headers['x-goog-api-key'] = apiKey;
    }
    const parts = [{ text: prompt }];
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: imageBase64
        }
      });
    }
    const generationConfig = {
      temperature: 0.3,
      responseMimeType: 'application/json'
    };
    if (maxOutputTokens) generationConfig.maxOutputTokens = maxOutputTokens;
    // Keep Gemini 3 / rolling latest flash responsive instead of spending 20s+ in deep thinking
    if (protocol === 'gemini' && /(gemini-3|flash-latest|flash-lite-latest)/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
    }

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig
      })
    }, timeoutMs || 45000);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini 返回 ${res.status}：${errText.slice(0, 260)}`);
    }
    const data = await res.json();
    const text = data && data.candidates && data.candidates[0] &&
      data.candidates[0].content && data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map((p) => p.text || '').join('\n');
    if (!text) throw new Error('Gemini 未返回有效文本内容');
    return text;
  }

  async function listAvailableModels(aiSettings) {
    const settings = aiSettings || {};
    const apiKey = String(settings.apiKey || '').trim();
    if (!apiKey) throw new Error('请先填入 API Key');
    const protocol = settings.protocol === 'openai' ? 'openai' : 'gemini';

    if (protocol === 'openai') {
      const baseUrl = normalizeBaseUrl(settings.baseUrl, 'openai');
      const endpoint = baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
      const res = await fetchWithTimeout(endpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` }
      }, 15000);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`获取模型列表失败 (${res.status})：${errText.slice(0, 180)}`);
      }
      const data = await res.json();
      const rows = (data && Array.isArray(data.data)) ? data.data : [];
      return rows.map((m) => String(m.id || '')).filter(Boolean);
    }

    const baseUrl = normalizeBaseUrl(settings.baseUrl, 'gemini');
    const res = await fetchWithTimeout(`${baseUrl}/v1beta/models?pageSize=50`, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey }
    }, 15000);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`获取模型列表失败 (${res.status})：${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    const list = (data && Array.isArray(data.models) ? data.models : [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((name) => name.includes('gemini'));
    return list;
  }

  async function testConnection(aiSettings, customTimeoutMs) {
    const t0 = Date.now();
    const raw = await callModel({
      aiSettings,
      prompt: 'Reply ONLY with valid JSON: {"ok":true}',
      timeoutMs: customTimeoutMs || 25000
    });
    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
    const parsed = root.FitCore.GeminiParser.extractJsonPayload(raw);
    return { ok: true, elapsedSec, message: `连接成功 (${elapsedSec}s)`, raw: parsed };
  }

  function shortProbeError(errMsg) {
    const s = String(errMsg || '');
    if (s.includes('429')) return '429 配额不足';
    if (s.includes('404')) return '404 已下线/不可用';
    if (s.includes('403')) return '403 无权限';
    if (s.includes('401')) return '401 Key 无效';
    if (s.includes('超时')) return '超时';
    return s.slice(0, 28) || '不可用';
  }

  async function probeWorkingModels(aiSettings, onProgress) {
    const rawModels = await listAvailableModels(aiSettings);
    const isGemini = aiSettings.protocol !== 'openai';
    // Skip audio-TTS / image-gen-only / customtools models when probing chat/vision models
    const filtered = isGemini
      ? rawModels.filter((m) => !/(tts|image|embedding|aqa|customtools)/i.test(m))
      : rawModels;

    // Prioritize fast flash-lite / flash models first so user gets a green hit right away
    const priorityScore = (m) => {
      if (m === 'deepseek-flash') return 0;
      if (m === 'gemini-2.5-flash-lite') return 1;
      if (m === 'gemini-flash-lite-latest') return 2;
      if (m === 'gemini-3-flash-preview') return 3;
      if (m === 'gemini-flash-latest') return 4;
      if (/flash/i.test(m)) return 5;
      return 10;
    };
    const candidates = filtered.slice().sort((a, b) => priorityScore(a) - priorityScore(b)).slice(0, 8);
    const results = [];

    for (const model of candidates) {
      if (typeof onProgress === 'function') onProgress({ testing: model, results: results.slice() });
      try {
        const res = await testConnection({ ...aiSettings, model }, 12000);
        results.push({ model, ok: true, elapsedSec: res.elapsedSec, reason: `${res.elapsedSec}s` });
      } catch (err) {
        results.push({ model, ok: false, elapsedSec: null, reason: shortProbeError(err.message) });
      }
      if (typeof onProgress === 'function') onProgress({ testing: null, results: results.slice() });
    }
    return results;
  }

  async function analyzeMeal({ aiSettings, userText, mealType, imageBase64, mimeType }) {
    const Parser = root.FitCore.GeminiParser;
    const raw = await callModel({
      aiSettings,
      prompt: Parser.buildMealAnalysisPrompt(userText, mealType),
      imageBase64,
      mimeType
    });
    return Parser.sanitizeMealAnalysis(Parser.extractJsonPayload(raw));
  }

  async function analyzeGarminScreenshot({ aiSettings, imageBase64, mimeType }) {
    const Parser = root.FitCore.GeminiParser;
    const raw = await callModel({
      aiSettings,
      prompt: Parser.buildGarminScreenshotPrompt(),
      imageBase64,
      mimeType
    });
    return Parser.sanitizeGarminAnalysis(Parser.extractJsonPayload(raw));
  }

  async function generateOrReviewPlan({ aiSettings, profile, recentSummaries, muscleMap, calorieFloor, fallbackPlan }) {
    const Parser = root.FitCore.GeminiParser;
    const raw = await callModel({
      aiSettings,
      prompt: Parser.buildPlanReviewPrompt({ profile, recentSummaries, muscleMap, calorieFloor })
    });
    return Parser.sanitizePlanResponse(Parser.extractJsonPayload(raw), profile, fallbackPlan);
  }

  async function generateMealPlan({ aiSettings, startDateStr, daysCount, targetKcalByDate, profile, weeklySchedule, fallbackPlans, onProgress }) {
    const Parser = root.FitCore.GeminiParser;
    const NutritionMath = root.FitCore.NutritionMath;
    const totalDays = Math.max(1, Math.min(7, Math.round(Number(daysCount) || 3)));

    // Split > 3 days into compact 2~3 day chunks run in parallel so 7-day generation finishes in ~5-8s instead of timing out!
    const chunks = [];
    if (totalDays <= 3) {
      chunks.push({ offset: 0, count: totalDays });
    } else {
      let off = 0;
      while (off < totalDays) {
        const cnt = Math.min(off === 0 ? 2 : (totalDays - off <= 3 ? totalDays - off : 2), totalDays - off);
        chunks.push({ offset: off, count: cnt });
        off += cnt;
      }
    }

    let completedChunks = 0;
    let aiSucceededDays = 0;
    let lastError = null;
    const merged = {};

    const runChunk = async (chunk) => {
      const chunkStart = NutritionMath.addDays(startDateStr, chunk.offset);
      const chunkTargets = {};
      for (let i = 0; i < chunk.count; i++) {
        const d = NutritionMath.addDays(chunkStart, i);
        chunkTargets[d] = (targetKcalByDate && targetKcalByDate[d]) || 1800;
      }
      try {
        const raw = await callModel({
          aiSettings,
          prompt: Parser.buildMealPlanPrompt({
            startDateStr: chunkStart,
            daysCount: chunk.count,
            targetKcalByDate: chunkTargets,
            profile,
            weeklySchedule
          }),
          timeoutMs: 35000,
          maxOutputTokens: 4096
        });
        const parsedChunk = Parser.sanitizeMealPlanResponse(Parser.extractJsonPayload(raw), chunkStart, chunk.count, fallbackPlans);
        Object.assign(merged, parsedChunk);
        aiSucceededDays += Object.keys(parsedChunk).length;
      } catch (err) {
        lastError = err;
        for (let i = 0; i < chunk.count; i++) {
          const d = NutritionMath.addDays(chunkStart, i);
          if (fallbackPlans && fallbackPlans[d]) merged[d] = fallbackPlans[d];
        }
      } finally {
        completedChunks += 1;
        if (typeof onProgress === 'function') {
          onProgress({ completedChunks, totalChunks: chunks.length, completedDays: Object.keys(merged).length, totalDays });
        }
      }
    };

    await Promise.all(chunks.map(runChunk));

    if (aiSucceededDays === 0 && lastError) {
      throw lastError;
    }
    return { plans: merged, aiSucceededDays, totalDays, partialFallback: aiSucceededDays < totalDays };
  }

  async function swapSingleMeal({ aiSettings, mealType, targetKcal, currentRecipeName, profile }) {
    const Parser = root.FitCore.GeminiParser;
    const raw = await callModel({
      aiSettings,
      prompt: Parser.buildSwapMealPrompt({ mealType, targetKcal, currentRecipeName, profile })
    });
    return Parser.sanitizeMealRecipe(Parser.extractJsonPayload(raw), mealType);
  }

  root.FitApp = root.FitApp || {};
  root.FitApp.GeminiClient = {
    callModel,
    listAvailableModels,
    probeWorkingModels,
    testConnection,
    analyzeMeal,
    analyzeGarminScreenshot,
    generateOrReviewPlan,
    generateMealPlan,
    swapSingleMeal
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
