// Same-origin by default. Configure API URL/token before loading this file when hosted separately.
window.GHALAMYAR_API_CONFIG = window.GHALAMYAR_API_CONFIG || { baseUrl: 'https://galam-yar.apps.teh11.abrhapaas.com', token: '' };
window.GhalamYarAPI = (() => {
  const config = window.GHALAMYAR_API_CONFIG;
  const url = path => `${config.baseUrl.replace(/\/$/, '')}${path}`;
  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (config.token) headers.set('Authorization', `Bearer ${config.token}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(url(path), { ...options, headers });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.detail || `HTTP ${response.status}`);
    }
    return response;
  }
  async function readBroadcast(started, onProgress) {
    const response = await request(started.events_url);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', result;
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/); buffer = events.pop();
      for (const event of events) {
        const type = event.match(/^event:\s*(.+)$/m)?.[1] || 'progress';
        const data = event.split(/\r?\n/).find(line => line.startsWith('data:'))?.slice(5).trim();
        if (!data) continue;
        const item = JSON.parse(data); onProgress?.(item, type); if (type === 'done') result = item;
      }
    }
    return result;
  }
  return {
    async rewrite(payload, onChunk) {
      const response = await request('/api/ai/rewrite', { method: 'POST', body: JSON.stringify({ ...payload, stream: true }) });
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '', complete = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/); buffer = events.pop();
        for (const event of events) {
          const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
          if (!data) continue;
          const payload = JSON.parse(data);
          if (payload.message) throw new Error(payload.message);
          if (payload.text) { complete += payload.text; onChunk?.(complete, payload.text); }
        }
      }
      return complete;
    },
    async transcribe(file) {
      const form = new FormData(); form.append('audio', file, file.name || 'voice.webm');
      return (await (await request('/api/voice/transcribe', { method: 'POST', body: form })).json()).text;
    },
    async broadcast(payload, onProgress) {
      const started = await (await request('/api/eitaa/broadcast', { method: 'POST', body: JSON.stringify(payload) })).json();
      return readBroadcast(started, onProgress);
    },
    async broadcastMedia(payload, file, onProgress) {
      const form = new FormData(); form.append('channel_ids', JSON.stringify(payload.channel_ids)); form.append('content', payload.content); form.append('anti_flood_delay', String(payload.anti_flood_delay || 2)); form.append('mode', payload.mode || 'clean'); form.append('media', file, file.name || 'ghalamyar-image.png');
      const started = await (await request('/api/eitaa/broadcast/media', { method: 'POST', body: form })).json();
      return readBroadcast(started, onProgress);
    },
    async getChannels() { return (await (await request('/api/channels')).json()).channels; },
    async analyzeChannel(url) {
      return (await (await request('/api/channels/analyze', {
        method: 'POST', body: JSON.stringify({ url })
      })).json());
    },
    async syncChannels(channels) { return (await (await request('/api/channels', { method: 'POST', body: JSON.stringify(channels) })).json()); },
    async createTask(task) { return (await (await request('/api/tasks', { method: 'POST', body: JSON.stringify(task) })).json()); },
  };
})();
