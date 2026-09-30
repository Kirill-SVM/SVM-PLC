class QMTestHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'QM Test HMI';
        this.description = 'Complete PLC testing HMI with automated output toggling and input monitoring';
        this.updateInterval = null;
        this.isInitialized = false;
        this.testRunning = false;
        this.toggleState = false;
        this.channelStatus = {}; // Track pass/fail status for each channel
        this.calibrationFactors = {}; // Track calibration factors for AI channels
        this.testInterval = null;
        this.calibrationLoaded = false; // Track if calibration has been loaded from PLC
        this.autoCalEnabled = false; // Auto-calibration enabled/disabled
        this.previousValues = {}; // Track previous values to detect changes
        this.channelSetpoints = {}; // Track setpoints for each channel
        this.moduleFirmware = {}; // Track firmware versions for modules
    }

    normalizeDecimal(value) {
        if (value === null || value === undefined || value === '') {
            return NaN;
        }
        const normalized = String(value).replace(/,/g, '.').trim();
        return parseFloat(normalized);
    }

    formatDecimal(value, digits = 3) {
        const numericValue = this.normalizeDecimal(value);
        if (Number.isNaN(numericValue)) {
            return '0'.padEnd(digits + 1, '0');
        }
        return Number(numericValue).toFixed(digits);
    }

    normalizeDecimalInput(element) {
        if (!element) return;
        element.value = String(element.value || '').replace(/,/g, '.');
    }

    /**
     * Get the HTML content for this HMI
     * @returns {string} HTML content
     */
    async getHTML() {
        return `
            <div class="system-test-hmi-container">
                <style>
                    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
                    
                    .system-test-hmi-container {
                        padding: 20px;
                        background: white;
                        color: #2c3e50;
                        min-height: 500px;
                        border-radius: 8px;
                        font-family: Arial, sans-serif;
                        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
                        width: 100%;
                        box-sizing: border-box;
                    }

                    .hmi-header {
                        background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
                        border: 1px solid #dee2e6;
                        border-radius: 8px;
                        padding: 12px 16px;
                        margin-bottom: 20px;
                        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
                    }
                    
                    .hmi-header h2 {
                        margin: 0;
                        font-size: 1.5em;
                        font-weight: 600;
                        color: #2c3e50;
                        text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.1);
                    }
                    
                    .hmi-header p {
                        margin: 4px 0;
                        color: #6c757d;
                        font-size: 0.85em;
                        font-weight: 400;
                    }

                    .test-controls {
                        background-color: #f8f9fa;
                        border: 1px solid #dee2e6;
                        border-radius: 8px;
                        padding: 15px;
                        margin: 20px 0;
                        display: flex;
                        flex-wrap: wrap;
                        gap: 10px;
                        justify-content: flex-start;
                        align-items: center;
                    }

                    .control-button {
                        padding: 10px 20px;
                        margin: 5px;
                        border: none;
                        border-radius: 5px;
                        cursor: pointer;
                        font-size: 14px;
                        background-color: #007bff;
                        color: white;
                        transition: background-color 0.2s ease;
                    }

                    .control-button:hover {
                        background-color: #0056b3;
                    }

                    .control-button.active {
                        background-color: #dc3545;
                    }

                    .control-button.active:hover {
                        background-color: #c82333;
                    }

                    .test-status {
                        text-align: center;
                        margin-bottom: 20px;
                        padding: 10px;
                        background-color: #f8d7da;
                        color: #721c24;
                        border: 1px solid #f5c6cb;
                        border-radius: 5px;
                        font-weight: 600;
                        font-size: 14px;
                    }

                    .test-status.running {
                        border-left-color: #10b981;
                        color: #10b981;
                    }

                    .channels-table {
                        width: 100%;
                        border-collapse: collapse;
                        margin-top: 20px;
                        margin-bottom: 20px;
                        background: white;
                        font-size: 12px;
                    }

                    .channels-table th,
                    .channels-table td {
                        padding: 2px;
                        text-align: center;
                        border: 1px solid #dee2e6;
                    }

                    .channels-table th {
                        background-color: #f8f9fa;
                        color: #2c3e50;
                        font-weight: bold;
                        position: sticky;
                        top: 0;
                        z-index: 1;
                    }

                    .channels-table tbody tr:nth-child(even) {
                        background-color: #f8f9fa;
                    }

                    .channels-table tbody tr:hover {
                        background-color: #e9ecef;
                    }

                    .channel-row {
                        transition: all 0.2s ease;
                    }

                    /* Module alternating backgrounds */
                    .channel-row.module-even {
                        background: #ebebeb;
                    }

                    .channel-row.module-odd {
                        background: #d3f1f8;
                    }

                    /* Channel alternating within module */
                    .channel-row.module-even.channel-even {
                        background: #ffffff;
                    }

                    .channel-row.module-odd.channel-even {
                        background: #f2fcfb;
                    }

                    .channel-row.passed {
                        background: #f0fdf4 !important;
                    }

                    .channel-row.failed {
                        background: #fef2f2 !important;
                    }

                    .status-indicator {
                        display: inline-block;
                        width: 10px;
                        height: 10px;
                        border-radius: 50%;
                        margin-right: 8px;
                    }

                    .status-pending {
                        background: #9ca3af;
                    }

                    .status-passed {
                        background: #10b981;
                        box-shadow: 0 0 8px rgba(16, 185, 129, 0.4);
                    }

                    .status-failed {
                        background: #ef4444;
                        box-shadow: 0 0 8px rgba(239, 68, 68, 0.4);
                    }

                    .pass-fail-checkbox {
                        margin: 0 5px;
                        cursor: pointer;
                        width: 16px;
                        height: 16px;
                        accent-color: #667eea;
                    }

                    .pass-fail-buttons {
                        display: flex;
                        gap: 4px;
                        justify-content: center;
                    }

                    .pass-btn, .fail-btn {
                        padding: 4px 12px;
                        border: none;
                        border-radius: 4px;
                        font-size: 11px;
                        font-weight: 600;
                        cursor: pointer;
                        transition: all 0.2s ease;
                        background: #e5e7eb;
                        color: #6b7280;
                    }

                    .pass-btn:hover {
                        background: #d1fae5;
                        color: #059669;
                    }

                    .fail-btn:hover {
                        background: #fee2e2;
                        color: #dc2626;
                    }

                    .pass-btn.active {
                        background: #10b981;
                        color: white;
                        box-shadow: 0 2px 4px rgba(16, 185, 129, 0.3);
                    }

                    .fail-btn.active {
                        background: #ef4444;
                        color: white;
                        box-shadow: 0 2px 4px rgba(239, 68, 68, 0.3);
                    }

                    .cal-select-checkbox {
                        transform: scale(1.2);
                        accent-color: #667eea;
                    }

                    .value-cell {
                        font-weight: 600;
                        font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
                        color: #1e40af;
                    }

                    .output-cell {
                        background: #fef3c7;
                    }

                    .input-cell {
                        background: transparent;
                    }

                    .no-data {
                        text-align: center;
                        padding: 40px;
                        color: #9ca3af;
                        font-style: italic;
                    }
                    
                    input[type="number"] {
                        font-family: 'SF Mono', Monaco, monospace;
                        font-size: 13px;
                    }
                </style>

                <div class="hmi-header">
                    <h2>PLC Tester V1.0</h2>
                    <p>Automated Testing Interface</p>
                    <p id="plcSerialNumber" style="font-size: 0.85em; color: #6c757d; margin-top: 4px;">S/N: ---</p>
                    <p id="plcFirmware" style="font-size: 0.85em; color: #6c757d; margin-top: 2px;">FW: ---</p>
                </div>

                <div class="test-controls">
                    <button id="startTestBtn" class="control-button">START TEST</button>
                    <button id="stopTestBtn" class="control-button">STOP TEST</button>
                    <button id="restartTestBtn" class="control-button">RESTART TEST</button>
                    <button id="printReportBtn" class="control-button" style="background: #ec4899; box-shadow: 0 2px 8px rgba(236, 72, 153, 0.25);">PRINT REPORT</button>
                    <button id="readCalBtn" class="control-button" style="background: #06b6d4; box-shadow: 0 2px 8px rgba(6, 182, 212, 0.25);">READ CAL</button>
                    <button id="writeAllCalBtn" class="control-button" style="background: #10b981; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.25);">WRITE ALL CAL</button>
                    <button id="resetCalBtn" class="control-button" style="background: #f59e0b; box-shadow: 0 2px 8px rgba(245, 158, 11, 0.25);">RESET CAL</button>
                </div>
                <style>
                    .autocal-switch {
                        position: relative;
                        display: inline-block;
                        width: 50px;
                        height: 24px;
                    }
                    
                    .autocal-switch input {
                        opacity: 0;
                        width: 0;
                        height: 0;
                    }
                    
                    .autocal-slider {
                        position: absolute;
                        cursor: pointer;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background-color: rgba(239, 68, 68, 0.2);
                        border: 2px solid #ef4444;
                        border-radius: 24px;
                        transition: .4s;
                    }
                    
                    .autocal-slider:before {
                        position: absolute;
                        content: "";
                        height: 16px;
                        width: 16px;
                        left: 3px;
                        bottom: 3px;
                        background-color: #ef4444;
                        border-radius: 50%;
                        transition: .4s;
                        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
                    }
                    
                    .autocal-switch input:checked + .autocal-slider {
                        background-color: rgba(16, 185, 129, 0.2);
                        border-color: #10b981;
                    }
                    
                    .autocal-switch input:checked + .autocal-slider:before {
                        transform: translateX(26px);
                        background-color: #10b981;
                    }
                </style>

                <div class="batch-setpoint-controls">
                    <div style="display: flex; gap: 20px; padding: 20px; background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 20px; border: 1px solid #e5e7eb;">
                        <!-- Left side: Batch Setpoints -->
                        <div style="flex: 1;">
                            <h3 style="margin: 0 0 15px 0; color: #2563eb; font-size: 16px; font-weight: 600;">Batch Set Setpoints by Type</h3>
                            <div style="display: flex; flex-direction: column; gap: 12px;">
                                <div style="display: flex; align-items: center; gap: 12px;">
                                    <label style="color: #4b5563; width: 100px; font-weight: 500;">AI 0-10V:</label>
                                    <input type="number" id="batchSetpoint0-10V" step="0.01" placeholder="0.00" style="width: 90px; background: white; color: #1f2937; border: 2px solid #e5e7eb; padding: 6px 10px; border-radius: 6px; font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 14px; transition: border-color 0.2s;">
                                    <button id="applySetpoint0-10V" class="control-button" style="padding: 6px 16px; font-size: 13px;">Apply</button>
                                </div>
                                <div style="display: flex; align-items: center; gap: 12px;">
                                    <label style="color: #4b5563; width: 100px; font-weight: 500;">AI 0-20mA:</label>
                                    <input type="number" id="batchSetpoint0-20mA" step="0.01" placeholder="0.00" style="width: 90px; background: white; color: #1f2937; border: 2px solid #e5e7eb; padding: 6px 10px; border-radius: 6px; font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 14px; transition: border-color 0.2s;">
                                    <button id="applySetpoint0-20mA" class="control-button" style="padding: 6px 16px; font-size: 13px;">Apply</button>
                                </div>
                                <div style="display: flex; align-items: center; gap: 12px;">
                                    <label style="color: #4b5563; width: 100px; font-weight: 500;">AI-PT100:</label>
                                    <input type="number" id="batchSetpointPT100" step="0.01" placeholder="0.00" style="width: 90px; background: white; color: #1f2937; border: 2px solid #e5e7eb; padding: 6px 10px; border-radius: 6px; font-family: Inter, system-ui, -apple-system, sans-serif; font-size: 14px; transition: border-color 0.2s;">
                                    <button id="applySetpointPT100" class="control-button" style="padding: 6px 16px; font-size: 13px;">Apply</button>
                                </div>
                            </div>
                        </div>
                        <!-- Right side: Pass All Button and AutoCal -->
                        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 15px; border-left: 2px solid #e5e7eb; padding-left: 25px;">
                            <button id="passAllBtn" class="control-button" style="padding: 18px 35px; font-size: 16px; font-weight: 600; background: #10b981; color: white; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3); border: none;">
                                ✓ PASS ALL
                            </button>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <label style="color: #4b5563; font-weight: 500; font-size: 13px;">AUTO CAL:</label>
                                <label class="autocal-switch">
                                    <input type="checkbox" id="autoCalToggle">
                                    <span class="autocal-slider"></span>
                                </label>
                                <span id="autoCalStatus" style="color: #ef4444; font-weight: 600; font-size: 13px;">OFF</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div id="testStatus" class="test-status">
                    Test Status: STOPPED
                </div>

                <div id="channelsContainer">
                    <table class="channels-table">
                        <thead>
                            <tr>
                                <th>Module</th>
                                <th>Channel</th>
                                <th>Type</th>
                                <th>Name</th>
                                <th>Current Value</th>
                                <th>Unit</th>
                                <th>Status</th>
                                <th>Pass/Fail</th>
                                <th>Setpoint</th>
                                <th>Calibration</th>
                                <th>FW</th>
                                <th>Save</th>
                                <th>Recalc</th>
                            </tr>
                        </thead>
                        <tbody id="channelsTableBody">
                            <tr>
                                <td colspan="13" class="no-data">No PLC Data Available</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    /**
     * Initialize the HMI after HTML is loaded
     */
    async initialize() {
        console.log('SystemTestHMI: Initializing...');
        this.isInitialized = true;

        // Bind event listeners
        this.bindEvents();

        // Update display with current data
        this.updateDisplay();

        // Start update timer
        this.startUpdateTimer();

        console.log('SystemTestHMI: Initialized successfully');
    }

    /**
     * Bind event listeners for buttons
     */
    bindEvents() {
        const startBtn = document.getElementById('startTestBtn');
        const stopBtn = document.getElementById('stopTestBtn');
        const restartBtn = document.getElementById('restartTestBtn');
        const printReportBtn = document.getElementById('printReportBtn');
        const readCalBtn = document.getElementById('readCalBtn');
        const writeAllCalBtn = document.getElementById('writeAllCalBtn');
        const resetCalBtn = document.getElementById('resetCalBtn');

        // Batch setpoint buttons
        const applySetpoint0_10V = document.getElementById('applySetpoint0-10V');
        const applySetpoint0_20mA = document.getElementById('applySetpoint0-20mA');
        const applySetpointPT100 = document.getElementById('applySetpointPT100');

        if (startBtn) {
            startBtn.addEventListener('click', () => this.startTest());
        }

        if (stopBtn) {
            stopBtn.addEventListener('click', () => this.stopTest());
        }

        if (restartBtn) {
            restartBtn.addEventListener('click', () => this.restartTest());
        }

        if (printReportBtn) {
            printReportBtn.addEventListener('click', () => this.printReport());
        }

        if (readCalBtn) {
            readCalBtn.addEventListener('click', () => this.readCalibration());
        }

        if (writeAllCalBtn) {
            writeAllCalBtn.addEventListener('click', () => this.writeAllCalibration());
        }

        if (resetCalBtn) {
            resetCalBtn.addEventListener('click', () => this.resetCalibration());
        }

        // Batch setpoint event listeners
        if (applySetpoint0_10V) {
            applySetpoint0_10V.addEventListener('click', () => this.applyBatchSetpoint('AI 0-10V'));
        }

        if (applySetpoint0_20mA) {
            applySetpoint0_20mA.addEventListener('click', () => this.applyBatchSetpoint('AI 0-20mA'));
        }

        if (applySetpointPT100) {
            applySetpointPT100.addEventListener('click', () => this.applyBatchSetpoint('AI-PT100'));
        }

        // Pass All button
        const passAllBtn = document.getElementById('passAllBtn');
        if (passAllBtn) {
            passAllBtn.addEventListener('click', () => this.passAllChannels());
        }

        // AutoCal toggle
        const autoCalToggle = document.getElementById('autoCalToggle');
        if (autoCalToggle) {
            autoCalToggle.addEventListener('change', (e) => {
                this.autoCalEnabled = e.target.checked;
                const statusLabel = document.getElementById('autoCalStatus');
                if (statusLabel) {
                    statusLabel.textContent = this.autoCalEnabled ? 'ON' : 'OFF';
                    statusLabel.style.color = this.autoCalEnabled ? '#00ff41' : '#ff0040';
                }
                console.log('SystemTestHMI: AutoCal', this.autoCalEnabled ? 'enabled' : 'disabled');
            });
        }
    }
    startUpdateTimer() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }

        this.updateInterval = setInterval(() => {
            this.updateDisplay();
        }, 500); // Update twice per second for responsive UI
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
     * Start the automated test
     */
    startTest() {
        if (this.testRunning) return;

        console.log('SystemTestHMI: Starting test...');
        this.testRunning = true;
        this.toggleState = false;
        this.channelStatus = {};

        // Start the output toggling cycle
        this.scheduleNextToggle();

        this.updateTestStatus();
    }

    /**
     * Schedule the next toggle cycle
     */
    scheduleNextToggle() {
        if (!this.testRunning) return;

        // Schedule next toggle in 1 second
        this.testInterval = setTimeout(async () => {
            await this.toggleOutputs();
            // Schedule the next one after this completes
            this.scheduleNextToggle();
        }, 1000);
    }

    /**
     * Stop the automated test
     */
    stopTest() {
        if (!this.testRunning) return;

        console.log('SystemTestHMI: Stopping test...');
        this.testRunning = false;

        if (this.testInterval) {
            clearTimeout(this.testInterval);
            this.testInterval = null;
        }

        // Turn off all DOs and set all AOs to 0
        this.turnOffAllOutputs();

        this.updateTestStatus();
    }

    /**
     * Turn off all digital outputs and set analog outputs to 0
     */
    async turnOffAllOutputs() {
        const modules = this.plcController.getModules();
        if (!modules) return;

        console.log('SystemTestHMI: Turning off all outputs...');

        for (const module of modules) {
            if (!module.channels) continue;

            for (const channel of module.channels) {
                if (channel.type === 'DO') {
                    // Turn off digital output
                    const cmd = `s ${module.id} ${channel.channel} 0`;
                    await this.plcController.sendCommand(cmd);
                } else if (channel.type === 'AO') {
                    // Set analog output to 0
                    const cmd = `s ${module.id} ${channel.channel} 0`;
                    await this.plcController.sendCommand(cmd);
                }
            }
        }
    }

    /**
     * Restart the automated test
     */
    restartTest() {
        this.stopTest();
        setTimeout(() => this.startTest(), 100);
    }

    /**
     * Toggle all outputs with delays between commands to prevent overwhelming the controller
     */
    async toggleOutputs() {
        if (!this.testRunning) return;

        this.toggleState = !this.toggleState;

        const modules = this.plcController.getModules();
        if (!modules) return;

        // Collect all output commands
        const commands = [];
        modules.forEach(module => {
            if (!module.channels) return;

            module.channels.forEach(channel => {
                // Toggle digital outputs (DO)
                if (channel.type === 'DO') {
                    const value = this.toggleState ? 1 : 0;
                    commands.push(`SET ${module.id} ${channel.channel} ${value}`);
                }
                // Toggle analog outputs (AO) from 0 to 10
                else if (channel.type === 'AO') {
                    const value = this.toggleState ? 10 : 0;
                    commands.push(`SET ${module.id} ${channel.channel} ${value}`);
                }
            });
        });

        // Send commands sequentially, waiting for each response before sending the next
        for (let i = 0; i < commands.length; i++) {
            // console.log(`SystemTestHMI: Sending command ${i + 1}/${commands.length}: ${commands[i]}`);
            try {
                await this.plcController.sendCommand(commands[i]);
                // console.log(`SystemTestHMI: Command ${i + 1} acknowledged`);
                // Small delay between commands to ensure PLC stability
                if (i < commands.length - 1) {
                    await this.delay(5);
                }
            } catch (error) {
                console.error(`SystemTestHMI: Command ${i + 1} failed:`, error);
                // Continue with next command even if one fails
            }
        }
    }

    /**
     * Utility function to create delays
     * @param {number} ms - Milliseconds to delay
     */
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Monitor inputs and update channel status
     */
    monitorInputs() {
        const modules = this.plcController.getModules();
        if (!modules) return;

        modules.forEach(module => {
            if (!module.channels) return;

            module.channels.forEach(channel => {
                const channelKey = `${module.id}-${channel.channel}`;

                // Initialize status if not exists
                if (!this.channelStatus[channelKey]) {
                    this.channelStatus[channelKey] = {
                        status: 'pending',
                        manualPass: null
                    };
                }

                // Auto-pass logic for inputs
                if (channel.type === 'DI') {
                    const diValue = parseInt(channel.value);
                    // console.log(`SystemTestHMI: DI channel ${channelKey} value: "${channel.value}" -> ${diValue} (pass: ${diValue >= 1})`);
                    if (diValue >= 1) {
                        this.channelStatus[channelKey].status = 'passed';
                    }
                }
                else if (channel.type === 'AI') {
                    // Auto-pass PT100 if value is between -30 and 60°C
                    if (module.name.includes('PT100')) {
                        const numValue = Number(channel.value);
                        if (numValue >= -30 && numValue <= 60) {
                            this.channelStatus[channelKey].status = 'passed';
                        }
                    }
                    
                    // Check against setpoint if one is set
                    const setpoint = this.channelSetpoints[channelKey];
                    if (setpoint && setpoint > 0) {
                        const numValue = Number(channel.value);
                        const percentDiff = Math.abs((numValue - setpoint) / setpoint) * 100;
                        // Pass if within 10% of setpoint
                        if (percentDiff <= 10) {
                            this.channelStatus[channelKey].status = 'passed';
                        }
                    }
                }
            });
        });
    }

    /**
     * Update test status display
     */
    updateTestStatus() {
        const statusDiv = document.getElementById('testStatus');
        if (statusDiv) {
            statusDiv.textContent = `Test Status: ${this.testRunning ? 'RUNNING' : 'STOPPED'}`;
            statusDiv.classList.toggle('running', this.testRunning);
        }

        // Update button states
        const startBtn = document.getElementById('startTestBtn');
        const stopBtn = document.getElementById('stopTestBtn');

        if (startBtn) startBtn.classList.toggle('active', this.testRunning);
        if (stopBtn) stopBtn.classList.toggle('active', !this.testRunning);
    }

    /**
     * Update display with current data
     */
    updateDisplay() {
        if (!this.isInitialized) return;

        // Monitor inputs for auto-pass
        this.monitorInputs();

        // Update test status
        this.updateTestStatus();

        // Update channels table
        this.updateChannelsTable();
    }

    /**
     * Update the channels table
     */
    updateChannelsTable() {
        const tbody = document.getElementById('channelsTableBody');
        if (!tbody) {
            console.log('SystemTestHMI: channelsTableBody not found - HMI HTML may not be loaded yet');
            return;
        }

        const modules = this.plcController.getModules();

        if (!modules || modules.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="13" class="no-data">
                        No PLC Data Available<br>
                        <small>Please connect to PLC or start simulator in the Simulator tab</small>
                    </td>
                </tr>
            `;
            return;
        }

        // Check if table needs to be fully rebuilt (first time or calibration just loaded)
        const existingRows = tbody.querySelectorAll('tr.channel-row');
        const needsFullRebuild = existingRows.length === 0 || this.calibrationLoaded;

        if (needsFullRebuild) {
            // Full rebuild - generate complete HTML
            let html = '';

            modules.forEach((module, moduleIndex) => {
                if (!module.channels || module.channels.length === 0) {
                    return;
                }

                const moduleClass = moduleIndex % 2 === 0 ? 'module-even' : 'module-odd';

                module.channels.forEach((channel, channelIndex) => {
                    const channelKey = `${module.id}-${channel.channel}`;
                    const status = this.channelStatus[channelKey] || { status: 'pending', manualPass: null };
                    const isOutput = channel.type === 'DO' || channel.type === 'AO';
                    const isInput = channel.type === 'DI' || channel.type === 'AI';

                    // Determine module type display
                    let typeDisplay = channel.type;
                    if (channel.type === 'AI' || channel.type === 'AO') {
                        // Extract module type from module name
                        if (module.name.includes('PT100')) {
                            typeDisplay = `${channel.type} PT100`;
                        } else if (module.name.includes('0_10V')) {
                            typeDisplay = `${channel.type} 0-10V`;
                        } else if (module.name.includes('0_20MA') || module.name.includes('4_20MA')) {
                            typeDisplay = `${channel.type} 0-20mA`;
                        } else if (module.name.includes('_P')) {
                            typeDisplay = `${channel.type} Pressure`;
                        } else {
                            typeDisplay = channel.type;
                        }
                    }

                    // Fix unit for PT100
                    let displayUnit = channel.unit || '';
                    if (module.name.includes('PT100') && (displayUnit === 'V' || displayUnit === 'mA' || displayUnit === '')) {
                        displayUnit = '°C';
                    }

                    let statusClass = '';
                    let statusIndicator = '';

                    if (status.manualPass === true) {
                        statusClass = 'passed';
                        statusIndicator = '<span class="status-indicator status-passed"></span>PASSED (Manual)';
                    } else if (status.manualPass === false) {
                        statusClass = 'failed';
                        statusIndicator = '<span class="status-indicator status-failed"></span>FAILED (Manual)';
                    } else if (status.status === 'passed') {
                        statusClass = 'passed';
                        statusIndicator = '<span class="status-indicator status-passed"></span>PASSED (Auto)';
                    } else if (status.status === 'failed') {
                        statusClass = 'failed';
                        statusIndicator = '<span class="status-indicator status-failed"></span>FAILED';
                    } else {
                        statusIndicator = '<span class="status-indicator status-pending"></span>PENDING';
                    }

                    const calibrationFactor = this.calibrationFactors[channelKey] || channel.scale || channel.calibration || 1.0;
                    
                    // Get module firmware version
                    const moduleFW = this.moduleFirmware[module.id] || '---';

                    const channelClass = channelIndex % 2 === 0 ? 'channel-odd' : 'channel-even';

                    html += `
                        <tr class="channel-row ${moduleClass} ${channelClass} ${statusClass}" data-channel="${channelKey}">
                            <td>${module.id}</td>
                            <td>${channel.channel}</td>
                            <td>${typeDisplay}</td>
                            <td>${channel.name || ''}</td>
                            <td class="value-cell ${isOutput ? 'output-cell' : isInput ? 'input-cell' : ''}">
                                ${channel.value != null ? this.formatDecimal(channel.value, 3) : 'N/A'}
                            </td>
                            <td>${displayUnit}</td>
                            <td>${statusIndicator}</td>
                            <td>
                                <div class="pass-fail-buttons">
                                    <button class="pass-btn ${status.manualPass === true ? 'active' : ''}" 
                                            data-channel="${channelKey}" 
                                            data-type="pass">PASS</button>
                                    <button class="fail-btn ${status.manualPass === false ? 'active' : ''}" 
                                            data-channel="${channelKey}" 
                                            data-type="fail">FAIL</button>
                                </div>
                            </td>
                            <td class="setpoint-cell">
                                ${channel.type === 'AI' ? `<input type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" class="setpoint-input" data-channel="${channelKey}" step="0.001" placeholder="0.000" value="${this.formatDecimal(this.channelSetpoints[channelKey] || 0, 3)}" style="width: 70px; background: transparent; color: #8b0000; border: none; padding: 2px;">` : '-'}
                            </td>
                            <td class="calibration-cell">
                                ${channel.type === 'AI' ? `<input type="text" inputmode="decimal" pattern="[0-9]*[.,]?[0-9]*" class="cal-factor-input" data-channel="${channelKey}" step="0.00001" min="0.1" max="10" value="${this.formatDecimal(calibrationFactor, 5)}" style="width: 70px; background: transparent; color: #8b0000; border: none; padding: 2px;">` : '-'}
                            </td>
                            <td style="font-size: 10px; color: #888;">${moduleFW}</td>
                            <td>
                                ${channel.type === 'AI' ? `<button class="save-cal-btn control-button" data-channel="${channelKey}" style="padding: 2px 8px; font-size: 12px;">Save</button>` : '-'}
                            </td>
                            <td>
                                ${channel.type === 'AI' ? `<button class="recalc-btn control-button" data-channel="${channelKey}" style="padding: 2px 8px; font-size: 12px; background: rgba(0, 191, 255, 0.2); border-color: #00bfff; color: #00bfff;">Recalc</button>` : '-'}
                            </td>
                        </tr>
                    `;
                });
            });

            tbody.innerHTML = html;

            // Bind checkbox events
            this.bindCheckboxEvents();
            this.bindSaveCalibrationEvents();
            this.bindRecalcCalibrationEvents();
            this.bindSetpointEvents();

            // Reset calibration loaded flag after rebuild
            if (this.calibrationLoaded) {
                this.calibrationLoaded = false;
            }
        } else {
            // Incremental update - only update value cells and status, don't touch calibration inputs
            modules.forEach((module, moduleIndex) => {
                if (!module.channels || module.channels.length === 0) {
                    return;
                }

                const moduleClass = moduleIndex % 2 === 0 ? 'module-even' : 'module-odd';

                module.channels.forEach((channel, channelIndex) => {
                    const channelKey = `${module.id}-${channel.channel}`;
                    const row = tbody.querySelector(`tr.channel-row[data-channel="${channelKey}"]`);
                    
                    if (!row) return;

                    const status = this.channelStatus[channelKey] || { status: 'pending', manualPass: null };
                    const isOutput = channel.type === 'DO' || channel.type === 'AO';
                    const isInput = channel.type === 'DI' || channel.type === 'AI';

                    const channelClass = channelIndex % 2 === 0 ? 'channel-odd' : 'channel-even';

                    // Update row class
                    row.className = `channel-row ${moduleClass} ${channelClass}`;
                    if (status.manualPass === true || status.status === 'passed') {
                        row.classList.add('passed');
                    } else if (status.manualPass === false || status.status === 'failed') {
                        row.classList.add('failed');
                    }

                    // Update value cell (5th cell, index 4)
                    const valueCell = row.cells[4];
                    if (valueCell) {
                        valueCell.className = `value-cell ${isOutput ? 'output-cell' : isInput ? 'input-cell' : ''}`;
                        valueCell.textContent = channel.value != null ? this.formatDecimal(channel.value, 3) : 'N/A';
                        
                        // AutoCal: Check if value changed and autocal is enabled for AI channels
                        if (channel.type === 'AI' && this.autoCalEnabled && channel.value != null) {
                            const currentValue = parseFloat(channel.value);
                            const previousValue = this.previousValues[channelKey];
                            
                            // If value changed significantly (more than 0.01 to avoid noise)
                            if (previousValue !== undefined && Math.abs(currentValue - previousValue) > 0.01) {
                                this.performAutoCal(channelKey, currentValue);
                            }
                            
                            // Store current value for next comparison
                            this.previousValues[channelKey] = currentValue;
                        }
                    }

                    // Update status indicator (7th cell, index 6)
                    const statusCell = row.cells[6];
                    if (statusCell) {
                        let statusIndicator = '';
                        if (status.manualPass === true) {
                            statusIndicator = '<span class="status-indicator status-passed"></span>PASSED (Manual)';
                        } else if (status.manualPass === false) {
                            statusIndicator = '<span class="status-indicator status-failed"></span>FAILED (Manual)';
                        } else if (status.status === 'passed') {
                            statusIndicator = '<span class="status-indicator status-passed"></span>PASSED (Auto)';
                        } else if (status.status === 'failed') {
                            statusIndicator = '<span class="status-indicator status-failed"></span>FAILED';
                        } else {
                            statusIndicator = '<span class="status-indicator status-pending"></span>PENDING';
                        }
                        statusCell.innerHTML = statusIndicator;
                    }

                    // Update checkboxes/buttons (8th cell, index 7)
                    const checkboxCell = row.cells[7];
                    if (checkboxCell) {
                        const passBtn = checkboxCell.querySelector('button[data-type="pass"]');
                        const failBtn = checkboxCell.querySelector('button[data-type="fail"]');
                        
                        // Update button states based on manualPass status
                        if (passBtn) {
                            if (status.manualPass === true) {
                                passBtn.classList.add('active');
                            } else {
                                passBtn.classList.remove('active');
                            }
                        }
                        if (failBtn) {
                            if (status.manualPass === false) {
                                failBtn.classList.add('active');
                            } else {
                                failBtn.classList.remove('active');
                            }
                        }
                    }

                    // DON'T touch calibration input (10th cell, index 9) - let user edit freely
                });
            });
        }
    }

    /**
     * Bind events for pass/fail buttons
     */
    bindCheckboxEvents() {
        const buttons = document.querySelectorAll('.pass-btn, .fail-btn');
        buttons.forEach(button => {
            button.addEventListener('click', (e) => {
                const channelKey = e.target.dataset.channel;
                const type = e.target.dataset.type;

                if (!this.channelStatus[channelKey]) {
                    this.channelStatus[channelKey] = { status: 'pending', manualPass: null };
                }

                // Toggle the button
                const isActive = e.target.classList.contains('active');
                
                if (isActive) {
                    // If clicking the active button, deactivate it
                    this.channelStatus[channelKey].manualPass = null;
                } else {
                    // Activate this button
                    this.channelStatus[channelKey].manualPass = type === 'pass';
                }

                this.updateChannelsTable();
            });
        });
    }

    /**
     * Bind events for save calibration buttons
     */
    bindSaveCalibrationEvents() {
        const saveButtons = document.querySelectorAll('.save-cal-btn');
        saveButtons.forEach(button => {
            button.addEventListener('click', async (e) => {
                const channelKey = e.target.dataset.channel;
                const input = document.querySelector(`.cal-factor-input[data-channel="${channelKey}"]`);
                
                if (!input) {
                    console.error('SystemTestHMI: Calibration input not found for channel:', channelKey);
                    return;
                }

                const calValue = this.normalizeDecimal(input.value);
                if (isNaN(calValue) || calValue <= 0) {
                    console.error('SystemTestHMI: Invalid calibration value:', input.value);
                    return;
                }

                const originalText = e.target.textContent;
                e.target.textContent = 'SAVING...';
                e.target.disabled = true;

                try {
                    await this.saveCalibrationForChannel(channelKey, calValue);
                    // Update the input field to show the saved value
                    const input = document.querySelector(`.cal-factor-input[data-channel="${channelKey}"]`);
                    if (input) {
                        input.value = this.formatDecimal(calValue, 5);
                    }
                } finally {
                    e.target.textContent = originalText;
                    e.target.disabled = false;
                }
            });
        });

        // Prevent form submission on Enter key in calibration inputs
        const calInputs = document.querySelectorAll('.cal-factor-input');
        calInputs.forEach(input => {
            input.addEventListener('input', () => this.normalizeDecimalInput(input));
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    // Optionally trigger save for this channel
                    const channelKey = input.dataset.channel;
                    const saveButton = document.querySelector(`.save-cal-btn[data-channel="${channelKey}"]`);
                    if (saveButton) {
                        saveButton.click();
                    }
                }
            });
        });
    }

    /**
     * Bind events for recalc calibration buttons
     */
    bindRecalcCalibrationEvents() {
        const recalcButtons = document.querySelectorAll('.recalc-btn');
        recalcButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                const channelKey = e.target.dataset.channel;
                this.recalculateCalibration(channelKey);
            });
        });
    }

    /**
     * Recalculate calibration based on setpoint and current value
     */
    recalculateCalibration(channelKey) {
        // Get setpoint input
        const setpointInput = document.querySelector(`.setpoint-input[data-channel="${channelKey}"]`);
        if (!setpointInput) {
            console.error('SystemTestHMI: Setpoint input not found for channel:', channelKey);
            return;
        }

        const setpoint = this.normalizeDecimal(setpointInput.value);
        if (isNaN(setpoint) || setpoint === 0) {
            alert('Please enter a valid setpoint value');
            return;
        }

        // Get current calibration factor
        const calInput = document.querySelector(`.cal-factor-input[data-channel="${channelKey}"]`);
        if (!calInput) {
            console.error('SystemTestHMI: Calibration input not found for channel:', channelKey);
            return;
        }

        const currentCalibration = this.normalizeDecimal(calInput.value);
        if (isNaN(currentCalibration) || currentCalibration === 0) {
            alert('Invalid current calibration value');
            return;
        }

        // Get current value from PLC
        const [moduleId, channelId] = channelKey.split('-');
        const modules = this.plcController.getModules();
        
        if (!modules) {
            alert('No PLC data available');
            return;
        }

        const module = modules.find(m => m.id == moduleId);
        if (!module || !module.channels) {
            alert('Module not found');
            return;
        }

        const channel = module.channels.find(c => c.channel == channelId);
        if (!channel || channel.value == null) {
            alert('Channel value not available');
            return;
        }

        const currentValue = parseFloat(channel.value);
        if (isNaN(currentValue) || currentValue === 0) {
            alert('Current value is zero or invalid. Cannot recalculate.');
            return;
        }

        // Calculate new calibration factor
        // Current formula: displayed_value = raw_value * calibration_factor
        // We want: setpoint = raw_value * new_calibration
        // Therefore: new_calibration = setpoint / raw_value
        // But current_value = raw_value * current_calibration
        // So: raw_value = current_value / current_calibration
        // Therefore: new_calibration = setpoint / (current_value / current_calibration)
        //            new_calibration = (setpoint * current_calibration) / current_value

        const newCalibration = (setpoint * currentCalibration) / currentValue;

        // Update calibration input
        calInput.value = this.formatDecimal(newCalibration, 5);

        // Store the new calibration factor
        this.calibrationFactors[channelKey] = newCalibration;

        console.log(`SystemTestHMI: Recalculated calibration for ${channelKey}: ${this.formatDecimal(currentCalibration, 5)} -> ${this.formatDecimal(newCalibration, 5)} (setpoint: ${this.formatDecimal(setpoint, 3)}, current: ${this.formatDecimal(currentValue, 3)})`);
    }

    /**
     * Bind events for setpoint inputs to track setpoints
     */
    bindSetpointEvents() {
        const setpointInputs = document.querySelectorAll('.setpoint-input');
        setpointInputs.forEach(input => {
            input.addEventListener('input', () => this.normalizeDecimalInput(input));
            input.addEventListener('change', (e) => {
                this.normalizeDecimalInput(e.target);
                const channelKey = e.target.dataset.channel;
                const setpoint = this.normalizeDecimal(e.target.value);
                
                if (!isNaN(setpoint) && setpoint > 0) {
                    this.channelSetpoints[channelKey] = setpoint;
                    console.log(`SystemTestHMI: Setpoint for ${channelKey} set to ${this.formatDecimal(setpoint, 3)}`);
                }
            });
        });
    }

    /**
     * Perform automatic calibration for a channel
     * @param {string} channelKey - The channel key (moduleId-channelId)
     * @param {number} currentValue - The current measured value
     */
    async performAutoCal(channelKey, currentValue) {
        // Check if we have a setpoint for this channel
        const setpoint = this.channelSetpoints[channelKey];
        if (!setpoint || setpoint === 0) {
            this.autoCalState = this.autoCalState || {};
            delete this.autoCalState[channelKey];
            return;
        }

        // Prevent calibration if signal is too low (likely disconnected)
        // Minimum thresholds: 0.5V, 1mA, or 5°C
        if (currentValue < 0.5) {
            console.warn(`SystemTestHMI: AutoCal rejected - value too low (${currentValue}) for ${channelKey}, possible disconnect`);
            this.autoCalState = this.autoCalState || {};
            delete this.autoCalState[channelKey];
            return;
        }

        // Prevent calibration if value dropped suddenly (more than 50% from previous)
        const previousValue = this.previousValues[channelKey];
        if (previousValue !== undefined && previousValue > 0) {
            const dropPercent = ((previousValue - currentValue) / previousValue) * 100;
            if (dropPercent > 50) {
                console.warn(`SystemTestHMI: AutoCal rejected - sudden drop (${dropPercent.toFixed(1)}%) detected for ${channelKey}, possible disconnect`);
                this.autoCalState = this.autoCalState || {};
                delete this.autoCalState[channelKey];
                return;
            }
        }

        // Only autocal if current value is within 10% of setpoint
        const percentDiff = Math.abs((currentValue - setpoint) / setpoint) * 100;
        if (percentDiff > 10) {
            // Value is too far from setpoint, clear any pending delay and skip autocal
            this.autoCalState = this.autoCalState || {};
            delete this.autoCalState[channelKey];
            return;
        }

        // Only proceed if measured value is more than 0.1% off setpoint
        if (percentDiff <= 0.1) {
            // Value is already very close to setpoint, no need to calibrate
            this.autoCalState = this.autoCalState || {};
            delete this.autoCalState[channelKey];
            return;
        }

        const now = Date.now();
        this.autoCalState = this.autoCalState || {};
        const state = this.autoCalState[channelKey] || { lastAutoCalAt: 0, readyAt: 0 };

        // Wait 2s after first valid detection for the ADC filter to settle.
        if (!state.lastAutoCalAt && !state.readyAt) {
            state.readyAt = now + 2000;
            this.autoCalState[channelKey] = state;
            return;
        }

        // Respect the 5s repeat interval after a calibration pass.
        if (state.lastAutoCalAt && now - state.lastAutoCalAt < 5000) {
            return;
        }

        // If we are due for a recalibration, allow it; otherwise wait for the 2s delay after detection.
        if (state.readyAt && now < state.readyAt) {
            return;
        }

        // Clear the pending delay as soon as the calibration is about to run.
        state.readyAt = 0;

        // Get current calibration factor
        const currentCalibration = this.calibrationFactors[channelKey];
        if (!currentCalibration || currentCalibration === 0) {
            console.warn(`SystemTestHMI: No calibration factor available for ${channelKey}`);
            return;
        }

        // Calculate new calibration factor
        // Formula: new_calibration = (setpoint * current_calibration) / current_value
        const newCalibration = (setpoint * currentCalibration) / currentValue;

        // Validate the new calibration factor (should be reasonable)
        if (isNaN(newCalibration) || newCalibration <= 0.1 || newCalibration >= 10) {
            console.warn(`SystemTestHMI: AutoCal rejected - unreasonable calibration value ${newCalibration.toFixed(3)} for ${channelKey}`);
            return;
        }

        // Prevent calibration if the change is too dramatic (more than 20% change)
        const calChangePercent = Math.abs((newCalibration - currentCalibration) / currentCalibration) * 100;
        if (calChangePercent > 20) {
            console.warn(`SystemTestHMI: AutoCal rejected - calibration change too large (${calChangePercent.toFixed(1)}%) for ${channelKey}`);
            return;
        }

        state.lastAutoCalAt = Date.now();
        state.readyAt = state.lastAutoCalAt + 5000;
        this.autoCalState[channelKey] = state;

        console.log(`SystemTestHMI: AutoCal ${channelKey}: ${currentCalibration.toFixed(3)} -> ${newCalibration.toFixed(3)} (setpoint: ${setpoint}, current: ${currentValue}, diff: ${percentDiff.toFixed(2)}%)`);

        // Update the calibration input display
        const calInput = document.querySelector(`.cal-factor-input[data-channel="${channelKey}"]`);
        if (calInput) {
            calInput.value = newCalibration.toFixed(3);
        }

        // Store the new calibration factor
        this.calibrationFactors[channelKey] = newCalibration;

        // Automatically save the calibration to PLC
        try {
            await this.saveCalibrationForChannel(channelKey, newCalibration);
            console.log(`SystemTestHMI: AutoCal saved for ${channelKey}`);
        } catch (error) {
            console.error(`SystemTestHMI: AutoCal save failed for ${channelKey}:`, error);
        }
    }

    /**
     * Apply batch setpoint value to all channels of the specified type
     * @param {string} channelType - The channel type (e.g., 'AI 0-10V', 'AI 0-20mA', 'AI-PT100')
     */
    applyBatchSetpoint(channelType) {
        console.log(`SystemTestHMI: Applying batch setpoint for ${channelType}`);

        // Get the input value based on the channel type
        let inputId;
        if (channelType === 'AI 0-10V') {
            inputId = 'batchSetpoint0-10V';
        } else if (channelType === 'AI 0-20mA') {
            inputId = 'batchSetpoint0-20mA';
        } else if (channelType === 'AI-PT100') {
            inputId = 'batchSetpointPT100';
        } else {
            console.error('SystemTestHMI: Unknown channel type:', channelType);
            return;
        }

        const batchInput = document.getElementById(inputId);
        if (!batchInput) {
            console.error('SystemTestHMI: Batch input not found:', inputId);
            return;
        }

        const batchValue = this.normalizeDecimal(batchInput.value);
        if (isNaN(batchValue)) {
            alert('Please enter a valid numeric value');
            return;
        }

        // Find all setpoint inputs for the specified channel type and set their values
        const modules = this.plcController.getModules();
        if (!modules) {
            console.error('SystemTestHMI: No modules available');
            return;
        }

        let count = 0;
        modules.forEach(module => {
            if (!module.channels) return;

            module.channels.forEach(channel => {
                // Match AI channels by their actual unit when available, with module-name fallback
                if (channel.type === 'AI') {
                    const channelUnit = (channel.unit || '').trim().toLowerCase();
                    const moduleName = (module.name || '').toLowerCase();
                    let matchesType = false;

                    if (channelType === 'AI-PT100') {
                        matchesType = moduleName.includes('pt100') || channelUnit === '°c' || channelUnit === 'c';
                    } else if (channelType === 'AI 0-10V') {
                        matchesType = channelUnit === 'v'
                            || moduleName.includes('0-10v')
                            || moduleName.includes('0_10v')
                            || moduleName.includes('10v');
                    } else if (channelType === 'AI 0-20mA') {
                        matchesType = channelUnit === 'ma'
                            || moduleName.includes('0-20ma')
                            || moduleName.includes('0_20ma')
                            || moduleName.includes('4-20ma')
                            || moduleName.includes('4_20ma');
                    }

                    if (matchesType) {
                        const channelKey = `${module.id}-${channel.channel}`;
                        const setpointInput = document.querySelector(`.setpoint-input[data-channel="${channelKey}"]`);

                        if (setpointInput) {
                            setpointInput.value = this.formatDecimal(batchValue, 3);
                            // Store setpoint for autocal
                            this.channelSetpoints[channelKey] = batchValue;
                            count++;
                        }
                    }
                }
            });
        });

        console.log(`SystemTestHMI: Applied batch setpoint ${batchValue} to ${count} channels of type ${channelType}`);
        
        if (count === 0) {
            console.warn(`SystemTestHMI: No channels of type ${channelType} found`);
        }
    }

    /**
     * Mark all channels as passed (manual pass)
     */
    passAllChannels() {
        console.log('SystemTestHMI: Marking all channels as passed...');
        
        const modules = this.plcController.getModules();
        if (!modules) {
            console.error('SystemTestHMI: No modules available');
            return;
        }

        let count = 0;
        modules.forEach(module => {
            if (!module.channels) return;

            module.channels.forEach(channel => {
                const channelKey = `${module.id}-${channel.channel}`;
                
                if (!this.channelStatus[channelKey]) {
                    this.channelStatus[channelKey] = { status: 'pending', manualPass: null };
                }
                
                // Set manual pass to true
                this.channelStatus[channelKey].manualPass = true;
                count++;
            });
        });

        console.log(`SystemTestHMI: Marked ${count} channels as passed`);
        
        // Update display to show changes
        this.updateDisplay();
    }

    /**
     * Called when PLC connects
     */
    async onConnect() {
        console.log('SystemTestHMI: PLC connected');
        
        // Force immediate update
        this.updateDisplay();
        
        // Get and display serial number after a short delay to ensure connection is ready
        setTimeout(async () => {
            await this.updateSerialNumber();
            await this.updateModuleFirmware();
            // Read current calibration factors from PLC
            await this.readCalibrationFactorsFromPLC();
        }, 200);
        
        // Also update after a short delay to catch any async module loading
        setTimeout(() => {
            console.log('SystemTestHMI: Delayed update after connect');
            this.updateDisplay();
        }, 1000);
    }

    /**
     * Called when PLC disconnects
     */
    onDisconnect() {
        console.log('SystemTestHMI: PLC disconnected');
        
        // Clear serial number display
        const snElement = document.getElementById('plcSerialNumber');
        if (snElement) {
            snElement.textContent = 'S/N: ---';
            snElement.style.color = '#666';
        }
        
        this.updateDisplay();
    }

    /**
     * Update the serial number and firmware version display
     */
    async updateSerialNumber() {
        const snElement = document.getElementById('plcSerialNumber');
        const fwElement = document.getElementById('plcFirmware');
        if (!snElement) return;
        
        try {
            const idnResponse = await this.plcController.sendCommand('*IDN?');
            console.log('SystemTestHMI: IDN response:', idnResponse);
            
            // Parse serial number from response like "SVM PLC SN: 51014 - FW: V0.5.9"
            const snMatch = idnResponse.match(/SN:\s*(\d+)/);
            if (snMatch) {
                snElement.textContent = `S/N: ${snMatch[1]}`;
                snElement.style.color = '#00bfff';
                console.log('SystemTestHMI: Serial number updated:', snMatch[1]);
            } else {
                snElement.textContent = 'S/N: Unknown';
                snElement.style.color = '#ffa500';
                console.log('SystemTestHMI: Could not parse serial number from:', idnResponse);
            }
            
            // Parse firmware version
            const fwMatch = idnResponse.match(/FW:\s*(V?[\d.]+)/);
            if (fwMatch && fwElement) {
                fwElement.textContent = `FW: ${fwMatch[1]}`;
                fwElement.style.color = '#00ff41';
                console.log('SystemTestHMI: Firmware version updated:', fwMatch[1]);
            } else if (fwElement) {
                fwElement.textContent = 'FW: Unknown';
                fwElement.style.color = '#ffa500';
            }
        } catch (error) {
            console.error('SystemTestHMI: Could not retrieve serial number:', error);
            snElement.textContent = 'S/N: Error';
            snElement.style.color = '#ff0040';
            if (fwElement) {
                fwElement.textContent = 'FW: Error';
                fwElement.style.color = '#ff0040';
            }
        }
    }

    /**
     * Update firmware versions for all modules
     */
    async updateModuleFirmware() {
        const modules = this.plcController.getModules();
        if (!modules) {
            console.log('SystemTestHMI: No modules available for firmware query');
            return;
        }

        console.log('SystemTestHMI: Fetching module firmware versions...');
        
        for (const module of modules) {
            try {
                const verCommand = `ver? ${module.id}`;
                const verResponse = await this.plcController.sendCommand(verCommand);
                // console.log(`SystemTestHMI: Module ${module.id} firmware response:`, verResponse);
                
                // Parse firmware version from response
                // Expected format might vary, try to extract version number
                const vMatch = verResponse.match(/V?([\d.]+)/);
                if (vMatch) {
                    this.moduleFirmware[module.id] = vMatch[1];
                    // console.log(`SystemTestHMI: Module ${module.id} firmware: ${vMatch[1]}`);
                } else {
                    this.moduleFirmware[module.id] = verResponse.trim().substring(0, 10);
                }
            } catch (error) {
                console.error(`SystemTestHMI: Could not get firmware for module ${module.id}:`, error);
                this.moduleFirmware[module.id] = '???';
            }
        }
        
        // Force table update to show firmware versions
        this.updateDisplay();
    }

    /**
     * Called when PLC data is updated
     */
    onDataUpdate(modules) {
        // console.log('SystemTestHMI: onDataUpdate called with modules:', modules);
        // Update display with new data
        this.updateDisplay();
    }

    /**
     * Reset all calibration factors to 1.0
     */
    resetCalibration() {
        console.log('SystemTestHMI: Resetting calibration factors to 1.0...');
        
        const modules = this.plcController.getModules();
        if (!modules) {
            console.log('SystemTestHMI: No modules available');
            return;
        }

        // Set all AI calibration factors to 1.0
        modules.forEach(module => {
            if (!module.channels) return;

            module.channels.forEach(channel => {
                if (channel.type === 'AI') {
                    const channelKey = `${module.id}-${channel.channel}`;
                    this.calibrationFactors[channelKey] = 1.0;
                }
            });
        });

        // Force table rebuild to show reset values
        this.calibrationLoaded = true;
        this.updateChannelsTable();
        
        console.log('SystemTestHMI: All calibration factors reset to 1.0');
    }

    /**
     * Read calibration values from PLC
     */
    async readCalibration() {
        console.log('SystemTestHMI: Reading calibration from PLC...');
        const readCalBtn = document.getElementById('readCalBtn');
        
        if (readCalBtn) {
            readCalBtn.textContent = 'READING...';
            readCalBtn.disabled = true;
        }

        try {
            await this.readCalibrationFactorsFromPLC();
            // Force table rebuild to show loaded values
            this.updateChannelsTable();
        } finally {
            if (readCalBtn) {
                readCalBtn.textContent = 'READ CAL';
                readCalBtn.disabled = false;
            }
        }
    }

    /**
     * Write all calibration values to PLC
     */
    async writeAllCalibration() {
        console.log('SystemTestHMI: Writing all calibration values to PLC...');
        const writeAllCalBtn = document.getElementById('writeAllCalBtn');
        
        if (writeAllCalBtn) {
            writeAllCalBtn.textContent = 'WRITING...';
            writeAllCalBtn.disabled = true;
        }

        try {
            const modules = this.plcController.getModules();
            if (!modules) {
                alert('No PLC data available');
                return;
            }

            let successCount = 0;
            let failCount = 0;

            // Write calibration for all AI channels
            for (const module of modules) {
                if (!module.channels) continue;

                for (const channel of module.channels) {
                    if (channel.type === 'AI') {
                        const channelKey = `${module.id}-${channel.channel}`;
                        
                        // Get calibration value from input field
                        const calInput = document.querySelector(`.cal-factor-input[data-channel="${channelKey}"]`);
                        if (!calInput) continue;

                        const calValue = this.normalizeDecimal(calInput.value);
                        if (isNaN(calValue) || calValue <= 0) {
                            console.warn(`SystemTestHMI: Skipping invalid calibration value for ${channelKey}`);
                            continue;
                        }

                        try {
                            await this.saveCalibrationForChannel(channelKey, calValue);
                            successCount++;
                            await this.delay(50); // Small delay between writes
                        } catch (error) {
                            console.error(`SystemTestHMI: Failed to write calibration for ${channelKey}:`, error);
                            failCount++;
                        }
                    }
                }
            }

            console.log(`SystemTestHMI: Write all calibration complete. Success: ${successCount}, Failed: ${failCount}`);
            alert(`Calibration values written.\nSuccess: ${successCount}\nFailed: ${failCount}`);

        } finally {
            if (writeAllCalBtn) {
                writeAllCalBtn.textContent = 'WRITE ALL CAL';
                writeAllCalBtn.disabled = false;
            }
        }
    }

    /**
     * Read calibration factors from PLC for all AI channels
     */
    async readCalibrationFactorsFromPLC() {
        console.log('SystemTestHMI: Reading calibration factors from PLC...');

        const modules = this.plcController.getModules();
        if (!modules) {
            console.log('SystemTestHMI: No modules available for reading calibration');
            return;
        }

        // Read calibration for all AI channels using PLC commands
        for (const module of modules) {
            if (!module.channels) continue;

            for (const channel of module.channels) {
                if (channel.type === 'AI') {
                    const channelKey = `${module.id}-${channel.channel}`;

                    try {
                        // Read calibration value from PLC using "cal? [module] [channel] 1"
                        const readCommand = `cal? ${module.id} ${channel.channel} 1`;
                        // console.log('SystemTestHMI: Sending read calibration command:', readCommand);

                        const response = await this.plcController.sendCommand(readCommand);
                        // console.log(`SystemTestHMI: Read calibration response for ${channelKey}:`, response);

                        // Parse the response as a float
                        if (response && !isNaN(parseFloat(response))) {
                            const calValue = parseFloat(response);
                            if (calValue > 0) {
                                this.calibrationFactors[channelKey] = calValue;
                                // console.log(`SystemTestHMI: Loaded calibration factor ${calValue} for AI channel ${channelKey} from PLC`);
                            } else {
                                // console.log(`SystemTestHMI: Invalid calibration value ${calValue} for AI channel ${channelKey}`);
                            }
                        } else {
                            // console.log(`SystemTestHMI: No valid calibration response for AI channel ${channelKey}`);
                            // Keep existing calibration factor or default to 1.0
                            if (this.calibrationFactors[channelKey] === undefined) {
                                this.calibrationFactors[channelKey] = 1.0;
                            }
                        }
                    } catch (error) {
                        console.error(`SystemTestHMI: Failed to read calibration for ${channelKey}:`, error);
                        // Keep existing calibration factor if read fails
                        if (this.calibrationFactors[channelKey] === undefined) {
                            this.calibrationFactors[channelKey] = 1.0;
                        }
                    }

                    // Add a small delay between commands to avoid overwhelming the PLC
                    await this.delay(50);
                }
            }
        }

        console.log('SystemTestHMI: Finished reading calibration factors from PLC');
        this.calibrationLoaded = true;
    }



    async saveCalibrationForChannel(channelKey, calValue) {
        console.log('SystemTestHMI: Saving calibration factor', calValue, 'for channel', channelKey);

        const [moduleId, channelId] = channelKey.split('-');
        const modules = this.plcController.getModules();
        
        if (!modules) {
            console.error('SystemTestHMI: No modules available');
            return;
        }

        // Find the channel
        const module = modules.find(m => m.id == moduleId);
        if (!module || !module.channels) {
            console.error('SystemTestHMI: Module not found:', moduleId);
            return;
        }

        const channel = module.channels.find(c => c.channel == channelId);
        if (!channel || channel.type !== 'AI') {
            console.error('SystemTestHMI: AI channel not found:', channelKey);
            return;
        }

        this.calibrationFactors[channelKey] = calValue;

        // Send CAL command: "cal [module] [channel] 1 [value]"
        const calCommand = `cal ${module.id} ${channel.channel} 1 ${this.formatDecimal(calValue, 5)}`;
        console.log('SystemTestHMI: Sending calibration command:', calCommand);

        try {
            await this.plcController.sendCommand(calCommand);
            console.log(`SystemTestHMI: Calibration command acknowledged for ${channelKey}`);
        } catch (error) {
            console.error(`SystemTestHMI: Calibration command failed for ${channelKey}:`, error);
            throw error; // Re-throw to let the button handler know it failed
        }
    }

    /**
     * Print test report
     */
    async printReport() {
        console.log('SystemTestHMI: Generating test report...');
        
        try {
            // Get PLC serial number and firmware
            let serialNumber = 'Unknown';
            let firmwareVersion = 'Unknown';
            try {
                const idnResponse = await this.plcController.sendCommand('*IDN?');
                // Parse serial number from response like "SVM PLC SN: 51014 - FW: V0.5.9"
                const snMatch = idnResponse.match(/SN:\s*(\d+)/);
                if (snMatch) {
                    serialNumber = snMatch[1];
                }
                // Parse firmware version
                const fwMatch = idnResponse.match(/FW:\s*(V?[\d.]+)/);
                if (fwMatch) {
                    firmwareVersion = fwMatch[1];
                }
            } catch (error) {
                console.error('SystemTestHMI: Could not retrieve serial number:', error);
            }

            const modules = this.plcController.getModules();
            if (!modules || modules.length === 0) {
                alert('No PLC data available for report');
                return;
            }

            const now = new Date();
            const dateStr = now.toLocaleDateString('de-DE');
            const timeStr = now.toLocaleTimeString('de-DE');

            // Generate HTML report
            let reportHTML = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>PLC Test Report - SN: ${serialNumber}</title>
    <style>
        @media print {
            body { margin: 0; }
            .no-print { display: none; }
            @page { margin: 0.5cm; }
        }
        body {
            font-family: Arial, sans-serif;
            padding: 10px;
            max-width: 100%;
            margin: 0 auto;
            font-size: 10px;
        }
        .header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 10px;
            padding-bottom: 5px;
            border-bottom: 1px solid #333;
        }
        .company-info {
            font-size: 8px;
            text-align: right;
            line-height: 1.3;
        }
        h1 {
            margin: 5px 0;
            color: #333;
            font-size: 16px;
        }
        .meta-info {
            margin: 10px 0;
            padding: 5px;
            background: #f5f5f5;
            border-radius: 3px;
            font-size: 9px;
        }
        .meta-info strong {
            margin-right: 5px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 10px 0;
            font-size: 9px;
        }
        th, td {
            border: 1px solid #ddd;
            padding: 3px 5px;
            text-align: left;
        }
        th {
            background-color: #4a90e2;
            color: white;
            font-weight: bold;
        }
        tr:nth-child(even) {
            background-color: #f9f9f9;
        }
        .status-passed {
            background-color: #d4edda;
            color: #155724;
            font-weight: bold;
            font-size: 8px;
        }
        .status-failed {
            background-color: #f8d7da;
            color: #721c24;
            font-weight: bold;
            font-size: 8px;
        }
        .status-pending {
            background-color: #fff3cd;
            color: #856404;
            font-size: 8px;
        }
        .footer {
            margin-top: 10px;
            padding-top: 5px;
            border-top: 1px solid #ddd;
            font-size: 8px;
            color: #666;
        }
        .button-container {
            text-align: center;
            margin: 10px 0;
        }
        button {
            padding: 8px 15px;
            font-size: 12px;
            cursor: pointer;
            background: #4a90e2;
            color: white;
            border: none;
            border-radius: 4px;
            margin: 0 5px;
        }
        button:hover {
            background: #357abd;
        }
    </style>
</head>
<body>
    <div class="header">
        <div>
            <h1>System Test Report</h1>
        </div>
        <div class="company-info">
            <strong>SVMtec GmbH</strong><br>
            Ingenieurbüro für Strömungsmechanik, Versuchs-, und Messtechnik<br>
            Bergnelkenstr. 7<br>
            D-70563 Stuttgart<br>
            Germany<br>
            Tel: +49 (0)711 391867-0<br>
            <a href="https://www.svm-tec.de">www.svm-tec.de</a>
        </div>
    </div>

    <div class="meta-info">
        <strong style="font-size: 16px;">Date:</strong> <span style="font-size: 16px;">${dateStr}</span><br>
        <strong style="font-size: 16px;">Time:</strong> <span style="font-size: 16px;">${timeStr}</span><br>
        <strong style="font-size: 16px;">Serial Number:</strong> <span style="font-size: 16px;">${serialNumber}</span><br>
        <strong style="font-size: 16px;">Controller Firmware:</strong> <span style="font-size: 16px;">${firmwareVersion}</span><br>
        <strong style="font-size: 16px;">Test Status:</strong> <span style="font-size: 16px;">${this.testRunning ? 'RUNNING' : 'STOPPED'}</span>
    </div>

    <div class="button-container no-print">
        <button onclick="window.print()">🖨️ Print</button>
        <button onclick="window.close()">✖ Close</button>
    </div>

    <table>
        <thead>
            <tr>
                <th>Module</th>
                <th>Channel</th>
                <th>Type</th>
                <th>Name</th>
                <th>Unit</th>
                <th>Calibration</th>
                <th>FW</th>
                <th>Status</th>
            </tr>
        </thead>
        <tbody>
`;

            // Add channel data
            modules.forEach(module => {
                if (!module.channels) return;

                module.channels.forEach(channel => {
                    const channelKey = `${module.id}-${channel.channel}`;
                    const status = this.channelStatus[channelKey] || { status: 'pending', manualPass: null };
                    
                    // Determine type display
                    let typeDisplay = channel.type;
                    if (channel.type === 'AI' || channel.type === 'AO') {
                        if (module.name.includes('PT100')) {
                            typeDisplay = `${channel.type} PT100`;
                        } else if (module.name.includes('0_10V')) {
                            typeDisplay = `${channel.type} 0-10V`;
                        } else if (module.name.includes('0_20MA') || module.name.includes('4_20MA')) {
                            typeDisplay = `${channel.type} 0-20mA`;
                        } else if (module.name.includes('_P')) {
                            typeDisplay = `${channel.type} Pressure`;
                        }
                    }

                    // Fix unit for PT100
                    let displayUnit = channel.unit || '';
                    if (module.name.includes('PT100') && (displayUnit === 'V' || displayUnit === 'mA' || displayUnit === '')) {
                        displayUnit = '°C';
                    }

                    let statusClass = 'status-pending';
                    let statusText = 'PENDING';
                    
                    if (status.manualPass === true) {
                        statusClass = 'status-passed';
                        statusText = 'PASSED (Manual)';
                    } else if (status.manualPass === false) {
                        statusClass = 'status-failed';
                        statusText = 'FAILED (Manual)';
                    } else if (status.status === 'passed') {
                        statusClass = 'status-passed';
                        statusText = 'PASSED (Auto)';
                    } else if (status.status === 'failed') {
                        statusClass = 'status-failed';
                        statusText = 'FAILED';
                    }

                    const calibration = channel.type === 'AI' ? 
                        (this.calibrationFactors[channelKey] || channel.scale || channel.calibration || 1.0).toFixed(3) : 
                        '-';
                    
                    const moduleFW = this.moduleFirmware[module.id] || '---';

                    reportHTML += `
            <tr>
                <td>${module.id}</td>
                <td>${channel.channel}</td>
                <td>${typeDisplay}</td>
                <td>${channel.name || ''}</td>
                <td>${displayUnit}</td>
                <td>${calibration}</td>
                <td style="font-size: 10px; color: #888;">${moduleFW}</td>
                <td class="${statusClass}">${statusText}</td>
            </tr>
`;
                });
            });

            reportHTML += `
        </tbody>
    </table>

    <div class="footer">
        <p><strong>Legend:</strong> AI=Analog Input, AO=Analog Output, DI=Digital Input, DO=Digital Output</p>
        <p>Generated by SVM PLC System Test HMI</p>
    </div>
</body>
</html>
`;

            // Open in new window
            const reportWindow = window.open('', '_blank');
            reportWindow.document.write(reportHTML);
            reportWindow.document.close();

            console.log('SystemTestHMI: Report generated successfully');

        } catch (error) {
            console.error('SystemTestHMI: Error generating report:', error);
            alert('Error generating report: ' + error.message);
        }
    }

    /**
     * Cleanup when HMI is unloaded
     */
    async cleanup() {
        console.log('SystemTestHMI: Cleaning up...');
        this.stopTest();
        this.stopUpdateTimer();
        this.isInitialized = false;
    }

    /**
     * Destroy the HMI and clean up resources
     */
    destroy() {
        console.log('SystemTestHMI: Destroying...');
        this.stopTest();
        this.stopUpdateTimer();
        this.isInitialized = false;
    }
}

// Expose class to global scope for dynamic loading
window.QMTestHMI = QMTestHMI;

// Create global reference for onclick handlers
window.qmTestHMI = null;