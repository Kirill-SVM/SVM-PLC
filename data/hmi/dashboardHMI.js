class DashboardHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'Process Dashboard';
        this.description = 'Process monitoring dashboard with charts and trend visualization';
        this.isInitialized = false;
        this.chartUpdateInterval = null;
        this.trendData = {};
    }

    /**
     * Get the HTML content for this HMI
     * @returns {string} HTML content
     */
    async getHTML() {
        return `
            <div class="dashboard-hmi-container">
                <style>
                    .dashboard-hmi-container {
                        padding: 15px;
                        background: #1e1e2e;
                        color: #cdd6f4;
                        min-height: 500px;
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    }
                    
                    .dashboard-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 20px;
                        padding: 15px 20px;
                        background: linear-gradient(135deg, #313244 0%, #45475a 100%);
                        border-radius: 12px;
                        border-left: 4px solid #89b4fa;
                    }
                    
                    .dashboard-title {
                        font-size: 24px;
                        font-weight: 600;
                        margin: 0;
                        color: #f9e2af;
                    }
                    
                    .dashboard-time {
                        font-size: 14px;
                        color: #bac2de;
                        font-family: 'Courier New', monospace;
                    }
                    
                    .dashboard-grid {
                        display: grid;
                        grid-template-columns: 2fr 1fr;
                        grid-template-rows: auto auto;
                        gap: 15px;
                        height: calc(100vh - 200px);
                        min-height: 500px;
                    }
                    
                    .dashboard-card {
                        background: #313244;
                        border-radius: 12px;
                        padding: 20px;
                        border: 1px solid #45475a;
                        display: flex;
                        flex-direction: column;
                    }
                    
                    .card-header {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 15px;
                        padding-bottom: 10px;
                        border-bottom: 2px solid #45475a;
                    }
                    
                    .card-title {
                        font-size: 18px;
                        font-weight: 600;
                        color: #f9e2af;
                        margin: 0;
                    }
                    
                    .card-status {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        font-size: 12px;
                        font-weight: 500;
                    }
                    
                    .status-dot {
                        width: 8px;
                        height: 8px;
                        border-radius: 50%;
                        background: #f38ba8;
                    }
                    
                    .status-dot.ok {
                        background: #a6e3a1;
                    }
                    
                    .chart-container {
                        flex: 1;
                        position: relative;
                        min-height: 200px;
                        background: #1e1e2e;
                        border-radius: 8px;
                        border: 2px solid #45475a;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    
                    .process-overview {
                        grid-column: 2;
                        grid-row: 1 / 3;
                    }
                    
                    .system-metrics {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
                        gap: 15px;
                        flex: 1;
                    }
                    
                    .metric-card {
                        background: #45475a;
                        border-radius: 8px;
                        padding: 15px;
                        text-align: center;
                        border-left: 3px solid #89b4fa;
                        transition: all 0.3s ease;
                    }
                    
                    .metric-card:hover {
                        background: #585b70;
                        transform: translateY(-2px);
                    }
                    
                    .metric-card.alarm {
                        border-left-color: #f38ba8;
                        background: rgba(243, 139, 168, 0.1);
                    }
                    
                    .metric-card.warning {
                        border-left-color: #f9e2af;
                        background: rgba(249, 226, 175, 0.1);
                    }
                    
                    .metric-value {
                        font-size: 24px;
                        font-weight: 700;
                        color: #f9e2af;
                        margin-bottom: 5px;
                        font-family: 'Courier New', monospace;
                    }
                    
                    .metric-label {
                        font-size: 12px;
                        color: #bac2de;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    
                    .metric-unit {
                        font-size: 14px;
                        color: #89b4fa;
                        margin-left: 2px;
                    }
                    
                    .process-flow {
                        display: flex;
                        flex-direction: column;
                        gap: 12px;
                        flex: 1;
                    }
                    
                    .flow-item {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        padding: 12px;
                        background: #45475a;
                        border-radius: 8px;
                        transition: all 0.3s ease;
                    }
                    
                    .flow-item.active {
                        background: rgba(166, 227, 161, 0.15);
                        border-left: 3px solid #a6e3a1;
                    }
                    
                    .flow-name {
                        font-weight: 600;
                        color: #cdd6f4;
                    }
                    
                    .flow-status {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        font-size: 12px;
                    }
                    
                    .control-panel {
                        margin-top: 20px;
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
                        gap: 10px;
                    }
                    
                    .control-btn {
                        padding: 10px 15px;
                        background: linear-gradient(135deg, #585b70 0%, #6c7086 100%);
                        color: #cdd6f4;
                        border: none;
                        border-radius: 8px;
                        cursor: pointer;
                        font-weight: 600;
                        font-size: 12px;
                        transition: all 0.3s ease;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    
                    .control-btn:hover {
                        background: linear-gradient(135deg, #6c7086 0%, #7f849c 100%);
                        transform: translateY(-2px);
                        box-shadow: 0 5px 15px rgba(0, 0, 0, 0.3);
                    }
                    
                    .control-btn:disabled {
                        opacity: 0.5;
                        cursor: not-allowed;
                        transform: none;
                    }
                    
                    .control-btn.primary {
                        background: linear-gradient(135deg, #89b4fa 0%, #74c7ec 100%);
                        color: #1e1e2e;
                    }
                    
                    .control-btn.success {
                        background: linear-gradient(135deg, #a6e3a1 0%, #94e2d5 100%);
                        color: #1e1e2e;
                    }
                    
                    .control-btn.danger {
                        background: linear-gradient(135deg, #f38ba8 0%, #eba0ac 100%);
                        color: #1e1e2e;
                    }
                    
                    .chart-placeholder {
                        color: #6c7086;
                        font-size: 14px;
                        text-align: center;
                    }
                    
                    .trend-mini-chart {
                        height: 60px;
                        background: #1e1e2e;
                        border-radius: 4px;
                        margin-top: 8px;
                        position: relative;
                        overflow: hidden;
                    }
                    
                    .trend-line {
                        position: absolute;
                        bottom: 0;
                        width: 100%;
                        height: 2px;
                        background: linear-gradient(90deg, transparent 0%, #89b4fa 50%, transparent 100%);
                        animation: pulse 2s ease-in-out infinite;
                    }
                    
                    @keyframes pulse {
                        0%, 100% { opacity: 0.3; }
                        50% { opacity: 1; }
                    }
                    
                    .no-data-msg {
                        grid-column: 1 / -1;
                        text-align: center;
                        padding: 60px 20px;
                        color: #6c7086;
                    }
                    
                    .no-data-msg h3 {
                        color: #bac2de;
                        margin-bottom: 10px;
                    }
                </style>
                
                <div class="dashboard-header">
                    <h2 class="dashboard-title">Process Control Dashboard</h2>
                    <div class="dashboard-time" id="dashboardTime">Loading...</div>
                </div>
                
                <div id="dashboardContent" class="dashboard-grid">
                    <div class="no-data-msg">
                        <h3>No Process Data Available</h3>
                        <p>Connect to PLC to monitor real-time process data</p>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Initialize the dashboard HMI
     */
    async initialize() {
        console.log('DashboardHMI: Initializing...');
        this.isInitialized = true;
        
        // Start time update
        this.startTimeUpdate();
        
        // Update display with current data
        this.updateDisplay();
        
        // Start chart update timer
        this.startChartTimer();
        
        console.log('DashboardHMI: Initialized successfully');
    }

    /**
     * Start time display update
     */
    startTimeUpdate() {
        const updateTime = () => {
            const timeElement = document.getElementById('dashboardTime');
            if (timeElement) {
                timeElement.textContent = new Date().toLocaleString();
            }
        };
        
        updateTime(); // Initial update
        setInterval(updateTime, 1000); // Update every second
    }

    /**
     * Start chart update timer
     */
    startChartTimer() {
        if (this.chartUpdateInterval) {
            clearInterval(this.chartUpdateInterval);
        }
        
        this.chartUpdateInterval = setInterval(() => {
            this.updateCharts();
        }, 2000); // Update every 2 seconds
    }

    /**
     * Stop chart update timer
     */
    stopChartTimer() {
        if (this.chartUpdateInterval) {
            clearInterval(this.chartUpdateInterval);
            this.chartUpdateInterval = null;
        }
    }

    /**
     * Update the entire display
     */
    updateDisplay() {
        if (!this.isInitialized) return;
        
        const modules = this.plcController.getModules();
        const content = document.getElementById('dashboardContent');
        
        if (!content) return;
        
        if (!modules || modules.length === 0) {
            content.innerHTML = `
                <div class="no-data-msg">
                    <h3>No Process Data Available</h3>
                    <p>Connect to PLC to monitor real-time process data</p>
                </div>
            `;
            return;
        }
        
        content.innerHTML = this.generateDashboardContent(modules);
        this.setupEventListeners();
    }

    /**
     * Generate dashboard content HTML
     */
    generateDashboardContent(modules) {
        // Calculate system metrics
        const metrics = this.calculateMetrics(modules);
        
        return `
            <div class="dashboard-card">
                <div class="card-header">
                    <h3 class="card-title">Trend Analysis</h3>
                    <div class="card-status">
                        <div class="status-dot ${this.plcController.isConnected ? 'ok' : ''}"></div>
                        <span>${this.plcController.isConnected ? 'ONLINE' : 'OFFLINE'}</span>
                    </div>
                </div>
                <div class="chart-container">
                    <div class="chart-placeholder">
                        📈 Real-time Process Trends<br>
                        <small>Analog values over time</small>
                        <div class="trend-mini-chart">
                            <div class="trend-line"></div>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="dashboard-card">
                <div class="card-header">
                    <h3 class="card-title">System Status</h3>
                    <div class="card-status">
                        <div class="status-dot ${metrics.allOK ? 'ok' : ''}"></div>
                        <span>${metrics.allOK ? 'NORMAL' : 'ALERT'}</span>
                    </div>
                </div>
                <div class="chart-container">
                    <div class="chart-placeholder">
                        ⚡ System Performance<br>
                        <small>Communication & response times</small>
                        <div class="trend-mini-chart">
                            <div class="trend-line" style="animation-delay: 0.5s;"></div>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="dashboard-card process-overview">
                <div class="card-header">
                    <h3 class="card-title">Process Overview</h3>
                    <div class="card-status">
                        <div class="status-dot ${metrics.processActive ? 'ok' : ''}"></div>
                        <span>${metrics.processActive ? 'RUNNING' : 'STOPPED'}</span>
                    </div>
                </div>
                
                <div class="system-metrics">
                    <div class="metric-card ${metrics.digitalInputs > 0 ? 'alarm' : ''}">
                        <div class="metric-value">${metrics.digitalInputs}<span class="metric-unit"></span></div>
                        <div class="metric-label">Active DI</div>
                    </div>
                    <div class="metric-card ${metrics.digitalOutputs > 0 ? 'warning' : ''}">
                        <div class="metric-value">${metrics.digitalOutputs}<span class="metric-unit"></span></div>
                        <div class="metric-label">Active DO</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-value">${metrics.analogChannels}<span class="metric-unit"></span></div>
                        <div class="metric-label">AI Channels</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-value">${metrics.totalCounters}<span class="metric-unit"></span></div>
                        <div class="metric-label">Counters</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-value">${metrics.avgAnalogValue.toFixed(1)}<span class="metric-unit">%</span></div>
                        <div class="metric-label">Avg Signal</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-value">${metrics.commStatus}<span class="metric-unit">ms</span></div>
                        <div class="metric-label">Response</div>
                    </div>
                </div>
                
                <div class="process-flow">
                    <div class="flow-item ${metrics.digitalInputs > 0 ? 'active' : ''}">
                        <span class="flow-name">Input Processing</span>
                        <div class="flow-status">
                            <div class="status-dot ${metrics.digitalInputs > 0 ? 'ok' : ''}"></div>
                            <span>${metrics.digitalInputs} signals</span>
                        </div>
                    </div>
                    <div class="flow-item ${metrics.analogChannels > 0 ? 'active' : ''}">
                        <span class="flow-name">Analog Monitoring</span>
                        <div class="flow-status">
                            <div class="status-dot ${metrics.analogChannels > 0 ? 'ok' : ''}"></div>
                            <span>${metrics.analogChannels} channels</span>
                        </div>
                    </div>
                    <div class="flow-item ${metrics.digitalOutputs > 0 ? 'active' : ''}">
                        <span class="flow-name">Output Control</span>
                        <div class="flow-status">
                            <div class="status-dot ${metrics.digitalOutputs > 0 ? 'ok' : ''}"></div>
                            <span>${metrics.digitalOutputs} active</span>
                        </div>
                    </div>
                    <div class="flow-item ${metrics.totalCounters > 0 ? 'active' : ''}">
                        <span class="flow-name">Counter Systems</span>
                        <div class="flow-status">
                            <div class="status-dot ${metrics.totalCounters > 0 ? 'ok' : ''}"></div>
                            <span>${metrics.totalCounters} counters</span>
                        </div>
                    </div>
                </div>
                
                <div class="control-panel">
                    <button class="control-btn primary" onclick="dashboardHMI.refreshData()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        Refresh
                    </button>
                    <button class="control-btn success" onclick="dashboardHMI.startProcess()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        Start
                    </button>
                    <button class="control-btn danger" onclick="dashboardHMI.stopProcess()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        Stop All
                    </button>
                    <button class="control-btn" onclick="dashboardHMI.resetCounters()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        Reset
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * Calculate system metrics from modules data
     */
    calculateMetrics(modules) {
        let digitalInputs = 0;
        let digitalOutputs = 0;
        let analogChannels = 0;
        let totalCounters = 0;
        let analogSum = 0;
        let analogCount = 0;

        modules.forEach(module => {
            module.channels.forEach(channel => {
                switch (channel.type) {
                    case 'DI':
                        if (parseInt(channel.value)) digitalInputs++;
                        break;
                    case 'DO':
                        if (parseInt(channel.value)) digitalOutputs++;
                        break;
                    case 'AI':
                        analogChannels++;
                        const value = parseFloat(channel.value) || 0;
                        analogSum += Math.abs(value);
                        analogCount++;
                        break;
                    case 'CT':
                        totalCounters++;
                        break;
                }
            });
        });

        return {
            digitalInputs,
            digitalOutputs,
            analogChannels,
            totalCounters,
            avgAnalogValue: analogCount > 0 ? (analogSum / analogCount) : 0,
            processActive: digitalInputs > 0 || digitalOutputs > 0,
            allOK: this.plcController.isConnected && digitalInputs < 4 && digitalOutputs < 4,
            commStatus: this.plcController.isConnected ? 
                (this.plcController.responseTimeout || 100) : 999
        };
    }

    /**
     * Update charts (placeholder for real charting)
     */
    updateCharts() {
        // This would update real charts if implemented
        console.log('Dashboard: Updating charts...');
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // Event listeners are handled via onclick in HTML
    }

    /**
     * Refresh all data
     */
    async refreshData() {
        if (!this.plcController.isConnected) return;
        
        try {
            await this.plcController.pollAllValues();
            this.plcController.log('Dashboard: Data refreshed');
        } catch (error) {
            console.error('Error refreshing data:', error);
        }
    }

    /**
     * Start process (example command)
     */
    async startProcess() {
        if (!this.plcController.isConnected) return;
        
        try {
            // Example: Turn on first available DO
            const modules = this.plcController.getModules();
            for (const module of modules) {
                for (const channel of module.channels) {
                    if (channel.type === 'DO') {
                        await this.plcController.sendCommand(`SET ${module.id} ${channel.channel} 1`);
                        this.plcController.log('Dashboard: Process started');
                        return;
                    }
                }
            }
        } catch (error) {
            console.error('Error starting process:', error);
        }
    }

    /**
     * Stop all processes
     */
    async stopProcess() {
        if (!this.plcController.isConnected) return;
        
        if (!confirm('Stop all processes? This will turn OFF all digital outputs.')) {
            return;
        }
        
        try {
            const modules = this.plcController.getModules();
            for (const module of modules) {
                for (const channel of module.channels) {
                    if (channel.type === 'DO') {
                        await this.plcController.sendCommand(`SET ${module.id} ${channel.channel} 0`);
                    }
                }
            }
            this.plcController.log('Dashboard: All processes stopped');
        } catch (error) {
            console.error('Error stopping processes:', error);
        }
    }

    /**
     * Reset all counters
     */
    async resetCounters() {
        if (!this.plcController.isConnected) return;
        
        try {
            const modules = this.plcController.getModules();
            for (const module of modules) {
                if (module.name.includes('CT') || module.name.includes('Counter')) {
                    await this.plcController.sendCommand(`TARA ${module.id}`);
                }
            }
            this.plcController.log('Dashboard: All counters reset');
        } catch (error) {
            console.error('Error resetting counters:', error);
        }
    }

    /**
     * Called when PLC connects
     */
    onConnect() {
        console.log('DashboardHMI: PLC connected');
        this.updateDisplay();
    }

    /**
     * Called when PLC disconnects
     */
    onDisconnect() {
        console.log('DashboardHMI: PLC disconnected');
        this.updateDisplay();
    }

    /**
     * Called when PLC data is updated
     */
    onDataUpdate(modules) {
        this.updateDisplay();
        
        // Store trend data for charts
        const now = Date.now();
        modules.forEach(module => {
            module.channels.forEach(channel => {
                if (channel.type === 'AI') {
                    const key = `${module.id}_${channel.channel}`;
                    if (!this.trendData[key]) {
                        this.trendData[key] = [];
                    }
                    this.trendData[key].push({
                        time: now,
                        value: parseFloat(channel.value) || 0
                    });
                    
                    // Keep only last 100 points
                    if (this.trendData[key].length > 100) {
                        this.trendData[key].shift();
                    }
                }
            });
        });
    }

    /**
     * Cleanup when HMI is unloaded
     */
    async cleanup() {
        console.log('DashboardHMI: Cleaning up...');
        this.stopChartTimer();
        this.isInitialized = false;
        this.trendData = {};
    }
}

// Expose class to global scope for dynamic loading
window.DashboardHMI = DashboardHMI;

// Create global reference for onclick handlers
window.dashboardHMI = null;