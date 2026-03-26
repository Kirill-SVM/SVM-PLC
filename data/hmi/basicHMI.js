class BasicHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'Basic HMI';
        this.description = 'Basic HMI interface with digital I/O control and analog monitoring';
        this.isInitialized = false;
        this.isUpdating = false; // Guard flag to prevent re-entrant calls
        this.lastUpdateTime = 0; // Track last update time for throttling
        this.minUpdateInterval = 1000; // Min 1 second between updates
        this.htmlGenerated = false; // Track if HTML structure has been created
    }

    /**
     * Get the HTML content for this HMI
     * @returns {string} HTML content
     */
    async getHTML() {
        return `
            <div class="basic-hmi-container">
                <style>
                    .basic-hmi-container {
                        padding: 15px;
                        background: linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 50%, #16213e 100%);
                        color: #00ff41;
                        min-height: 500px;
                        border-radius: 10px;
                        font-family: 'Courier New', monospace;
                        box-shadow: 0 0 30px rgba(0, 255, 65, 0.2);
                        border: 1px solid rgba(0, 255, 65, 0.3);
                    }
                    
                    .hmi-header {
                        text-align: center;
                        margin-bottom: 20px;
                        padding: 15px;
                        background: rgba(0, 255, 65, 0.1);
                        border-radius: 8px;
                        border: 1px solid rgba(0, 255, 65, 0.3);
                        box-shadow: 0 0 15px rgba(0, 255, 65, 0.2);
                    }
                    
                    .hmi-status {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        margin-bottom: 15px;
                        padding: 10px 15px;
                        background: rgba(0, 255, 65, 0.05);
                        border-radius: 6px;
                        border: 1px solid rgba(0, 255, 65, 0.2);
                    }
                    
                    .connection-status {
                        display: flex;
                        align-items: center;
                        gap: 10px;
                    }
                    
                    .status-indicator {
                        width: 12px;
                        height: 12px;
                        border-radius: 50%;
                        background: #ff0040;
                        animation: pulse 1s ease-in-out infinite;
                        box-shadow: 0 0 10px rgba(255, 0, 64, 0.5);
                    }
                    
                    .status-indicator.connected {
                        background: #00ff41;
                        box-shadow: 0 0 15px rgba(0, 255, 65, 0.8);
                    }
                    
                    @keyframes pulse {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.5; }
                    }
                    
                    .hmi-panels {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
                        gap: 15px;
                        margin-bottom: 15px;
                    }
                    
                    .hmi-panel {
                        background: rgba(0, 255, 65, 0.05);
                        border-radius: 8px;
                        padding: 12px;
                        border: 1px solid rgba(0, 255, 65, 0.3);
                        box-shadow: 0 0 10px rgba(0, 255, 65, 0.1);
                        transition: all 0.3s ease;
                    }
                    
                    .hmi-panel:hover {
                        box-shadow: 0 0 20px rgba(0, 255, 65, 0.2);
                        border-color: rgba(0, 255, 65, 0.5);
                    }
                    
                    .panel-title {
                        font-size: 16px;
                        font-weight: bold;
                        margin-bottom: 10px;
                        color: #00ff41;
                        text-align: center;
                        text-transform: uppercase;
                        text-shadow: 0 0 10px rgba(0, 255, 65, 0.5);
                        letter-spacing: 1px;
                    }
                    
                    .io-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
                        gap: 8px;
                    }
                    
                    .io-item {
                        text-align: center;
                        padding: 8px;
                        background: rgba(0, 255, 65, 0.03);
                        border-radius: 6px;
                        transition: all 0.3s ease;
                        border: 1px solid transparent;
                        min-height: 80px;
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between;
                    }
                    
                    .io-item:hover {
                        background: rgba(0, 255, 65, 0.08);
                        transform: translateY(-2px);
                        border-color: rgba(0, 255, 65, 0.3);
                    }
                    
                    .io-item.active {
                        border-color: #00ff41;
                        box-shadow: 0 0 15px rgba(0, 255, 65, 0.4);
                        background: rgba(0, 255, 65, 0.1);
                    }
                    
                    .io-label {
                        font-size: 10px;
                        margin-bottom: 4px;
                        opacity: 0.9;
                        color: #00ff41;
                        text-transform: uppercase;
                        font-weight: bold;
                        letter-spacing: 0.5px;
                    }
                    
                    .io-led {
                        width: 18px;
                        height: 18px;
                        border-radius: 50%;
                        margin: 0 auto 6px;
                        background: #1a1a1a;
                        transition: all 0.3s ease;
                        box-shadow: inset 0 0 5px rgba(0, 0, 0, 0.5);
                        border: 1px solid rgba(0, 255, 65, 0.3);
                    }
                    
                    .io-led.on {
                        background: #00ff41;
                        box-shadow: 0 0 20px rgba(0, 255, 65, 0.8), inset 0 0 5px rgba(0, 0, 0, 0.3);
                        border-color: #00ff41;
                    }
                    
                    .io-led.input.on {
                        background: #ffff00;
                        box-shadow: 0 0 20px rgba(255, 255, 0, 0.8), inset 0 0 5px rgba(0, 0, 0, 0.3);
                        border-color: #ffff00;
                    }
                    
                    .io-value {
                        font-size: 11px;
                        font-weight: bold;
                        margin-bottom: 3px;
                        color: #00ff41;
                        text-transform: uppercase;
                    }
                    
                    .io-unit {
                        font-size: 11px;
                        opacity: 0.8;
                    }
                    
                    .io-toggle {
                        margin-top: 6px;
                    }
                    
                    .toggle-switch {
                        position: relative;
                        width: 40px;
                        height: 20px;
                        background: #1a1a1a;
                        border-radius: 20px;
                        cursor: pointer;
                        transition: all 0.3s ease;
                        border: 1px solid rgba(0, 255, 65, 0.3);
                        outline: none;
                    }
                    
                    .toggle-switch:before {
                        content: '';
                        position: absolute;
                        top: 1px;
                        left: 1px;
                        width: 16px;
                        height: 16px;
                        background: #666;
                        border-radius: 50%;
                        transition: all 0.3s ease;
                        box-shadow: 0 0 5px rgba(0, 0, 0, 0.3);
                    }
                    
                    .toggle-switch.on {
                        background: rgba(0, 255, 65, 0.2);
                        border-color: #00ff41;
                        box-shadow: 0 0 10px rgba(0, 255, 65, 0.3);
                    }
                    
                    .toggle-switch.on:before {
                        transform: translateX(18px);
                        background: #00ff41;
                        box-shadow: 0 0 10px rgba(0, 255, 65, 0.6);
                    }
                    
                    .analog-display {
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                        padding: 6px 8px;
                        background: rgba(0, 255, 65, 0.05);
                        border-radius: 4px;
                        margin-bottom: 6px;
                        border: 1px solid rgba(0, 255, 65, 0.2);
                        font-size: 12px;
                    }
                    
                    .analog-bar {
                        flex: 1;
                        height: 8px;
                        background: rgba(0, 0, 0, 0.3);
                        border-radius: 4px;
                        margin: 0 8px;
                        position: relative;
                        overflow: hidden;
                        border: 1px solid rgba(0, 255, 65, 0.3);
                    }
                    
                    .analog-bar-fill {
                        height: 100%;
                        background: linear-gradient(90deg, #00ff41 0%, #ffff00 50%, #ff0040 100%);
                        border-radius: 3px;
                        width: 0%;
                        transition: width 0.3s ease;
                        box-shadow: 0 0 10px rgba(0, 255, 65, 0.5);
                    }
                    
                    .commands-panel {
                        grid-column: 1 / -1;
                    }
                    
                    .command-grid {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
                        gap: 8px;
                    }
                    
                    .command-btn {
                        padding: 10px 16px;
                        background: rgba(0, 255, 65, 0.1);
                        color: #00ff41;
                        border: 1px solid rgba(0, 255, 65, 0.4);
                        border-radius: 6px;
                        cursor: pointer;
                        transition: all 0.3s ease;
                        font-weight: bold;
                        font-family: 'Courier New', monospace;
                        text-transform: uppercase;
                        font-size: 11px;
                        letter-spacing: 0.5px;
                    }
                    
                    .command-btn:hover {
                        background: rgba(0, 255, 65, 0.2);
                        transform: translateY(-2px);
                        box-shadow: 0 0 15px rgba(0, 255, 65, 0.3);
                    }
                    
                    .command-btn:disabled {
                        opacity: 0.3;
                        cursor: not-allowed;
                        transform: none;
                        border-color: rgba(0, 255, 65, 0.2);
                    }
                    
                    .command-btn.beep-btn {
                        background: linear-gradient(45deg, rgba(0, 255, 65, 0.2), rgba(255, 255, 0, 0.2));
                        border: 1px solid rgba(255, 255, 0, 0.6);
                        color: #ffff00;
                        box-shadow: 0 0 10px rgba(255, 255, 0, 0.3);
                    }
                    
                    .controller-panel {
                        grid-column: 1 / -1;
                        background: linear-gradient(135deg, rgba(0, 255, 65, 0.08), rgba(0, 255, 65, 0.03));
                        border: 2px solid rgba(0, 255, 65, 0.4);
                    }
                    
                    .controller-sections {
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
                        gap: 15px;
                    }
                    
                    .io-section {
                        background: rgba(0, 255, 65, 0.02);
                        border: 1px solid rgba(0, 255, 65, 0.2);
                        border-radius: 6px;
                        padding: 10px;
                    }
                    
                    .section-header {
                        font-size: 12px;
                        font-weight: bold;
                        color: #00ff41;
                        text-transform: uppercase;
                        text-align: center;
                        margin-bottom: 8px;
                        padding: 4px;
                        background: rgba(0, 255, 65, 0.1);
                        border-radius: 4px;
                        letter-spacing: 1px;
                    }
                    
                    .system-summary {
                        text-align: center;
                        font-size: 10px;
                        color: #00ff41;
                        margin-bottom: 10px;
                        padding: 6px;
                        background: rgba(0, 255, 65, 0.05);
                        border-radius: 4px;
                        border: 1px solid rgba(0, 255, 65, 0.2);
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    
                    .module-summary {
                        text-align: center;
                        font-size: 10px;
                        color: rgba(0, 255, 65, 0.8);
                        margin-bottom: 8px;
                        padding: 2px 6px;
                        background: rgba(0, 255, 65, 0.05);
                        border-radius: 3px;
                        letter-spacing: 0.5px;
                    }
                    
                    .system-time {
                        font-family: 'Courier New', monospace;
                        color: #00ff41;
                        font-weight: bold;
                        font-size: 14px;
                        text-shadow: 0 0 5px rgba(0, 255, 65, 0.5);
                        letter-spacing: 1px;
                    }
                    
                    .counter-display {
                        position: relative;
                    }
                    
                    .counter-value-section {
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                        gap: 8px;
                    }
                    
                    .reset-btn {
                        padding: 2px 6px;
                        background: rgba(255, 165, 0, 0.2);
                        color: #ffa500;
                        border: 1px solid rgba(255, 165, 0, 0.4);
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 10px;
                        transition: all 0.2s ease;
                        min-width: 24px;
                        height: 20px;
                    }
                    
                    .reset-btn:hover {
                        background: rgba(255, 165, 0, 0.3);
                        transform: scale(1.1);
                        box-shadow: 0 0 8px rgba(255, 165, 0, 0.4);
                    }
                    
                    .reset-btn:disabled {
                        opacity: 0.3;
                        cursor: not-allowed;
                        transform: none;
                    }
                    
                    .no-data {
                        text-align: center;
                        padding: 40px;
                        opacity: 0.7;
                    }
                </style>
                
                <div class="hmi-header">
                    <h2>🖥️ PLC CONTROL INTERFACE</h2>
                    <div class="hmi-status">
                        <div class="connection-status">
                            <div id="hmiConnectionLED" class="status-indicator"></div>
                            <span id="hmiConnectionText">DISCONNECTED</span>
                        </div>
                        <div class="system-time">
                            <span id="hmiSystemTime">--:--:--</span>
                        </div>
                        <div id="hmiLastUpdate">NO DATA</div>
                    </div>
                </div>
                
                <div id="hmiContent" class="hmi-panels">
                    <div class="no-data">
                        <h3>No PLC Data Available</h3>
                        <p>Connect to PLC to view real-time data</p>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Initialize the HMI after HTML is loaded
     */
    async initialize() {
        console.log('BasicHMI: Initializing...');
        this.isInitialized = true;
        
        // Update display with current data
        this.updateDisplay();
        
        console.log('BasicHMI: Initialized successfully (relying on onDataUpdate from main polling)');
    }

    /**
     * Throttle updates to prevent excessive DOM regeneration
     */
    shouldUpdate() {
        const now = Date.now();
        if (now - this.lastUpdateTime < this.minUpdateInterval) {
            return false;
        }
        this.lastUpdateTime = now;
        return true;
    }

    /**
     * Update the entire display with current PLC data
     */
    updateDisplay() {
        if (!this.isInitialized) return;
        
        // Throttle updates to max once per second
        if (!this.shouldUpdate()) {
            return;
        }
        
        this.updateConnectionStatus();
        this.updateModuleDisplay();
    }

    /**
     * Update connection status indicator
     */
    updateConnectionStatus() {
        const led = document.getElementById('hmiConnectionLED');
        const text = document.getElementById('hmiConnectionText');
        const lastUpdate = document.getElementById('hmiLastUpdate');
        const systemTime = document.getElementById('hmiSystemTime');
        
        if (led && text) {
            if (this.plcController.isConnected) {
                led.classList.add('connected');
                text.textContent = this.plcController.isSimulating ? 'SIMULATOR' : 'CONNECTED';
            } else {
                led.classList.remove('connected');
                text.textContent = 'DISCONNECTED';
            }
        }
        
        const now = new Date();
        if (lastUpdate) {
            lastUpdate.textContent = `LAST: ${now.toLocaleTimeString()}`;
        }
        
        if (systemTime) {
            systemTime.textContent = now.toLocaleTimeString();
        }
    }

    /**
     * Update module display with current data
     */
    updateModuleDisplay() {
        // Guard against re-entrant calls
        if (this.isUpdating) {
            return;
        }
        
        this.isUpdating = true;
        
        try {
            const content = document.getElementById('hmiContent');
            if (!content) {
                this.isUpdating = false;
                return;
            }
            
            const modules = this.plcController.getModules();
            if (!modules || modules.length === 0) {
                content.innerHTML = `
                    <div class="no-data">
                        <h3>No PLC Data Available</h3>
                        <p>Connect to PLC to view real-time data</p>
                    </div>
                `;
                this.htmlGenerated = false;
                this.isUpdating = false;
                return;
            }
            
            // Generate HTML structure only once
            if (!this.htmlGenerated) {
                console.log('BasicHMI: Generating initial HTML structure');
                let html = '';
                
                // Process each module
                modules.forEach(module => {
                    if (module.type === 'Controller' || module.id === 0) {
                        html += this.generateControllerPanel(module);
                    } else if (module.name.includes('AI') || module.name.includes('AO')) {
                        html += this.generateAnalogPanel(module);
                    } else if (module.name.includes('DI') || module.name.includes('DO')) {
                        html += this.generateDigitalPanel(module);
                    } else if (module.name.includes('CT')) {
                        html += this.generateCounterPanel(module);
                    }
                });
                
                // Add command panel
                html += this.generateCommandPanel();
                
                content.innerHTML = html;
                this.htmlGenerated = true;
                
                // Setup event listeners for interactive elements
                this.setupEventListeners();
            } else {
                // Update only values without regenerating HTML
                this.updateValues(modules);
            }
        } finally {
            // Always reset the guard flag
            this.isUpdating = false;
        }
    }
    
    /**
     * Update only the values in existing HTML elements
     */
    updateValues(modules) {
        modules.forEach(module => {
            module.channels.forEach(channel => {
                const value = parseFloat(channel.value) || 0;
                const isOn = value >= 0.5;
                
                // Update value text
                const valueEl = document.querySelector(`.io-item[data-module="${module.id}"][data-channel="${channel.channel}"] .io-value, .analog-display[data-module="${module.id}"][data-channel="${channel.channel}"] .io-value`);
                if (valueEl) {
                    if (channel.type === 'CT') {
                        // Counter
                        valueEl.textContent = `${parseInt(value).toLocaleString()} ${channel.unit || ''}`;
                    } else if (channel.type.includes('A')) {
                        // Analog
                        valueEl.textContent = `${value.toFixed(2)} ${channel.unit || ''}`;
                    } else {
                        // Digital
                        valueEl.textContent = isOn ? 'ON' : 'OFF';
                    }
                }
                
                // Update LED states (digital only)
                if (channel.type === 'DI' || channel.type === 'DO') {
                    const led = document.querySelector(`.io-item[data-module="${module.id}"][data-channel="${channel.channel}"] .io-led`);
                    if (led) {
                        if (isOn) {
                            led.classList.add('on');
                        } else {
                            led.classList.remove('on');
                        }
                    }
                    
                    // Update active state on container
                    const item = document.querySelector(`.io-item[data-module="${module.id}"][data-channel="${channel.channel}"]`);
                    if (item) {
                        if (isOn) {
                            item.classList.add('active');
                        } else {
                            item.classList.remove('active');
                        }
                    }
                    
                    // Update toggle switch state (outputs only)
                    if (channel.type === 'DO') {
                        const toggle = document.querySelector(`.io-item[data-module="${module.id}"][data-channel="${channel.channel}"] .toggle-switch`);
                        if (toggle) {
                            if (isOn) {
                                toggle.classList.add('on');
                            } else {
                                toggle.classList.remove('on');
                            }
                        }
                    }
                }
                
                // Update analog bars
                if (channel.type.includes('A')) {
                    const bar = document.querySelector(`.analog-display[data-module="${module.id}"][data-channel="${channel.channel}"] .analog-bar-fill`);
                    if (bar) {
                        const maxValue = channel.unit === 'Pa' ? 1000 : 100;
                        const percentage = Math.min((Math.abs(value) / maxValue) * 100, 100);
                        bar.style.width = `${percentage}%`;
                    }
                }
            });
        });
    }

    /**
     * Generate controller panel HTML
     */
    generateControllerPanel(module) {
        const digitalInputs = module.channels.filter(ch => ch.type === 'DI');
        const digitalOutputs = module.channels.filter(ch => ch.type === 'DO');
        const analogInputs = module.channels.filter(ch => ch.type === 'AI');
        const analogOutputs = module.channels.filter(ch => ch.type === 'AO');
        
        let html = '';
        
        // Combined DI/DO panel for controller
        if (digitalInputs.length > 0 || digitalOutputs.length > 0) {
            html += `
                <div class="hmi-panel controller-panel">
                    <div class="panel-title">🎛️ Controller I/O Status</div>
                    <div class="controller-sections">
                        ${digitalInputs.length > 0 ? `
                            <div class="io-section">
                                <div class="section-header">Digital Inputs (${digitalInputs.length})</div>
                                <div class="io-grid">
                                    ${digitalInputs.map(channel => `
                                        <div class="io-item ${parseInt(channel.value) ? 'active' : ''}" data-module="${module.id}" data-channel="${channel.channel}">
                                            <div class="io-label">DI${channel.channel}</div>
                                            <div class="io-led input ${parseInt(channel.value) ? 'on' : ''}"></div>
                                            <div class="io-value">${parseInt(channel.value) ? 'ON' : 'OFF'}</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}
                        
                        ${digitalOutputs.length > 0 ? `
                            <div class="io-section">
                                <div class="section-header">Digital Outputs (${digitalOutputs.length})</div>
                                <div class="io-grid">
                                    ${digitalOutputs.map(channel => `
                                        <div class="io-item ${parseInt(channel.value) ? 'active' : ''}" data-module="${module.id}" data-channel="${channel.channel}">
                                            <div class="io-label">DO${channel.channel}</div>
                                            <div class="io-led ${parseInt(channel.value) ? 'on' : ''}"></div>
                                            <div class="io-value">${parseInt(channel.value) ? 'ON' : 'OFF'}</div>
                                            <div class="io-toggle">
                                                <button class="toggle-switch ${parseInt(channel.value) ? 'on' : ''}" 
                                                        onclick="basicHMI.toggleOutput(${module.id}, ${channel.channel})"
                                                        ${!this.plcController.isConnected ? 'disabled' : ''}>
                                                </button>
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;
        }
        
        // Analog I/O if present
        if (analogInputs.length > 0 || analogOutputs.length > 0) {
            html += `
                <div class="hmi-panel">
                    <div class="panel-title">📊 Controller Analog I/O</div>
                    ${[...analogInputs, ...analogOutputs].map(channel => {
                        const value = parseFloat(channel.value) || 0;
                        const maxValue = channel.unit === 'Pa' ? 1000 : 100;
                        const percentage = Math.min((Math.abs(value) / maxValue) * 100, 100);
                        
                        return `
                            <div class="analog-display" data-module="${module.id}" data-channel="${channel.channel}">
                                <div class="io-label">${channel.type}${channel.channel}</div>
                                <div class="analog-bar">
                                    <div class="analog-bar-fill" style="width: ${percentage}%"></div>
                                </div>
                                <div class="io-value">${value.toFixed(2)} ${channel.unit || ''}</div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        }
        
        return html;
    }

    /**
     * Generate analog panel HTML
     */
    generateAnalogPanel(module) {
        const channelCount = module.channels.length;
        return `
            <div class="hmi-panel">
                <div class="panel-title">📊 ${module.name} (${channelCount})</div>
                ${module.channels.map(channel => {
                    const value = parseFloat(channel.value) || 0;
                    const maxValue = channel.unit === 'Pa' ? 1000 : 100; // Adjust max based on unit
                    const percentage = Math.min((Math.abs(value) / maxValue) * 100, 100);
                    
                    return `
                        <div class="analog-display" data-module="${module.id}" data-channel="${channel.channel}">
                            <div class="io-label">${channel.type}${channel.channel}</div>
                            <div class="analog-bar">
                                <div class="analog-bar-fill" style="width: ${percentage}%"></div>
                            </div>
                            <div class="io-value">${value.toFixed(2)} ${channel.unit || ''}</div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    /**
     * Generate digital panel HTML
     */
    generateDigitalPanel(module) {
        const channelCount = module.channels.length;
        const inputCount = module.channels.filter(ch => ch.type === 'DI').length;
        const outputCount = module.channels.filter(ch => ch.type === 'DO').length;
        
        return `
            <div class="hmi-panel">
                <div class="panel-title">🔌 ${module.name} (${channelCount})</div>
                <div class="module-summary">
                    ${inputCount > 0 ? `📥 ${inputCount} IN` : ''} 
                    ${outputCount > 0 ? `📤 ${outputCount} OUT` : ''}
                </div>
                <div class="io-grid">
                    ${module.channels.map(channel => `
                        <div class="io-item ${parseInt(channel.value) ? 'active' : ''}" data-module="${module.id}" data-channel="${channel.channel}">
                            <div class="io-label">${channel.type}${channel.channel}</div>
                            <div class="io-led ${channel.type === 'DI' ? 'input' : ''} ${parseInt(channel.value) ? 'on' : ''}"></div>
                            <div class="io-value">${parseInt(channel.value) ? 'ON' : 'OFF'}</div>
                            ${channel.type === 'DO' ? `
                                <div class="io-toggle">
                                    <button class="toggle-switch ${parseInt(channel.value) ? 'on' : ''}" 
                                            onclick="basicHMI.toggleOutput(${module.id}, ${channel.channel})"
                                            ${!this.plcController.isConnected ? 'disabled' : ''}>
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    /**
     * Generate counter panel HTML
     */
    generateCounterPanel(module) {
        const channelCount = module.channels.length;
        return `
            <div class="hmi-panel">
                <div class="panel-title">🔢 ${module.name} (${channelCount})</div>
                ${module.channels.map(channel => {
                    const value = parseInt(channel.value) || 0;
                    
                    return `
                        <div class="analog-display counter-display" data-module="${module.id}" data-channel="${channel.channel}">
                            <div class="io-label">CT${channel.channel}</div>
                            <div class="counter-value-section">
                                <div class="io-value">${value.toLocaleString()} ${channel.unit || ''}</div>
                                <button class="reset-btn" onclick="basicHMI.resetSingleCounter(${module.id}, ${channel.channel})" 
                                        ${!this.plcController.isConnected ? 'disabled' : ''} 
                                        title="Reset CT${channel.channel}">
                                    🔄
                                </button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    /**
     * Generate command panel HTML
     */
    generateCommandPanel() {
        const modules = this.plcController.getModules();
        let totalDI = 0, totalDO = 0, totalAI = 0, totalAO = 0;
        
        modules.forEach(module => {
            if (module.channels) {
                totalDI += module.channels.filter(ch => ch.type === 'DI').length;
                totalDO += module.channels.filter(ch => ch.type === 'DO').length;
                totalAI += module.channels.filter(ch => ch.type === 'AI').length;
                totalAO += module.channels.filter(ch => ch.type === 'AO').length;
            }
        });

        return `
            <div class="hmi-panel commands-panel">
                <div class="panel-title">🎮 System Commands</div>
                <div class="system-summary">
                    ${[
                        `📥 DI: ${totalDI}`,
                        `📤 DO: ${totalDO}`,
                        `📊 AI: ${totalAI}`,
                        `📈 AO: ${totalAO}`
                    ].join(' | ')}
                </div>
                <div class="command-grid">
                    <button class="command-btn beep-btn" onclick="basicHMI.sendBeep()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        🔊 BEEP
                    </button>



                    <button class="command-btn" onclick="basicHMI.debugModules()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        � DEBUG MODULES
                    </button>
                    <button class="command-btn" onclick="basicHMI.systemInfo()" ${!this.plcController.isConnected ? 'disabled' : ''}>
                        ℹ️ SYS INFO
                    </button>
                </div>
            </div>
        `;
    }

    /**
     * Setup event listeners for interactive elements
     */
    setupEventListeners() {
        // Event listeners are handled through onclick attributes in the HTML
        // This allows them to work even when the content is dynamically updated
    }

    /**
     * Toggle a digital output
     */
    async toggleOutput(moduleId, channel) {
        if (!this.plcController.isConnected) {
            console.log('Cannot toggle output - not connected');
            return;
        }
        
        try {
            // Get current value directly from the modules data
            const modules = this.plcController.getModules();
            const targetModule = modules.find(m => m.id === moduleId);
            let currentState = 0;
            
            if (targetModule) {
                const targetChannel = targetModule.channels.find(ch => ch.channel === channel && ch.type === 'DO');
                console.log(`🔧 Toggle Debug: Module ${moduleId}, Channel ${channel}`);
                console.log(`🔧 Target Module:`, targetModule.name, `Target Channel:`, targetChannel);
                
                if (targetChannel) {
                    // Use the channel value directly from the module data
                    const rawValue = targetChannel.value;
                    currentState = parseFloat(rawValue) >= 0.5 ? 1 : 0;  // Treat >= 0.5 as ON
                    console.log(`🔧 Channel Value: "${rawValue}" → currentState: ${currentState}`);
                } else {
                    console.log(`❌ Channel DO${channel} not found in module ${moduleId}`);
                }
            } else {
                console.log(`❌ Module ${moduleId} not found`);
            }
            
            const newValue = currentState === 1 ? 0 : 1;  // Toggle the state
            
            console.log(`🔧 Toggle Logic: currentState: ${currentState} → newValue: ${newValue}`);
            
            // Send command
            await this.plcController.sendCommand(`SET ${moduleId} ${channel} ${newValue}`);
            console.log(`✅ Toggled output ${moduleId}.${channel} from ${currentState} to ${newValue}`);
            this.plcController.log(`🔄 Output DO${channel} toggled: ${currentState} → ${newValue}`);
            
        } catch (error) {
            console.error('❌ Error toggling output:', error);
            this.plcController.log(`❌ Error toggling output ${moduleId}.${channel}: ${error.message}`);
        }
    }

    /**
     * Send beep command with visual feedback
     */
    async sendBeep() {
        if (!this.plcController.isConnected) return;
        
        try {
            // Visual feedback
            const beepBtn = document.querySelector('.beep-btn');
            if (beepBtn) {
                beepBtn.style.background = 'linear-gradient(45deg, rgba(255, 255, 0, 0.8), rgba(255, 165, 0, 0.8))';
                beepBtn.style.transform = 'scale(1.1)';
                beepBtn.textContent = '🔊 BEEPING...';
                
                setTimeout(() => {
                    beepBtn.style.background = '';
                    beepBtn.style.transform = '';
                    beepBtn.textContent = '🔊 BEEP';
                }, 1000);
            }
            
            await this.plcController.sendCommand('BEEP');
            console.log('🔊 Beep command sent');
            this.plcController.log('🔊 Beep command executed');
        } catch (error) {
            console.error('Error sending beep:', error);
        }
    }



    /**
     * Reset a single counter channel
     */
    async resetSingleCounter(moduleId, channel) {
        if (!this.plcController.isConnected) return;
        
        try {
            // Use SET command to reset counter to 0
            await this.plcController.sendCommand(`SET ${moduleId} ${channel} 0`);
            console.log(`🔄 Counter reset: Module ${moduleId}, Channel ${channel}`);
            this.plcController.log(`🔄 Counter CT${channel} reset to 0`);
        } catch (error) {
            console.error('Error resetting counter:', error);
            this.plcController.log(`❌ Error resetting counter CT${channel}: ${error.message}`);
        }
    }



    /**
     * Send heartbeat command
     */
    async sendHeartbeat() {
        if (!this.plcController.isConnected) return;
        
        try {
            await this.plcController.sendCommand('HEARTBEAT');
            console.log('💓 Heartbeat sent');
            this.plcController.log('💓 Heartbeat signal sent to PLC');
        } catch (error) {
            console.error('Error sending heartbeat:', error);
        }
    }

    /**
     * Get system information
     */
    async systemInfo() {
        if (!this.plcController.isConnected) return;
        
        try {
            const modules = this.plcController.getModules();
            const totalModules = modules.length;
            let totalDI = 0, totalDO = 0, totalAI = 0, totalAO = 0;
            
            modules.forEach(module => {
                module.channels.forEach(channel => {
                    switch(channel.type) {
                        case 'DI': totalDI++; break;
                        case 'DO': totalDO++; break;
                        case 'AI': totalAI++; break;
                        case 'AO': totalAO++; break;
                    }
                });
            });
            
            const info = [
                `📊 SYSTEM INFORMATION`,
                `═══════════════════`,
                `🎛️ Total Modules: ${totalModules}`,
                `📥 Digital Inputs: ${totalDI}`,
                `📤 Digital Outputs: ${totalDO}`,
                `📊 Analog Inputs: ${totalAI}`,
                `📈 Analog Outputs: ${totalAO}`,
                `🔗 Connection: ${this.plcController.isSimulating ? 'Simulator' : 'Live PLC'}`,
                `⏰ Last Update: ${new Date().toLocaleString()}`
            ].join('\n');
            
            alert(info);
            console.log('ℹ️ System info displayed');
        } catch (error) {
            console.error('Error getting system info:', error);
        }
    }

    /**
     * Debug modules - show detailed module information
     */
    async debugModules() {
        if (!this.plcController.isConnected) return;
        
        try {
            const modules = this.plcController.getModules();
            console.log('🔍 DEBUG MODULES - Full module data:', modules);
            
            let debugInfo = ['🔍 DETAILED MODULE DEBUG', '═══════════════════════════'];
            
            modules.forEach((module, index) => {
                debugInfo.push(`\n📦 Module ${index} (ID: ${module.id})`);
                debugInfo.push(`   Type: ${module.type || 'Unknown'}`);
                debugInfo.push(`   Name: ${module.name || 'Unnamed'}`);
                debugInfo.push(`   Channels: ${module.channels ? module.channels.length : 0}`);
                
                if (module.channels && module.channels.length > 0) {
                    module.channels.forEach(ch => {
                        debugInfo.push(`     ${ch.type}${ch.channel}: ${ch.name || 'Unnamed'} = ${ch.value} ${ch.unit || ''}`);
                    });
                }
            });
            
            const debugText = debugInfo.join('\n');
            alert(debugText);
            console.log(debugText);
            this.plcController.log('🔍 Module debug information displayed');
        } catch (error) {
            console.error('Error in debug modules:', error);
        }
    }

    /**
     * Called when PLC connects
     */
    onConnect() {
        console.log('BasicHMI: PLC connected');
        this.updateDisplay();
    }

    /**
     * Called when PLC disconnects
     */
    onDisconnect() {
        console.log('BasicHMI: PLC disconnected');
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
        console.log('BasicHMI: Cleaning up...');
        this.isInitialized = false;
        this.htmlGenerated = false;
    }
}

// Expose class to global scope for dynamic loading
window.BasicHMI = BasicHMI;

// Create global reference for onclick handlers
window.basicHMI = null;

// Set global reference when HMI is loaded
document.addEventListener('DOMContentLoaded', () => {
    // This will be set by the HMI manager when the HMI is loaded
    console.log('BasicHMI script loaded');
});