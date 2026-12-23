/* U²-NetP offline foreground segmentation. See LICENSES.txt for model and runtime notices. */
(() => {
  'use strict';
  const assetPath = new URL('runtime.js', document.currentScript.src).href;
  const jobs = new Map();
  let starting = null, worker = null, next = 0;
  function reset(error) {
    if (worker) worker.terminate();
    worker = null;
    starting = null;
    for (const job of jobs.values()) job.reject(error);
    jobs.clear();
  }
  function prepare() {
    if (starting) return starting;
    starting = new Promise((resolve, reject) => {
      if (!window.Worker || !window.WebAssembly || !window.DecompressionStream) {
        reject(new Error('当前环境不支持本地抠图，请使用新版 Chrome。'));
        return;
      }
      const script = document.createElement('script');
      script.src = assetPath;
      const fail = (msg) => {
        const e = msg instanceof Error ? msg : new Error(msg);
        reject(e);
        reset(e);
      };
      script.onerror = () => {
        script.remove();
        fail('本地抠图资源缺失，请保留完整的 engine 文件夹。');
      };
      script.onload = () => {
        script.remove();
        const bundle = window.__silhouetteAssets;
        delete window.__silhouetteAssets;
        try {
          const code = new Blob([bundle.runtime, '\n', bundle.processor], { type: 'text/javascript' });
          const url = URL.createObjectURL(code);
          let local;
          try {
            local = worker = new Worker(url);
          } finally { URL.revokeObjectURL(url); }
          local.onerror = e => fail(e.message || '抠图引擎未能启动，请使用新版 Chrome。');
          local.onmessage = ({ data }) => {
            if (data.ready) { resolve(local); return; }
            if (!data.id) { fail(data.error || '本地模型加载失败'); return; }
            const job = jobs.get(data.id);
            if (!job) return;
            jobs.delete(data.id);
            if (data.error) job.reject(new Error(data.error));
            else job.resolve(data.gray);
          };
          local.postMessage({ wasm: bundle.wasm, weights: bundle.weights });
        } catch (error) { fail(error); }
      };
      document.head.appendChild(script);
    });
    return starting;
  }
  const canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  async function segment(source, progress) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
    if (!w || !h) throw new Error('无法读取空白画布');
    const scaled = canvas(320, 320);
    const ctx = scaled.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 320, 320);
    ctx.drawImage(source, 0, 0, 320, 320);
    const rgba = ctx.getImageData(0, 0, 320, 320).data;
    if (!starting) progress?.('正在加载本地抠图模型…');
    const local = await prepare();
    progress?.('正在识别照片主体…');
    const id = ++next;
    const mask = await new Promise((resolve, reject) => {
      jobs.set(id, { resolve, reject });
      try { local.postMessage({ id, rgba }, [rgba.buffer]); }
      catch (e) { jobs.delete(id); reject(e); }
    });
    ctx.putImageData(new ImageData(mask, 320, 320), 0, 0);
    const ratio = Math.min(1, 800 / Math.max(w, h));
    const out = canvas(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)));
    const g = out.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(scaled, 0, 0, out.width, out.height);
    return out;
  }
  window.SilhouetteEngine = Object.freeze({ segment });
})();
