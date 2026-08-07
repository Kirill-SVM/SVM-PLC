class ClimateGraphHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'Climate Graph Demo';
        this.description = 'API-only demo: module 1 channel 1 = temperature, channel 2 = humidity';

        this.pollInterval = null;
        this.maxPoints = 180;
        this.samples = [];

        this.canvas = null;
        this.ctx = null;

        this.currentTemp = null;
        this.currentHumidity = null;
        this.tempUnit = 'degC';
        this.humidityUnit = '%RH';
    }

    async getHTML() {
        return `
            <div class="climate-hmi-shell">
                <style>
                    .climate-hmi-shell {
                        --bg1: #07121f;
                        --bg2: #0f2a42;
                        --panel: rgba(255, 255, 255, 0.07);
                        --panel-border: rgba(255, 255, 255, 0.14);
                        --text: #edf6ff;
                        --muted: #a9bfd2;
                        --t-color: #ff7d6b;
                        --h-color: #5ecbff;
                        padding: 20px;
                        min-height: 520px;
                        border-radius: 12px;
                        color: var(--text);
                        background:
                            radial-gradient(1200px 600px at 85% -10%, rgba(94, 203, 255, 0.20), transparent 60%),
                            radial-gradient(900px 500px at -10% 120%, rgba(255, 125, 107, 0.20), transparent 60%),
                            linear-gradient(145deg, var(--bg1), var(--bg2));
                        border: 1px solid rgba(255, 255, 255, 0.1);
                        box-shadow: 0 20px 40px rgba(0, 0, 0, 0.25);
                        font-family: Arial, sans-serif;
                    }

                    .climate-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 16px;
                        gap: 12px;
                    }

                    .climate-title {
                        margin: 0;
                        font-size: 24px;
                        letter-spacing: 0.3px;
                    }

                    .climate-subtitle {
                        margin: 4px 0 0;
                        font-size: 13px;
                        color: var(--muted);
                    }

                    .climate-status {
                        padding: 8px 12px;
                        border-radius: 999px;
                        background: rgba(255, 255, 255, 0.08);
                        border: 1px solid var(--panel-border);
                        font-size: 12px;
                        color: var(--muted);
                    }

                    .climate-cards {
                        display: grid;
                        grid-template-columns: repeat(2, minmax(180px, 1fr));
                        gap: 12px;
                        margin-bottom: 14px;
                    }

                    .climate-card {
                        background: var(--panel);
                        border: 1px solid var(--panel-border);
                        border-radius: 10px;
                        padding: 12px;
                        backdrop-filter: blur(4px);
                    }

                    .climate-label {
                        font-size: 12px;
                        color: var(--muted);
                        margin-bottom: 4px;
                        text-transform: uppercase;
                        letter-spacing: 0.8px;
                    }

                    .climate-value {
                        font-size: 34px;
                        font-weight: bold;
                        line-height: 1;
                    }

                    .climate-value.temp {
                        color: var(--t-color);
                    }

                    .climate-value.hum {
                        color: var(--h-color);
                    }

                    .climate-graph-wrap {
                        background: var(--panel);
                        border: 1px solid var(--panel-border);
                        border-radius: 12px;
                        padding: 10px;
                    }

                    .climate-legend {
                        display: flex;
                        gap: 14px;
                        padding: 4px 4px 8px;
                        color: var(--muted);
                        font-size: 12px;
                    }

                    .climate-legend-item {
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                    }

                    .climate-dot {
                        width: 10px;
                        height: 10px;
                        border-radius: 50%;
                    }

                    .climate-dot.temp {
                        background: var(--t-color);
                    }

                    .climate-dot.hum {
                        background: var(--h-color);
                    }

                    #climateGraphCanvas {
                        width: 100%;
                        height: 320px;
                        display: block;
                        border-radius: 8px;
                        background: rgba(8, 20, 32, 0.7);
                    }

                    @media (max-width: 760px) {
                        .climate-cards {
                            grid-template-columns: 1fr;
                        }

                        #climateGraphCanvas {
                            height: 260px;
                        }
                    }
                </style>

                <div class="climate-header">
                    <div>
                        <h2 class="climate-title">Climate Demo HMI</h2>
                        <p class="climate-subtitle">API source: /api/data, using module 1 channels 1-2</p>
                    </div>
                    <div id="climateStatus" class="climate-status">waiting for data...</div>
                </div>

                <div class="climate-cards">
                    <div class="climate-card">
                        <div class="climate-label">Temperature (M1 CH1)</div>
                        <div id="climateTempValue" class="climate-value temp">--</div>
                    </div>
                    <div class="climate-card">
                        <div class="climate-label">Humidity (M1 CH2)</div>
                        <div id="climateHumidityValue" class="climate-value hum">--</div>
                    </div>
                </div>

                <div class="climate-graph-wrap">
                    <div class="climate-legend">
                        <span class="climate-legend-item"><span class="climate-dot temp"></span>Temperature</span>
                        <span class="climate-legend-item"><span class="climate-dot hum"></span>Humidity</span>
                    </div>
                    <canvas id="climateGraphCanvas"></canvas>
                </div>
            </div>
        `;
    }

    async initialize() {
        this.canvas = document.getElementById('climateGraphCanvas');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

        this.resizeCanvas();
        window.addEventListener('resize', this.resizeCanvasBound = () => this.resizeCanvas());

        await this.fetchAndRender();
        this.pollInterval = setInterval(() => {
            this.fetchAndRender().catch(() => {});
        }, 1000);
    }

    resizeCanvas() {
        if (!this.canvas || !this.ctx) return;

        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        const width = Math.max(300, Math.floor(rect.width));
        const height = Math.max(180, Math.floor(rect.height));

        this.canvas.width = Math.floor(width * dpr);
        this.canvas.height = Math.floor(height * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.renderGraph();
    }

    async fetchAndRender() {
        const statusEl = document.getElementById('climateStatus');

        try {
            const response = await fetch(`/api/data?t=${Date.now()}`, { cache: 'no-store' });
            const result = await response.json().catch(() => ({ success: false, message: 'Invalid JSON' }));

            if (!response.ok || !result.success || !Array.isArray(result.modules)) {
                throw new Error(result.message || `HTTP ${response.status}`);
            }

            const module1 = result.modules.find(m => Number(m.moduleNo) === 1);
            if (!module1 || !Array.isArray(module1.channels)) {
                throw new Error('Module 1 not found in /api/data');
            }

            const ch1 = module1.channels.find(c => Number(c.channelNo) === 1);
            const ch2 = module1.channels.find(c => Number(c.channelNo) === 2);
            if (!ch1 || !ch2) {
                throw new Error('Module 1 channels 1/2 not found');
            }

            const tValue = this.readNumericChannelValue(ch1);
            const hValue = this.readNumericChannelValue(ch2);

            if (!Number.isFinite(tValue) || !Number.isFinite(hValue)) {
                throw new Error('Invalid numeric values from channels');
            }

            this.tempUnit = this.pickUnit(ch1, 'degC');
            this.humidityUnit = this.pickUnit(ch2, '%RH');
            this.currentTemp = tValue;
            this.currentHumidity = hValue;

            this.samples.push({
                t: Date.now(),
                temp: tValue,
                hum: hValue
            });

            if (this.samples.length > this.maxPoints) {
                this.samples = this.samples.slice(this.samples.length - this.maxPoints);
            }

            this.updateCards();
            this.renderGraph();

            if (statusEl) {
                statusEl.textContent = `live ${new Date().toLocaleTimeString()}`;
            }
        } catch (error) {
            if (statusEl) {
                statusEl.textContent = `error: ${error.message}`;
            }
            this.plcController.log(`ClimateGraphHMI error: ${error.message}`);
        }
    }

    readNumericChannelValue(channel) {
        if (Number.isFinite(Number(channel.scaled_value))) {
            return Number(channel.scaled_value);
        }
        return Number(channel.value);
    }

    pickUnit(channel, fallback) {
        const raw = String((channel && channel.unit) || '').trim();
        return raw.length > 0 ? raw : fallback;
    }

    updateCards() {
        const tempEl = document.getElementById('climateTempValue');
        const humEl = document.getElementById('climateHumidityValue');

        if (tempEl) {
            tempEl.textContent = `${this.currentTemp.toFixed(1)} ${this.tempUnit}`;
        }
        if (humEl) {
            humEl.textContent = `${this.currentHumidity.toFixed(1)} ${this.humidityUnit}`;
        }
    }

    renderGraph() {
        if (!this.ctx || !this.canvas) return;

        const ctx = this.ctx;
        const width = this.canvas.width / (window.devicePixelRatio || 1);
        const height = this.canvas.height / (window.devicePixelRatio || 1);

        ctx.clearRect(0, 0, width, height);

        const margin = { left: 44, right: 16, top: 14, bottom: 28 };
        const plotW = Math.max(1, width - margin.left - margin.right);
        const plotH = Math.max(1, height - margin.top - margin.bottom);

        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const y = margin.top + (plotH * i / 5);
            ctx.beginPath();
            ctx.moveTo(margin.left, y);
            ctx.lineTo(margin.left + plotW, y);
            ctx.stroke();
        }

        if (this.samples.length < 2) {
            ctx.fillStyle = 'rgba(237, 246, 255, 0.55)';
            ctx.font = '13px Arial';
            ctx.fillText('Collecting data...', margin.left + 10, margin.top + 22);
            return;
        }

        const minVal = Math.min(...this.samples.map(p => Math.min(p.temp, p.hum)));
        const maxVal = Math.max(...this.samples.map(p => Math.max(p.temp, p.hum)));
        const pad = Math.max(1, (maxVal - minVal) * 0.15);
        const yMin = minVal - pad;
        const yMax = maxVal + pad;

        const toX = index => margin.left + (plotW * index / (this.samples.length - 1));
        const toY = val => {
            const normalized = (val - yMin) / (yMax - yMin || 1);
            return margin.top + plotH - (normalized * plotH);
        };

        this.drawSeries(this.samples.map(p => p.temp), '#ff7d6b', toX, toY);
        this.drawSeries(this.samples.map(p => p.hum), '#5ecbff', toX, toY);

        ctx.fillStyle = 'rgba(169, 191, 210, 0.9)';
        ctx.font = '11px Arial';
        ctx.fillText(yMax.toFixed(1), 6, margin.top + 6);
        ctx.fillText(yMin.toFixed(1), 6, margin.top + plotH + 4);

        const latestTime = new Date(this.samples[this.samples.length - 1].t).toLocaleTimeString();
        ctx.fillText(latestTime, margin.left + plotW - 64, height - 8);
    }

    drawSeries(values, color, toX, toY) {
        const ctx = this.ctx;
        if (!ctx || values.length < 2) return;

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;

        ctx.beginPath();
        for (let i = 0; i < values.length; i++) {
            const x = toX(i);
            const y = toY(values[i]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.shadowBlur = 0;
    }

    onConnect() {
        const statusEl = document.getElementById('climateStatus');
        if (statusEl) statusEl.textContent = 'connected';
    }

    onDisconnect() {
        const statusEl = document.getElementById('climateStatus');
        if (statusEl) statusEl.textContent = 'disconnected';
    }

    onDataUpdate() {
        // Intentionally unused: this demo relies on /api/data polling only.
    }

    async cleanup() {
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }

        if (this.resizeCanvasBound) {
            window.removeEventListener('resize', this.resizeCanvasBound);
            this.resizeCanvasBound = null;
        }
    }
}

window.ClimateGraphHMI = ClimateGraphHMI;
window.climateGraphHMI = null;
