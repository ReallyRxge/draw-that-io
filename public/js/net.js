// The connection to the server. Phones drop it whenever they lock, so it keeps coming back.
export function connect(hello, { onMessage, onStatus }) {
  let ws, closed = false, tries = 0, timer, seat = null;
  const open = () => {
    clearTimeout(timer);
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    const mine = ws;
    ws.onopen = () => ws.send(JSON.stringify(seat ? { t: 'join', ...seat, resume: true } : hello));
    ws.onmessage = e => {
      if (mine !== ws) return;
      const m = JSON.parse(e.data);
      if (m.t === 'welcome') { seat = { code: m.code, token: m.token }; tries = 0; onStatus('open'); }
      if (m.t === 'refused' && seat && !m.msg) m.msg = 'You were away too long and lost your seat. Join again to carry on.';
      if (m.t === 'refused' || m.t === 'kicked') closed = true;
      onMessage(m);
      if (closed) ws.close();
    };
    ws.onclose = e => {
      if (closed || mine !== ws) return;
      if (e.code === 4001) { closed = true; return onMessage({ t: 'refused', msg: 'You opened this game in another tab, so this one stopped.', keep: true }); }
      if (!seat && tries >= 3) { closed = true; return onMessage({ t: 'refused', msg: 'Can\'t reach the game server. Check your connection and try again.' }); }
      onStatus('lost');
      timer = setTimeout(open, Math.min(5000, 400 * 2 ** tries++));
    };
  };
  const wake = () => { if (!document.hidden && !closed && ws.readyState > 1) open(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', wake);
  // Lets the server tell a quiet player from a phone that has vanished.
  const beat = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 20000);
  open();
  return {
    send: m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
    close: () => { closed = true; clearTimeout(timer); clearInterval(beat); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); ws.close(); },
  };
}
