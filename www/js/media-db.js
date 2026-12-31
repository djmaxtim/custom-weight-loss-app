(function (root) {
  'use strict';

  const DB_NAME = 'custom_weight_loss_media_v1';
  const STORE_NAME = 'meal_photos';

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB 不可用'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function compressImageFile(file, maxEdgePx, quality) {
    const limit = maxEdgePx || 1024;
    const q = quality || 0.78;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('解码图片失败'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > limit || h > limit) {
            if (w >= h) {
              h = Math.round((h * limit) / w);
              w = limit;
            } else {
              w = Math.round((w * limit) / h);
              h = limit;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ dataUrl, base64, mimeType: 'image/jpeg', width: w, height: h });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function savePhotoThumbnail(id, fileOrDataUrl) {
    try {
      let dataUrl = fileOrDataUrl;
      if (fileOrDataUrl && typeof fileOrDataUrl !== 'string') {
        const compressed = await compressImageFile(fileOrDataUrl, 640, 0.72);
        dataUrl = compressed.dataUrl;
      }
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ id, dataUrl, createdAt: Date.now() });
        tx.oncomplete = () => resolve(id);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_e) {
      return null;
    }
  }

  async function getPhotoThumbnail(id) {
    if (!id) return null;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result ? req.result.dataUrl : null);
        req.onerror = () => resolve(null);
      });
    } catch (_e) {
      return null;
    }
  }

  root.FitApp = root.FitApp || {};
  root.FitApp.MediaDB = {
    compressImageFile,
    savePhotoThumbnail,
    getPhotoThumbnail
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
