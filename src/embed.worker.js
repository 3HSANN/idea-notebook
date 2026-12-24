// Runs a small language model inside the browser tab. Kept in a worker so it cannot reach saved settings.
let pipe;
self.onmessage = async ({ data: { id, texts } }) => {
  try {
    if (!pipe) {
      const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2');
      pipe = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        dtype: 'q8', device: 'wasm',
        progress_callback: (p) => { if (p.status === 'progress' && /onnx$/.test(p.file || '')) self.postMessage({ progress: Math.round(p.progress) }); },
      });
    }
    const out = await pipe(texts, { pooling: 'mean', normalize: true });
    self.postMessage({ id, vectors: out.tolist() });
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
