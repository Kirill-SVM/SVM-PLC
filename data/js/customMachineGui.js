// Machine GUI: pressure tank with vent valve (Controller DO5). Control logic runs in firmware
// (/api/machine/valve); this page only shows state and sends mode / manual valve requests.
(function () {
    const MAX_PA = 500, OPEN_PA = 200, CLOSE_PA = 100;
    const API = '/api/machine/valve';

    const CSS = `
    .mg{--bg:#0f172a;--card:#1e293b;--line:#334155;--txt:#e2e8f0;--dim:#94a3b8;--ok:#22c55e;--bad:#ef4444;--acc:#38bdf8;
        font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--txt);background:var(--bg);
        border-radius:16px;padding:20px;max-width:760px;margin:0 auto;box-sizing:border-box}
    .mg *{box-sizing:border-box}
    .mg-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
    .mg-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;font-size:13px;
        background:var(--card);border:1px solid var(--line);color:var(--dim)}
    .mg-chip::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--dim)}
    .mg-chip.ok{color:var(--txt)}.mg-chip.ok::before{background:var(--ok)}
    .mg-chip.bad{color:#fecaca;border-color:var(--bad)}.mg-chip.bad::before{background:var(--bad)}
    .mg-main{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:16px;align-items:center}
    @media(max-width:600px){.mg-main{grid-template-columns:1fr}}
    .mg-card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}
    .mg-svg{width:100%;height:auto;display:block}
    .mg-read{font-size:56px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
    .mg-read small{font-size:22px;font-weight:500;color:var(--dim);margin-left:6px}
    .mg-read.over{color:var(--bad)}
    .mg-warn{color:var(--bad);font-size:13px;min-height:18px;margin:6px 0 10px}
    .mg-gauge{position:relative;height:12px;border-radius:6px;background:#0b1220;margin:18px 0 26px}
    .mg-fill{height:100%;border-radius:6px;width:0}
    .mg-mark{position:absolute;top:-5px;width:2px;height:22px;background:var(--txt);opacity:.7}
    .mg-mark span{position:absolute;top:24px;left:50%;transform:translateX(-50%);font-size:11px;color:var(--dim);white-space:nowrap}
    .mg-row{display:flex;gap:8px;margin-top:12px}
    .mg-label{font-size:12px;color:var(--dim);text-transform:uppercase;letter-spacing:.06em;margin-top:14px}
    .mg-btn{flex:1;padding:10px 0;border-radius:10px;border:1px solid var(--line);background:#0b1220;color:var(--txt);
        font-size:15px;cursor:pointer}
    .mg-btn.on{background:var(--acc);border-color:var(--acc);color:#04202e;font-weight:600}
    .mg-btn:disabled{opacity:.4;cursor:not-allowed}
    .mg-msg{min-height:18px;margin-top:10px;font-size:13px;color:var(--bad)}
    `;

    const TANK_SVG = `
    <svg class="mg-svg" viewBox="0 -70 320 370" aria-label="Tank">
      <defs>
        <radialGradient id="mgGrad" cx="35%" cy="30%" r="80%">
          <stop offset="0" class="mg-s1" stop-color="#7dd3fc"/><stop offset="1" class="mg-s2" stop-color="#0369a1"/>
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="276" rx="95" ry="10" fill="#000" opacity=".25"/>
            <g class="mg-tankg" style="transform-origin:160px 270px">
        <rect class="mg-body" x="70" y="70" width="180" height="200" rx="60" fill="url(#mgGrad)" stroke="#e2e8f0" stroke-opacity=".5" stroke-width="3"/>
        <ellipse cx="125" cy="115" rx="30" ry="14" fill="#fff" opacity=".18" transform="rotate(-20 125 115)"/>
      </g>
      <g class="mg-valve">
        <g class="mg-puffs"></g>
        <rect class="mg-pipe" x="154" y="30" width="12" height="40" fill="#64748b"/>
        <rect class="mg-vbody" x="120" y="18" width="80" height="22" rx="6" fill="#ef4444"/>
        <text class="mg-vtxt" x="160" y="34" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">CLOSED</text>
      </g>
    </svg>`;

    function lerp(a, b, t) { return a + (b - a) * t; }
    function mix(c1, c2, t) { return c1.map((v, i) => Math.round(lerp(v, c2[i], t))); }
    function rgb(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; }
    function tankColors(pa) {
        const t = Math.min(Math.max(pa / MAX_PA, 0), 1);
        const calm = [[125, 211, 252], [3, 105, 161]], warm = [[253, 186, 116], [194, 65, 12]], hot = [[252, 165, 165], [185, 28, 28]];
        if (pa > MAX_PA) return [rgb(hot[0]), rgb(hot[1])];
        const u = Math.min(t * 1.25, 1);
        return [rgb(mix(calm[0], warm[0], u)), rgb(mix(calm[1], warm[1], u))];
    }

    window.customMachineGui = {
        mount(container, controller) {
            this.unmount();
            this.controller = controller;
            this.pa = null;          // latest pressure (Pa) or null
            this.shown = 0;          // animated pressure
            this.status = null;      // last /api/machine/valve reply
            this.puffs = [];

            container.innerHTML = `<style>${CSS}</style>
            <div class="mg">
              <div class="mg-chips">
                <span class="mg-chip" data-chip="plc">PLC</span>
                <span class="mg-chip" data-chip="fault">Sensor</span>
                <span class="mg-chip" data-chip="mode">Mode</span>
              </div>
              <div class="mg-main">
                <div class="mg-card">${TANK_SVG}</div>
                <div class="mg-card">
                  <div class="mg-label">Tank pressure</div>
                  <div class="mg-read"><span data-el="val">--</span><small>Pa</small></div>
                  <div class="mg-warn" data-el="warn"></div>
                  <div class="mg-gauge">
                    <div class="mg-fill" data-el="fill"></div>
                    <div class="mg-mark" style="left:${CLOSE_PA / MAX_PA * 100}%"><span>${CLOSE_PA} close</span></div>
                    <div class="mg-mark" style="left:${OPEN_PA / MAX_PA * 100}%"><span>${OPEN_PA} open</span></div>
                    <div class="mg-mark" style="left:100%"><span>${MAX_PA}</span></div>
                  </div>
                  <div class="mg-label">Mode</div>
                  <div class="mg-row">
                    <button class="mg-btn" data-act="mode=auto">Auto</button>
                    <button class="mg-btn" data-act="mode=manual">Manual</button>
                  </div>
                  <div class="mg-label">Valve (manual only)</div>
                  <div class="mg-row">
                    <button class="mg-btn" data-act="open=1">Open</button>
                    <button class="mg-btn" data-act="open=0">Close</button>
                  </div>
                  <div class="mg-msg" data-el="msg"></div>
                </div>
              </div>
            </div>`;
            this.root = container;
            const q = s => container.querySelector(s);
            this.el = {
                val: q('[data-el=val]'), warn: q('[data-el=warn]'), fill: q('[data-el=fill]'), msg: q('[data-el=msg]'),
                plc: q('[data-chip=plc]'), fault: q('[data-chip=fault]'), mode: q('[data-chip=mode]'),
                tank: q('.mg-tankg'), s1: q('.mg-s1'), s2: q('.mg-s2'), puffs: q('.mg-puffs'),
                valve: q('.mg-valve'), vbody: q('.mg-vbody'), vtxt: q('.mg-vtxt'), read: q('.mg-read'),
                btns: container.querySelectorAll('.mg-btn')
            };
            this.onClick = e => {
                const b = e.target.closest('[data-act]');
                if (b && !b.disabled) this.request(b.dataset.act);
            };
            container.addEventListener('click', this.onClick);

            this.running = true;
            this.pollState();
            this.timer = setInterval(() => this.pollState(), 500);
            const frame = ts => {
                if (!this.running) return;
                this.animate(ts);
                this.raf = requestAnimationFrame(frame);
            };
            this.raf = requestAnimationFrame(frame);
            this.render();
        },

        unmount() {
            this.running = false;
            clearInterval(this.timer);
            if (this.raf) cancelAnimationFrame(this.raf);
            if (this.root && this.onClick) this.root.removeEventListener('click', this.onClick);
        },

        async request(query) {
            try {
                const data = await this.fetchStatus(`${API}?${query}`);
                this.el.msg.textContent = data.message || '';
                this.status = data;
            } catch (err) {
                this.el.msg.textContent = 'Request failed: ' + err.message;
            }
            this.render();
        },

        async fetchStatus(url) {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), 2000);
            try {
                return await (await fetch(url, { signal: ctl.signal })).json();
            } finally {
                clearTimeout(t);
            }
        },

        async pollState() {
            if (this.busy || !this.root || this.root.offsetParent === null) return;   // only while visible
            this.busy = true;
            try {
                this.status = await this.fetchStatus(API);
            } catch (err) {
                this.status = null;   // keep polling; render shows unknown state
            } finally {
                this.busy = false;
            }
            this.render();
        },

        onDataUpdate(modules, controller) {
            this.controller = controller;   // values come from the firmware status endpoint
            this.render();
        },

        isFresh() { return !!(this.status && this.status.fresh); },

        currentPa() {
            const s = this.status;
            return this.isFresh() && s.pressure_ok && typeof s.pressure_pa === 'number' ? s.pressure_pa : null;
        },

        // true / false, or null when unknown
        valveOpen() {
            const s = this.status;
            return this.isFresh() && typeof s.valve_output === 'boolean' ? s.valve_output : null;
        },

        render() {
            if (!this.el) return;
            const e = this.el, s = this.status;
            const connected = !!(this.controller && this.controller.isConnected);
            const pa = this.currentPa();
            const fresh = this.isFresh();
            const fault = !!s && !!s.fault;
            const manual = !!s && s.mode === 'manual';

            e.plc.textContent = connected ? 'PLC connected' : 'PLC disconnected';
            e.plc.className = 'mg-chip ' + (connected ? 'ok' : 'bad');
            e.fault.textContent = fault ? 'Sensor fault - venting' : (fresh ? 'Sensor OK' : 'Sensor unknown');
            e.fault.className = 'mg-chip ' + (fault ? 'bad' : (fresh ? 'ok' : ''));
            e.mode.textContent = s ? (manual ? 'Manual' : 'Auto') : 'Mode unknown';
            e.mode.className = 'mg-chip ' + (s ? 'ok' : '');

            e.val.textContent = pa === null ? (fresh ? '--' : 'No data') : pa.toFixed(0);
            e.val.parentNode.style.fontSize = pa === null ? '32px' : '';
            e.val.nextElementSibling.style.display = pa === null ? 'none' : '';
            const over = pa !== null && pa > MAX_PA;
            e.read.classList.toggle('over', over);
            e.warn.textContent = over ? 'Over limit - valve forced open' : (fault ? 'Pressure signal missing or invalid' : (fresh ? '' : 'No fresh data from PLC'));
            this.targetPa = pa === null ? 0 : pa;

            const open = this.valveOpen();
            e.vbody.setAttribute('fill', open === null ? '#64748b' : (open ? '#22c55e' : '#ef4444'));
            e.vtxt.textContent = open === null ? 'UNKNOWN' : (open ? 'OPEN' : 'CLOSED');
            this.neutral = pa === null;

            e.btns.forEach(b => {
                const act = b.dataset.act;
                if (act.startsWith('mode=')) b.classList.toggle('on', !!s && act === 'mode=' + (manual ? 'manual' : 'auto'));
                else {
                    b.disabled = !(manual && fresh && !fault);
                    b.classList.toggle('on', manual && !!s && act === 'open=' + (s.valve_open ? '1' : '0'));
                }
            });
        },

        animate(ts) {
            const e = this.el;
            const target = this.targetPa || 0;
            this.shown += (target - this.shown) * 0.12;
            if (Math.abs(target - this.shown) < 0.05) this.shown = target;

            const t = Math.min(Math.max(this.shown / MAX_PA, 0), 1.1);
            const scale = 0.82 + 0.3 * t;             // relaxed -> fully inflated
            const bulge = 1 + 0.12 * t;
            e.tank.style.transform = `scale(${(scale * bulge).toFixed(3)}, ${scale.toFixed(3)})`;
            const [c1, c2] = this.neutral ? ['rgb(148,163,184)', 'rgb(71,85,105)'] : tankColors(this.shown);
            e.s1.setAttribute('stop-color', c1);
            e.s2.setAttribute('stop-color', c2);
            const fillPct = Math.min(this.shown / MAX_PA, 1) * 100;
            e.fill.style.width = fillPct + '%';
            e.fill.style.background = this.shown > MAX_PA ? '#ef4444' : c2;

            // valve + puffs ride on the tank top
            e.valve.setAttribute('transform', `translate(0 ${(270 - 200 * scale - 70).toFixed(1)})`);
            this.animatePuffs(ts, this.valveOpen() === true);
        },

        animatePuffs(ts, open) {
            const g = this.el.puffs;
            const last = this.lastTs || ts;
            const dt = Math.min((ts - last) / 1000, 0.1);
            this.lastTs = ts;
            if (open && Math.random() < dt * 14) {
                const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                c.setAttribute('fill', '#e2e8f0');
                g.appendChild(c);
                this.puffs.push({ c, x: 160 + (Math.random() - 0.5) * 8, y: 18, r: 3, life: 0 });
            }
            this.puffs = this.puffs.filter(p => {
                p.life += dt;
                p.y -= 45 * dt;
                p.x += (p.life * 18) * dt;
                p.r += 9 * dt;
                if (p.life > 1.2) { p.c.remove(); return false; }
                p.c.setAttribute('cx', p.x.toFixed(1));
                p.c.setAttribute('cy', p.y.toFixed(1));
                p.c.setAttribute('r', p.r.toFixed(1));
                p.c.setAttribute('opacity', (0.5 * (1 - p.life / 1.2)).toFixed(2));
                return true;
            });
        }
    };
})();
