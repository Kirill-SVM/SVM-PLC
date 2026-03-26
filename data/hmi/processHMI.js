class ProcessHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'Process HMI';
        this.description = 'Process-oriented HMI with trend display and alarm monitoring';
        this.updateInterval = null;
        this.isInitialized = false;
        this.alarms = [];
    }

    /**
     * Get the HTML content for this HMI
     * @returns {string} HTML content
     */
    async getHTML() {
        return `
            <div class="process-hmi-container">
                <style>
                    .process-hmi-container {
                        padding: 20px;
                        background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%);
                        color: white;
                        min-height: 500px;
                        border-radius: 10px;
                        font-family: 'Courier New', monospace;
                    }
                    
                    .process-header {
                        text-align: center;
                        margin-bottom: 20px;
                        padding: 15px;
                        background: rgba(52, 73, 94, 0.8);
                        border-radius: 8px;
                        border-left: 4px solid #e74c3c;
                    }
                    
                    .process-grid {
                        display: grid;
                        grid-template-columns: 2fr 1fr;
                        gap: 20px;
                        height: 450px;
                    }
                    
                    .main-display {
                        background: rgba(44, 62, 80, 0.9);
                        border-radius: 10px;
                        padding: 20px;
                        border: 2px solid #34495e;
                    }
                    
                    .sidebar {
                        display: flex;
                        flex-direction: column;
                        gap: 15px;
                    }
                    
                    .status-panel,
                    .alarm-panel,
                    .control-panel {
                        background: rgba(44, 62, 80, 0.9);
                        border-radius: 8px;
                        padding: 15px;
                        border: 1px solid #34495e;
                        flex: 1;
                    }
                    
                    .panel-title {
                        font-size: 16px;
                        font-weight: bold;
                        margin-bottom: 10px;
                        color: #ecf0f1;
                        border-bottom: 2px solid #3498db;
                        padding-bottom: 5px;
                    }
                    
                    .process-diagram {
                        width: 100%;
                        height: 350px;
                        background: #2c3e50;
                        border: 2px solid #34495e;
                        border-radius: 5px;
                        position: relative;
                        overflow: hidden;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    
                    .process-flow {
                        display: grid;
                        grid-template-columns: 1fr 80px 1fr 80px 1fr;
                        grid-template-rows: 1fr 60px 1fr;
                        gap: 20px;
                        width: 80%;
                        height: 80%;
                        align-items: center;
                    }
                    
                    .tank {
                        width: 80px;
                        height: 100px;
                        background: #34495e;
                        border: 3px solid #7f8c8d;
                        border-radius: 5px;
                        position: relative;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 12px;
                        text-align: center;
                    }
                    
                    .tank.active {
                        border-color: #2ecc71;
                        box-shadow: 0 0 15px rgba(46, 204, 113, 0.3);
                    }
                    
                    .pipe {
                        height: 6px;
                        background: #7f8c8d;
                        border-radius: 3px;
                        position: relative;
                    }
                    
                    .pipe.vertical {
                        width: 6px;
                        height: 60px;
                    }
                    
                    .pipe.active {
                        background: #2ecc71;
                        box-shadow: 0 0 8px rgba(46, 204, 113, 0.5);
                    }
                    
                    .valve {
                        width: 40px;
                        height: 40px;
                        background: #e74c3c;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 10px;
                        color: white;
                        font-weight: bold;
                        cursor: pointer;
                        transition: all 0.3s ease;
                    }
                    
                    .valve.open {
                        background: #2ecc71;
                        transform: scale(1.1);
                    }
                    
                    .sensor-value {
                        position: absolute;
                        top: -25px;
                        left: 50%;
                        transform: translateX(-50%);
                        background: #3498db;
                        padding: 2px 8px;
                        border-radius: 3px;
                        font-size: 10px;
                        white-space: nowrap;
                    }
                    
                    .status-item {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 5px 0;
                        border-bottom: 1px solid #34495e;
                        font-size: 12px;
                    }
                    
                    .status-indicator {
                        width: 12px;
                        height: 12px;
                        border-radius: 50%;
                        background: #e74c3c;
                    }
                    
                    .status-indicator.ok {
                        background: #2ecc71;
                    }
                    
                    .status-indicator.warning {
                        background: #f39c12;
                    }
                    
                    .alarm-item {
                        background: rgba(231, 76, 60, 0.2);
                        padding: 8px;
                        margin: 5px 0;
                        border-radius: 4px;
                        border-left: 3px solid #e74c3c;
                        font-size: 11px;
                    }
                    
                    .alarm-time {
                        color: #bdc3c7;
                        font-size: 10px;
                    }
                    
                    .control-button {
                        width: 100%;
                        padding: 8px;
                        margin: 3px 0;
                        background: #34495e;
                        color: white;
                        border: 1px solid #7f8c8d;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 11px;
                        transition: all 0.3s ease;
                    }
                    
                    .control-button:hover {
                        background: #3498db;
                        border-color: #2980b9;
                    }
                    
                    .control-button:disabled {
                        opacity: 0.5;
                        cursor: not-allowed;
                    }
                    
                    .no-alarms {
                        color: #2ecc71;
                        font-style: italic;
                        text-align: center;
                        padding: 20px;
                    }
                    
                    @keyframes pulse {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.6; }
                    }
                    
                    .pulsing {
                        animation: pulse 1s ease-in-out infinite;
                    }
                </style>
                
                <div class="process-header">
                    <h2>🏭 Process Control System</h2>
                    <div>Status: <span id="processStatus" class="status-indicator ok"></span> 
                    System Running | Time: <span id="processTime">${new Date().toLocaleTimeString()}</span></div>
                </div>
                
                <div class="process-grid">
                    <div class="main-display">
                        <div class="panel-title">Process Flow Diagram</div>
                        <div class="process-diagram">
                            <div class="process-flow">
                                <!-- Tank 1 -->
                                <div class="tank" id="tank1">
                                    <div>Tank 1<br>
                                    <span id="tank1Level">0%</span></div>
                                    <div class="sensor-value" id="tank1Sensor">0.0 Pa</div>
                                </div>
                                
                                <!-- Pipe 1 -->
                                <div class="pipe" id="pipe1"></div>
                                
                                <!-- Valve 1 -->
                                <div class="valve" id="valve1" onclick="processHMI.toggleValve(1)">V1</div>
                                
                                <!-- Pipe 2 -->
                                <div class="pipe" id="pipe2"></div>
                                
                                <!-- Tank 2 -->
                                <div class="tank" id="tank2">
                                    <div>Tank 2<br>
                                    <span id="tank2Level">0%</span></div>
                                    <div class="sensor-value" id="tank2Sensor">0.0 Pa</div>
                                </div>
                                
                                <!-- Spacers for grid layout -->
                                <div></div>
                                <div class="pipe vertical" id="pipe3"></div>
                                <div></div>
                                <div class="pipe vertical" id="pipe4"></div>
                                <div></div>
                                
                                <!-- Pump -->
                                <div></div>
                                <div class="valve" id="pump1" onclick="processHMI.togglePump()">
                                    <div style="font-size: 8px;">PUMP</div>
                                </div>
                                <div></div>
                                <div class="valve" id="valve2" onclick="processHMI.toggleValve(2)">V2</div>
                                <div></div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="sidebar">
                        <div class="status-panel">
                            <div class="panel-title">System Status</div>
                            <div id="systemStatusList">
                                <div class="status-item">
                                    <span>Connection</span>
                                    <span class="status-indicator" id="connectionIndicator"></span>
                                </div>
                                <div class="status-item">
                                    <span>Tank 1 Level</span>
                                    <span id="tank1Status">Normal</span>
                                </div>
                                <div class="status-item">
                                    <span>Tank 2 Level</span>
                                    <span id="tank2Status">Normal</span>
                                </div>
                                <div class="status-item">
                                    <span>Pump Status</span>
                                    <span id="pumpStatus">Stopped</span>
                                </div>
                                <div class="status-item">
                                    <span>Flow Rate</span>
                                    <span id="flowRate">0 L/min</span>
                                </div>
                            </div>
                        </div>
                        
                        <div class="alarm-panel">
                            <div class="panel-title">🚨 Active Alarms</div>
                            <div id="alarmsList">
                                <div class="no-alarms">No active alarms</div>
                            </div>
                        </div>
                        
                        <div class="control-panel">
                            <div class="panel-title">Manual Control</div>
                            <button class="control-button" onclick="processHMI.emergencyStop()" 
                                    ${!this.plcController.isConnected ? 'disabled' : ''}>
                                🛑 Emergency Stop
                            </button>
                            <button class="control-button" onclick="processHMI.startAutoSequence()" 
                                    ${!this.plcController.isConnected ? 'disabled' : ''}>
                                ▶️ Start Auto Sequence
                            </button>
                            <button class="control-button" onclick="processHMI.resetSystem()" 
                                    ${!this.plcController.isConnected ? 'disabled' : ''}>
                                🔄 Reset System
                            </button>
                            <button class="control-button" onclick="processHMI.testAlarms()" 
                                    ${!this.plcController.isConnected ? 'disabled' : ''}>
                                ⚠️ Test Alarms
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Initialize the HMI after HTML is loaded
     */
    async initialize() {
        console.log('ProcessHMI: Initializing...');
        this.isInitialized = true;
        
        // Initialize alarms array
        this.alarms = [];
        
        // Update display with current data
        this.updateDisplay();
        
        // Start update timer
        this.startUpdateTimer();
        
        console.log('ProcessHMI: Initialized successfully');
    }

    /**
     * Start the display update timer
     */
    startUpdateTimer() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }
        
        this.updateInterval = setInterval(() => {
            this.updateDisplay();
        }, 1000); // Update every second
    }

    /**
     * Stop the display update timer
     */
    stopUpdateTimer() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }
    }

    /**
     * Update the entire display with current PLC data
     */
    updateDisplay() {
        if (!this.isInitialized) return;
        
        this.updateConnectionStatus();
        this.updateProcessDisplay();
        this.updateStatusPanel();
        this.updateTime();
        this.checkAlarms();
    }

    /**
     * Update connection status indicator
     */
    updateConnectionStatus() {
        const indicator = document.getElementById('connectionIndicator');
        const status = document.getElementById('processStatus');
        
        if (indicator && status) {
            if (this.plcController.isConnected) {
                indicator.classList.add('ok');
                indicator.classList.remove('warning');
                status.classList.add('ok');
                status.classList.remove('warning');
            } else {
                indicator.classList.remove('ok');
                indicator.classList.add('warning');
                status.classList.remove('ok');
                status.classList.add('warning');
            }
        }
    }

    /**
     * Update process display with current data
     */
    updateProcessDisplay() {
        const modules = this.plcController.getModules();
        if (!modules || modules.length === 0) return;
        
        // Get controller data for valves and pump
        const controller = modules.find(m => m.type === 'Controller');
        if (controller) {
            // Update valves (DO5, DO6)
            const valve1State = this.plcController.getChannelValue(0, 5); // DO5
            const valve2State = this.plcController.getChannelValue(0, 6); // DO6
            const pumpState = this.plcController.getChannelValue(0, 7);   // DO7
            
            this.updateValve('valve1', valve1State);
            this.updateValve('valve2', valve2State);
            this.updatePump(pumpState);
        }
        
        // Get analog data for tank levels
        const analogModules = modules.filter(m => m.name && m.name.includes('AI'));
        analogModules.forEach(module => {
            if (module.channels) {
                module.channels.forEach((channel, index) => {
                    const value = parseFloat(channel.value) || 0;
                    if (index < 2) { // First two channels for tanks
                        this.updateTank(index + 1, value, channel.unit || 'Pa');
                    }
                });
            }
        });
    }

    /**
     * Update valve display
     */
    updateValve(valveId, state) {
        const valve = document.getElementById(valveId);
        if (valve) {
            if (parseInt(state)) {
                valve.classList.add('open');
            } else {
                valve.classList.remove('open');
            }
        }
    }

    /**
     * Update pump display
     */
    updatePump(state) {
        const pump = document.getElementById('pump1');
        const status = document.getElementById('pumpStatus');
        
        if (pump) {
            if (parseInt(state)) {
                pump.classList.add('open');
                pump.classList.add('pulsing');
                if (status) status.textContent = 'Running';
            } else {
                pump.classList.remove('open');
                pump.classList.remove('pulsing');
                if (status) status.textContent = 'Stopped';
            }
        }
    }

    /**
     * Update tank display
     */
    updateTank(tankNumber, value, unit) {
        const tank = document.getElementById(`tank${tankNumber}`);
        const level = document.getElementById(`tank${tankNumber}Level`);
        const sensor = document.getElementById(`tank${tankNumber}Sensor`);
        const status = document.getElementById(`tank${tankNumber}Status`);
        
        if (sensor) {
            sensor.textContent = `${value.toFixed(1)} ${unit}`;
        }
        
        // Calculate level percentage (assuming 1000 Pa = 100%)
        const percentage = Math.min((Math.abs(value) / 1000) * 100, 100);
        
        if (level) {
            level.textContent = `${percentage.toFixed(0)}%`;
        }
        
        if (tank) {
            // Add visual effects based on level
            if (percentage > 80) {
                tank.classList.add('active');
            } else {
                tank.classList.remove('active');
            }
        }
        
        if (status) {
            if (percentage > 90) {
                status.textContent = 'High';
            } else if (percentage < 10) {
                status.textContent = 'Low';
            } else {
                status.textContent = 'Normal';
            }
        }
    }

    /**
     * Update status panel
     */
    updateStatusPanel() {
        const flowRate = document.getElementById('flowRate');
        if (flowRate) {
            // Calculate flow rate based on pump state and valve positions
            const pumpState = this.plcController.getChannelValue(0, 7);
            const valve1State = this.plcController.getChannelValue(0, 5);
            const valve2State = this.plcController.getChannelValue(0, 6);
            
            let rate = 0;
            if (pumpState && (valve1State || valve2State)) {
                rate = 15 + Math.random() * 5; // Simulate 15-20 L/min
            }
            
            flowRate.textContent = `${rate.toFixed(1)} L/min`;
        }
    }

    /**
     * Update time display
     */
    updateTime() {
        const timeElement = document.getElementById('processTime');
        if (timeElement) {
            timeElement.textContent = new Date().toLocaleTimeString();
        }
    }

    /**
     * Check for alarm conditions
     */
    checkAlarms() {
        const modules = this.plcController.getModules();
        if (!modules || modules.length === 0) return;
        
        // Check tank levels for alarms
        const analogModules = modules.filter(m => m.name && m.name.includes('AI'));
        analogModules.forEach(module => {
            if (module.channels) {
                module.channels.forEach((channel, index) => {
                    const value = parseFloat(channel.value) || 0;
                    const percentage = Math.min((Math.abs(value) / 1000) * 100, 100);
                    
                    if (percentage > 95) {
                        this.addAlarm(`Tank ${index + 1} High Level`, 'CRITICAL');
                    } else if (percentage < 5) {
                        this.addAlarm(`Tank ${index + 1} Low Level`, 'WARNING');
                    }
                });
            }
        });
        
        // Check if pump is running without open valves
        const pumpState = this.plcController.getChannelValue(0, 7);
        const valve1State = this.plcController.getChannelValue(0, 5);
        const valve2State = this.plcController.getChannelValue(0, 6);
        
        if (pumpState && !valve1State && !valve2State) {
            this.addAlarm('Pump running with closed valves', 'WARNING');
        }
    }

    /**
     * Add an alarm to the system
     */
    addAlarm(message, severity) {
        const existingAlarm = this.alarms.find(alarm => alarm.message === message);
        if (existingAlarm) return; // Don't duplicate alarms
        
        const alarm = {
            message: message,
            severity: severity,
            time: new Date().toLocaleTimeString(),
            id: Date.now()
        };
        
        this.alarms.push(alarm);
        this.updateAlarmDisplay();
        
        // Auto-remove alarms after 30 seconds for demo purposes
        setTimeout(() => {
            this.removeAlarm(alarm.id);
        }, 30000);
    }

    /**
     * Remove an alarm
     */
    removeAlarm(alarmId) {
        this.alarms = this.alarms.filter(alarm => alarm.id !== alarmId);
        this.updateAlarmDisplay();
    }

    /**
     * Update alarm display
     */
    updateAlarmDisplay() {
        const alarmsList = document.getElementById('alarmsList');
        if (!alarmsList) return;
        
        if (this.alarms.length === 0) {
            alarmsList.innerHTML = '<div class="no-alarms">No active alarms</div>';
        } else {
            alarmsList.innerHTML = this.alarms.map(alarm => `
                <div class="alarm-item">
                    <div>${alarm.message}</div>
                    <div class="alarm-time">${alarm.time} - ${alarm.severity}</div>
                </div>
            `).join('');
        }
    }

    /**
     * Toggle a valve
     */
    async toggleValve(valveNumber) {
        if (!this.plcController.isConnected) return;
        
        const channelMap = { 1: 5, 2: 6 }; // Valve 1 = DO5, Valve 2 = DO6
        const channel = channelMap[valveNumber];
        
        if (channel) {
            try {
                const currentValue = this.plcController.getChannelValue(0, channel);
                const newValue = currentValue ? 0 : 1;
                await this.plcController.sendCommand(`SET 0 ${channel} ${newValue}`);
                console.log(`Valve ${valveNumber} ${newValue ? 'opened' : 'closed'}`);
            } catch (error) {
                console.error(`Error toggling valve ${valveNumber}:`, error);
            }
        }
    }

    /**
     * Toggle pump
     */
    async togglePump() {
        if (!this.plcController.isConnected) return;
        
        try {
            const currentValue = this.plcController.getChannelValue(0, 7); // DO7
            const newValue = currentValue ? 0 : 1;
            await this.plcController.sendCommand(`SET 0 7 ${newValue}`);
            console.log(`Pump ${newValue ? 'started' : 'stopped'}`);
        } catch (error) {
            console.error('Error toggling pump:', error);
        }
    }

    /**
     * Emergency stop - turn off all outputs
     */
    async emergencyStop() {
        if (!this.plcController.isConnected) return;
        
        if (!confirm('EMERGENCY STOP - This will turn OFF all outputs. Continue?')) {
            return;
        }
        
        try {
            // Turn off all digital outputs (DO5, DO6, DO7, DO8)
            for (let channel = 5; channel <= 8; channel++) {
                await this.plcController.sendCommand(`SET 0 ${channel} 0`);
            }
            
            this.addAlarm('EMERGENCY STOP ACTIVATED', 'CRITICAL');
            console.log('Emergency stop executed');
        } catch (error) {
            console.error('Error during emergency stop:', error);
        }
    }

    /**
     * Start automatic sequence
     */
    async startAutoSequence() {
        if (!this.plcController.isConnected) return;
        
        try {
            console.log('Starting automatic sequence...');
            
            // Open valve 1, start pump, wait, open valve 2
            await this.plcController.sendCommand('SET 0 5 1'); // Open valve 1
            await new Promise(resolve => setTimeout(resolve, 1000));
            await this.plcController.sendCommand('SET 0 7 1'); // Start pump
            await new Promise(resolve => setTimeout(resolve, 2000));
            await this.plcController.sendCommand('SET 0 6 1'); // Open valve 2
            
            this.addAlarm('Auto sequence started', 'INFO');
        } catch (error) {
            console.error('Error starting auto sequence:', error);
        }
    }

    /**
     * Reset system
     */
    async resetSystem() {
        if (!this.plcController.isConnected) return;
        
        try {
            // Turn off all outputs
            for (let channel = 5; channel <= 8; channel++) {
                await this.plcController.sendCommand(`SET 0 ${channel} 0`);
            }
            
            // Clear alarms
            this.alarms = [];
            this.updateAlarmDisplay();
            
            console.log('System reset completed');
        } catch (error) {
            console.error('Error resetting system:', error);
        }
    }

    /**
     * Test alarms
     */
    testAlarms() {
        this.addAlarm('Test alarm - High pressure detected', 'WARNING');
        this.addAlarm('Test alarm - System test in progress', 'INFO');
    }

    /**
     * Called when PLC connects
     */
    onConnect() {
        console.log('ProcessHMI: PLC connected');
        this.updateDisplay();
    }

    /**
     * Called when PLC disconnects
     */
    onDisconnect() {
        console.log('ProcessHMI: PLC disconnected');
        this.updateDisplay();
    }

    /**
     * Called when PLC data is updated
     */
    onDataUpdate(modules) {
        // Update display with new data
        this.updateDisplay();
    }

    /**
     * Cleanup when HMI is unloaded
     */
    async cleanup() {
        console.log('ProcessHMI: Cleaning up...');
        this.stopUpdateTimer();
        this.isInitialized = false;
        this.alarms = [];
    }
}

// Expose class to global scope for dynamic loading
window.ProcessHMI = ProcessHMI;

// Create global reference for onclick handlers
window.processHMI = null;