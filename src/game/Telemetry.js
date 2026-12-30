const VISITOR_KEY = 'aegis_visitor_id_v1';
const CALLSIGN_KEY = 'aegis_pilot_callsign_v1';

function getOrCreateVisitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return 'p_anon';
  }
}

export class Telemetry {
  static visitorId = getOrCreateVisitorId();

  static getSavedCallsign() {
    try {
      return localStorage.getItem(CALLSIGN_KEY) || '';
    } catch {
      return '';
    }
  }

  static saveCallsign(name) {
    try {
      localStorage.setItem(CALLSIGN_KEY, name);
    } catch {
      // Ignore storage error
    }
  }

  static track(eventType, payload = {}) {
    try {
      const body = JSON.stringify({
        visitorId: this.visitorId,
        eventType,
        referrer: document.referrer ? document.referrer.slice(0, 120) : '',
        ...payload
      });
      if (navigator.sendBeacon && eventType === 'page_view') {
        const blob = new Blob([body], { type: 'application/json' });
        navigator.sendBeacon('/api/track', blob);
        return;
      }
      fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true
      }).catch(() => {});
    } catch {
      // Ignore offline/local dev errors silently
    }
  }

  /** Files a Daily Run and resolves to { pilots, beaten }, or null when offline. No form, no name. */
  static async submitDaily(run) {
    try {
      const res = await fetch('/api/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId: this.visitorId, ...run }),
        keepalive: true
      });
      const { ok, pilots, beaten } = await res.json();
      return ok ? { pilots, beaten } : null;
    } catch {
      return null;
    }
  }

  static async fetchLeaderboard(limit = 20) {
    try {
      const res = await fetch(`/api/leaderboard?limit=${limit}`);
      if (!res.ok) return { ok: false, entries: [] };
      return await res.json();
    } catch {
      return { ok: false, entries: [] };
    }
  }

  static async submitScore({ callsign, shipId, sectorId, score, kills, weaponLevel, rank }) {
    try {
      const res = await fetch('/api/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callsign,
          shipId,
          sectorId,
          score,
          kills,
          weaponLevel,
          rank
        })
      });
      return await res.json();
    } catch {
      return { ok: false, error: 'Offline or server unavailable' };
    }
  }
}
