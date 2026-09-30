class HMIManager {
    constructor(plcController) {
        console.log('HMIManager: Version 1.0.2 - Fixed duplicate HMI loading issue');
        this.plcController = plcController;
        this.hmiPlugins = [];
        this.initialized = false;
        this.hmiContainer = document.getElementById('hmiContainer');
        this.currentPlugin = null;
        this.hmiLoader = null;
        
        // Admin authentication - Password: "svmpass"
        // SHA-256 hash (for HTTPS): b5abb3731dd458bf52e5424af44ac257e4dac4a92e61e55c053f475e59e2cbea
        // Simple hash (for HTTP): 4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f
        this.adminPasswordHash = 'b5abb3731dd458bf52e5424af44ac257e4dac4a92e61e55c053f475e59e2cbea';
        this.adminPasswordHashSimple = '4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f';
        this.adminPassword = 'svmpass'; // Stored for HTTP fallback
        this.isAdmin = false;
        this.checkAdminSession();
        
        if (!this.hmiContainer) {
            console.error('HMI container not found! Make sure you have an element with id="hmiContainer" in your HTML.');
        }
        
        // Initialize HMI loader
        this.initializeHMILoader();
    }

    initializeHMILoader() {
        this.hmiLoader = new HMILoader();
        window.hmiLoader = this.hmiLoader;
    }

    /**
     * Check if admin session is still valid
     */
    checkAdminSession() {
        const adminSession = sessionStorage.getItem('hmiAdminAuth');
        if (adminSession === 'true') {
            this.isAdmin = true;
            console.log('HMIManager: Admin session active');
        } else {
            this.isAdmin = false;
            console.log('HMIManager: No admin session - starting as regular user');
        }

        // Always update visibility after the page has built the tab/header controls.
        setTimeout(() => this.updateAdminButtons(), 100);
    }

    /**
     * Hash password using SHA-256 (with fallback for HTTP contexts)
     */
    async hashPassword(password) {
        // Check if crypto.subtle is available (requires HTTPS)
        if (window.crypto && window.crypto.subtle) {
            try {
                const encoder = new TextEncoder();
                const data = encoder.encode(password);
                const hashBuffer = await crypto.subtle.digest('SHA-256', data);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                const hash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
                return hash;
            } catch (e) {
                console.warn('crypto.subtle failed, using fallback hash');
            }
        }
        
        // Fallback: Simple hash function for HTTP contexts
        // Note: This is less secure but works without HTTPS
        return this.simpleHash(password);
    }
    
    /**
     * Simple hash function for non-secure contexts (HTTP)
     * Note: This is NOT cryptographically secure - only for local network use
     */
    simpleHash(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32bit integer
        }
        // Convert to hex and pad
        const hex = (hash >>> 0).toString(16).padStart(8, '0');
        // Repeat pattern to match SHA-256 length (64 chars)
        return hex.repeat(8).substring(0, 64);
    }

    /**
     * Verify admin password
     */
    async verifyAdminPassword(password) {
        // Direct comparison for HTTP contexts (when crypto.subtle unavailable)
        if (!window.crypto || !window.crypto.subtle) {
            return password === this.adminPassword;
        }
        
        // Hash comparison for HTTPS contexts
        const hash = await this.hashPassword(password);
        return hash === this.adminPasswordHash || hash === this.adminPasswordHashSimple;
    }

    /**
     * Show admin login dialog
     */
    showAdminLogin(callback) {
        const modal = document.createElement('div');
        modal.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 10000;';
        
        modal.innerHTML = `
            <div style="background: white; padding: 30px; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); min-width: 300px;">
                <h3 style="margin-top: 0; color: #333;">Admin Authentication Required</h3>
                <p style="color: #666; margin-bottom: 20px;">This HMI requires administrator access.</p>
                <form id="adminLoginForm" onsubmit="return false;">
                    <div style="margin-bottom: 15px;">
                        <input type="password" id="adminPasswordInput" placeholder="Enter admin password" 
                               style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 4px; box-sizing: border-box;">
                    </div>
                    <div style="display: flex; gap: 10px; justify-content: flex-end;">
                        <button type="button" id="adminModalCancelBtn" style="padding: 10px 20px; border: 1px solid #ddd; background: white; border-radius: 4px; cursor: pointer;">Cancel</button>
                        <button type="submit" id="adminModalLoginBtn" style="padding: 10px 20px; border: none; background: #007bff; color: white; border-radius: 4px; cursor: pointer;">Login</button>
                    </div>
                    <div id="adminLoginError" style="color: #dc3545; margin-top: 10px; font-size: 14px; display: none;"></div>
                </form>
            </div>
        `;
        
        document.body.appendChild(modal);
        
        const passwordInput = document.getElementById('adminPasswordInput');
        const loginForm = document.getElementById('adminLoginForm');
        const loginBtn = document.getElementById('adminModalLoginBtn');
        const cancelBtn = document.getElementById('adminModalCancelBtn');
        const errorDiv = document.getElementById('adminLoginError');
        
        passwordInput.focus();
        
        const handleLogin = async (e) => {
            if (e) e.preventDefault();
            
            const password = passwordInput.value;
            const isValid = await this.verifyAdminPassword(password);
            
            if (isValid) {
                this.isAdmin = true;
                sessionStorage.setItem('hmiAdminAuth', 'true');
                document.body.removeChild(modal);
                this.plcController.log('Admin authentication successful');
                
                // Toggle admin buttons
                this.updateAdminButtons();
                
                if (callback) callback(true);
            } else {
                errorDiv.textContent = 'Invalid password';
                errorDiv.style.display = 'block';
                passwordInput.value = '';
                passwordInput.focus();
            }
        };
        
        loginForm.onsubmit = handleLogin;
        loginBtn.onclick = handleLogin;
        
        cancelBtn.onclick = () => {
            document.body.removeChild(modal);
            if (callback) callback(false);
        };
        
        modal.onclick = (e) => {
            if (e.target === modal) {
                document.body.removeChild(modal);
                if (callback) callback(false);
            }
        };
    }

    /**
     * Logout admin
     */
    adminLogout() {
        this.isAdmin = false;
        sessionStorage.removeItem('hmiAdminAuth');
        this.plcController.log('Admin logged out');
        
        // Unload current HMI if it's admin-only
        if (this.currentPlugin && this.isHMIAdminOnly(this.currentPlugin)) {
            this.unloadCurrentHMI();
            const selector = document.getElementById('hmiSelector');
            if (selector) selector.value = '';
        }
        
        // Update selector to hide admin-only HMIs
        this.populateHeaderSelector();
        
        // Toggle admin buttons
        this.updateAdminButtons();
    }

    /**
     * Update admin button visibility and admin-only UI elements
     */
    updateAdminButtons() {
        console.log(`HMIManager: updateAdminButtons called, isAdmin=${this.isAdmin}`);
        const loginBtn = document.getElementById('adminLoginBtn');
        const logoutBtn = document.getElementById('adminLogoutBtn');
        const calibrationTab = document.getElementById('calibrationTab');
        const firmwareUpdateTab = document.getElementById('firmwareUpdateTab');
        const simulatorTab = document.getElementById('simulatorTab');
        
        if (loginBtn && logoutBtn) {
            if (this.isAdmin) {
                loginBtn.style.display = 'none';
                logoutBtn.style.display = 'inline-block';
                console.log('HMIManager: Admin buttons updated - showing logout button');
            } else {
                loginBtn.style.display = 'inline-block';
                logoutBtn.style.display = 'none';
                console.log('HMIManager: Admin buttons updated - showing login button');
            }
        } else {
            console.warn('HMIManager: Admin buttons not found in DOM', {loginBtn: !!loginBtn, logoutBtn: !!logoutBtn});
        }

        if (simulatorTab) {
            simulatorTab.style.display = 'none';
            console.log('HMIManager: Simulator tab hidden permanently');
        }
        
        // Show/hide calibration and firmware tabs based on admin status
        if (calibrationTab) {
            calibrationTab.style.display = this.isAdmin ? 'inline-block' : 'none';
            console.log(`HMIManager: Calibration tab ${this.isAdmin ? 'shown' : 'hidden'}`);

            if (!this.isAdmin) {
                const calibrationContent = document.getElementById('calibration-tab');
                if (calibrationContent && calibrationContent.classList.contains('active') && typeof window.showTab === 'function') {
                    window.showTab('modules');
                }
            }
        } else {
            console.warn('HMIManager: Calibration tab not found in DOM');
        }

        if (firmwareUpdateTab) {
            firmwareUpdateTab.style.display = this.isAdmin ? 'inline-block' : 'none';
            console.log(`HMIManager: Firmware Update tab ${this.isAdmin ? 'shown' : 'hidden'}`);

            if (!this.isAdmin) {
                const firmwareContent = document.getElementById('firmware-update-tab');
                if (firmwareContent && firmwareContent.classList.contains('active') && typeof window.showTab === 'function') {
                    window.showTab('modules');
                }
            }
        } else {
            console.warn('HMIManager: Firmware Update tab not found in DOM');
        }
    }

    /**
     * Check if an HMI requires admin access
     */
    isHMIAdminOnly(plugin) {
        // Check if the plugin has adminOnly metadata
        return plugin.adminOnly === true;
    }

    /**
     * Register an HMI plugin class
     * @param {Function} pluginClass - The HMI plugin class constructor
     * @param {Object} metadata - Additional metadata for the plugin
     */
    register(pluginClass, metadata = {}) {
        const pluginInstance = new pluginClass(this.plcController);

        if (metadata && metadata.filename) {
            pluginInstance.sourceFile = metadata.filename;
        }
        
        // Apply metadata to plugin instance
        if (metadata.adminOnly) {
            pluginInstance.adminOnly = true;
        }
        
        // Prefer source-file identity when available.
        let existingIndex = -1;
        if (pluginInstance.sourceFile) {
            existingIndex = this.hmiPlugins.findIndex(plugin => plugin.sourceFile === pluginInstance.sourceFile);
        }

        // Fallback duplicate detection for legacy plugins without sourceFile.
        if (existingIndex === -1) {
            existingIndex = this.hmiPlugins.findIndex(plugin =>
                (!plugin.sourceFile && plugin.name === pluginInstance.name) ||
                (!plugin.sourceFile && plugin.constructor.name === pluginInstance.constructor.name)
            );
        }
        
        if (existingIndex !== -1) {
            console.log(`HMI plugin ${pluginInstance.name || pluginInstance.constructor.name} already registered, replacing...`);
            this.hmiPlugins[existingIndex] = pluginInstance;
        } else {
            this.hmiPlugins.push(pluginInstance);
        }
    }

    /**
     * Initialize all HMI plugins and create selection UI
     */
    async initializeHMIPlugins() {
        if (!this.hmiContainer) return;
        if (this.initialized) return;

        try {
            // Load all HMI plugins from the hmi folder
            await this.loadHMIPluginsFromFolder();
            
            // Create HMI selection interface
            this.createHMISelection();
            
            // Complete initialization and restore last selection
            this.completeInitialization();
            
            this.initialized = true;
        } catch (error) {
            console.error('Error initializing HMI plugins:', error);
            this.plcController.log(`Error loading HMI plugins: ${error.message}`);
        }
    }

    /**
     * Load HMI plugins from the hmi folder
     */
    async loadHMIPluginsFromFolder() {
        try {
            console.log('HMIManager: Loading HMI plugins from hmi folder...');
            
            if (!this.hmiLoader) {
                throw new Error('HMI loader not initialized');
            }
            
            // Clear existing plugins to prevent duplicates
            console.log('HMIManager: Clearing existing plugins before loading...');
            this.hmiPlugins = [];
            
            // Load all available HMI files
            const hmiData = await this.hmiLoader.loadHMIFromFolder();
            const hmiClasses = hmiData.classes || {};
            const hmiMetadata = hmiData.metadata || {};
            console.log('HMIManager: Got HMI classes:', hmiClasses);
            console.log('HMIManager: Got HMI metadata:', hmiMetadata);
            
            // Register each loaded HMI class
            const loadedHMINames = [];
            for (const [className, HMIClass] of Object.entries(hmiClasses)) {
                console.log(`HMIManager: Processing ${className}:`, HMIClass);
                if (HMIClass && typeof HMIClass === 'function') {
                    console.log(`HMIManager: Registering ${className}`);
                    const metadata = hmiMetadata[className] || {};
                    this.register(HMIClass, metadata);
                    loadedHMINames.push(className);
                    this.plcController.log(`Registered HMI: ${className}${metadata.adminOnly ? ' (Admin Only)' : ''}`);
                } else {
                    console.warn(`HMIManager: Invalid HMI class ${className}:`, HMIClass);
                }
            }
            
            if (loadedHMINames.length > 0) {
                this.plcController.log(`Successfully loaded ${loadedHMINames.length} HMI plugins: ${loadedHMINames.join(', ')}`);
            } else {
                this.plcController.log('No HMI plugins found in hmi folder');
            }
            
        } catch (error) {
            console.error('Error loading HMI plugins:', error);
            this.plcController.log(`Error loading HMI plugins: ${error.message}`);
        }
    }

    /**
     * Create HMI selection dropdown and controls
     */
    createHMISelection() {
        if (!this.hmiContainer) return;
        
        // Only create the content container, no selection panel
        const selectionHTML = `
            <div id="hmiPluginContent" class="hmi-plugin-content">
                <div class="hmi-placeholder">
                    <h3>No HMI Loaded</h3>
                    <p>Select an HMI plugin from the dropdown in the header to load an interactive interface.</p>
                </div>
            </div>
        `;
        
        this.hmiContainer.innerHTML = selectionHTML;
        
        // Populate header selector and setup event listeners
        this.populateHeaderSelector();
        this.setupHMIControls();
        
        console.log('HMI selection UI created, plugins ready for restoration');
    }

    /**
     * Populate the header HMI selector dropdown
     */
    populateHeaderSelector() {
        const selector = document.getElementById('hmiSelector');
        if (!selector) {
            console.warn('HMI selector element not found!');
            return;
        }
        
        console.log(`HMIManager: Populating header selector with ${this.hmiPlugins.length} plugins`);
        console.log(`HMIManager: Current admin status: ${this.isAdmin}`);
        
        // Clear existing options except the first one
        selector.innerHTML = '<option value="">Select HMI...</option>';
        
        // Add options for each HMI plugin
        this.hmiPlugins.forEach((plugin, index) => {
            // Skip admin-only HMIs if user is not admin
            const isAdminOnly = this.isHMIAdminOnly(plugin);
            console.log(`HMIManager: Checking plugin ${index}: "${plugin.name}", adminOnly=${isAdminOnly}, isAdmin=${this.isAdmin}`);
            
            if (isAdminOnly && !this.isAdmin) {
                console.log(`HMIManager: Skipping admin-only HMI ${index}: "${plugin.name}"`);
                return;
            }
            
            const option = document.createElement('option');
            option.value = index.toString();
            let optionText = plugin.name || `HMI Plugin ${index + 1}`;
            
            // Add admin badge for admin-only HMIs
            if (isAdminOnly) {
                optionText += ' 🔒';
            }
            
            option.textContent = optionText;
            selector.appendChild(option);
            console.log(`HMIManager: Added option ${index}: "${option.textContent}"`);
        });
        
        console.log(`HMIManager: Selector now has ${selector.options.length} total options`);
    }

    /**
     * Complete the HMI initialization and restore last selection
     */
    completeInitialization() {
        console.log(`HMIManager: Completing initialization with ${this.hmiPlugins.length} plugins loaded...`);
        
        // Log all loaded plugins for debugging
        this.hmiPlugins.forEach((plugin, idx) => {
            console.log(`  Plugin ${idx}: "${plugin.name}" (${plugin.constructor.name})`);
        });
        
        // Restore last selected HMI from localStorage after all plugins are loaded
        this.restoreLastSelectedHMI();
    }

    /**
     * Save selected HMI to localStorage
     * @param {number} pluginIndex - Index of the selected HMI plugin
     */
    saveSelectedHMI(pluginIndex) {
        try {
            if (pluginIndex < 0 || pluginIndex >= this.hmiPlugins.length) {
                console.warn(`Invalid plugin index for save: ${pluginIndex}`);
                return;
            }
            
            const pluginName = this.hmiPlugins[pluginIndex]?.name || '';
            const saveData = {
                index: pluginIndex,
                name: pluginName,
                timestamp: Date.now()
            };
            
            localStorage.setItem('lastSelectedHMI', JSON.stringify(saveData));
            console.log(`HMI selection saved: "${pluginName}" (index: ${pluginIndex})`);
            console.log('Saved data:', saveData);
        } catch (error) {
            console.warn('Failed to save HMI selection to localStorage:', error);
        }
    }

    /**
     * Restore last selected HMI from localStorage
     */
    restoreLastSelectedHMI() {
        // Add a small delay to ensure DOM is ready and plugins are loaded
        setTimeout(() => {
            this.performHMIRestore(0);
        }, 100);
    }

    /**
     * Perform the actual HMI restoration
     * @param {number} retryCount - Number of retries attempted
     */
    performHMIRestore(retryCount = 0) {
        const maxRetries = 10; // Maximum number of retry attempts
        const retryDelay = 300; // Delay between retries in ms
        
        try {
            const saved = localStorage.getItem('lastSelectedHMI');
            if (!saved) {
                console.log('No saved HMI selection found in localStorage');
                return;
            }
            
            const { index, name, timestamp } = JSON.parse(saved);
            console.log(`[Attempt ${retryCount + 1}] Attempting to restore HMI: "${name}" (saved index: ${index}, saved: ${new Date(timestamp).toLocaleString()})`);
            
            // Check if we have any plugins loaded
            if (this.hmiPlugins.length === 0) {
                if (retryCount < maxRetries) {
                    console.log(`No HMI plugins loaded yet, retrying in ${retryDelay}ms... (${retryCount + 1}/${maxRetries})`);
                    setTimeout(() => this.performHMIRestore(retryCount + 1), retryDelay);
                    return;
                } else {
                    console.warn('Max retries reached, no HMI plugins loaded. Giving up restoration.');
                    return;
                }
            }
            
            console.log(`Available HMI plugins (${this.hmiPlugins.length}):`);
            this.hmiPlugins.forEach((plugin, idx) => {
                console.log(`  ${idx}: "${plugin.name}"`);
            });
            
            // Find HMI by name first (more reliable than index)
            let targetIndex = -1;
            for (let i = 0; i < this.hmiPlugins.length; i++) {
                const plugin = this.hmiPlugins[i];
                if (plugin.name === name) {
                    targetIndex = i;
                    break;
                }
            }
            
            if (targetIndex === -1) {
                // If we haven't reached the expected number of plugins, retry
                const expectedPluginCount = this.getExpectedPluginCount();
                if (this.hmiPlugins.length < expectedPluginCount && retryCount < maxRetries) {
                    console.log(`HMI "${name}" not found yet. Current plugins: ${this.hmiPlugins.length}, expected: ${expectedPluginCount}. Retrying... (${retryCount + 1}/${maxRetries})`);
                    setTimeout(() => this.performHMIRestore(retryCount + 1), retryDelay);
                    return;
                }
                
                console.log(`HMI "${name}" not found in loaded plugins after ${retryCount + 1} attempts, clearing saved selection`);
                this.clearSavedHMI();
                return;
            }
            
            console.log(`✅ Found HMI "${name}" at current index: ${targetIndex}`);
            this.plcController.log(`Restoring last selected HMI: ${name}`);
            
            // Update selector and load HMI
            const selector = document.getElementById('hmiSelector');
            if (!selector) {
                if (retryCount < maxRetries) {
                    console.warn(`HMI selector not found, retrying in ${retryDelay}ms... (${retryCount + 1}/${maxRetries})`);
                    setTimeout(() => this.performHMIRestore(retryCount + 1), retryDelay);
                    return;
                } else {
                    console.error('HMI selector not found after max retries');
                    return;
                }
            }
            
            selector.value = targetIndex.toString();
            // Load the HMI (but avoid triggering the change event recursively)
            this.loadHMI(targetIndex, false);
            console.log(`✅ HMI restoration completed successfully: "${name}"`);
            
        } catch (error) {
            console.warn(`Failed to restore HMI selection from localStorage (attempt ${retryCount + 1}):`, error);
            if (retryCount >= maxRetries) {
                this.clearSavedHMI();
            }
        }
    }

    /**
     * Get expected number of plugins based on config file
     */
    getExpectedPluginCount() {
        // This is a rough estimate - in a production app you might want to 
        // load this from the config file or track it more precisely
        return 4; // Based on your hmi-config.json having 4 enabled entries
    }

    /**
     * Verify all expected HMI plugins are loaded
     */
    verifyAllPluginsLoaded() {
        const expectedNames = ['Basic HMI', 'Process HMI', 'Dashboard HMI', 'Simple HMI'];
        const loadedNames = this.hmiPlugins.map(p => p.name);
        
        console.log('Expected HMI names:', expectedNames);
        console.log('Actually loaded names:', loadedNames);
        
        const missing = expectedNames.filter(name => !loadedNames.includes(name));
        if (missing.length > 0) {
            console.warn('Missing HMI plugins:', missing);
            return false;
        }
        
        console.log('✅ All expected HMI plugins are loaded');
        return true;
    }

    /**
     * Clear saved HMI selection from localStorage
     */
    clearSavedHMI() {
        try {
            localStorage.removeItem('lastSelectedHMI');
        } catch (error) {
            console.warn('Failed to clear saved HMI selection:', error);
        }
    }

    /**
     * Get information about saved HMI selection (for debugging)
     * @returns {Object|null} Saved HMI information or null if none saved
     */
    getSavedHMIInfo() {
        try {
            const saved = localStorage.getItem('lastSelectedHMI');
            if (saved) {
                const data = JSON.parse(saved);
                
                // Find current index of saved HMI by name
                let currentIndex = -1;
                for (let i = 0; i < this.hmiPlugins.length; i++) {
                    if (this.hmiPlugins[i].name === data.name) {
                        currentIndex = i;
                        break;
                    }
                }
                
                return {
                    ...data,
                    savedAt: new Date(data.timestamp).toLocaleString(),
                    isValid: currentIndex >= 0,
                    currentIndex: currentIndex,
                    indexChanged: currentIndex !== data.index
                };
            }
            return null;
        } catch (error) {
            console.warn('Failed to get saved HMI info:', error);
            return null;
        }
    }

    /**
     * Debug localStorage functionality
     */
    debugLocalStorage() {
        console.log('=== HMI localStorage Debug ===');
        
        // Check localStorage directly
        try {
            const saved = localStorage.getItem('lastSelectedHMI');
            if (saved) {
                const parsed = JSON.parse(saved);
                console.log('Raw localStorage data:', saved);
                console.log('Parsed data:', parsed);
                console.log('Saved timestamp:', new Date(parsed.timestamp).toLocaleString());
            } else {
                console.log('No data in localStorage for key "lastSelectedHMI"');
            }
        } catch (error) {
            console.error('Error accessing localStorage:', error);
        }
        
        const savedInfo = this.getSavedHMIInfo();
        if (savedInfo) {
            console.log('Saved HMI info:', savedInfo);
        } else {
            console.log('No saved HMI selection found via getSavedHMIInfo()');
        }
        
        console.log(`Current plugins (${this.hmiPlugins.length}):`);
        this.hmiPlugins.forEach((plugin, index) => {
            console.log(`  ${index}: ${plugin.name}`);
        });
        
        const selector = document.getElementById('hmiSelector');
        if (selector) {
            console.log(`Selector current value: "${selector.value}"`);
            console.log(`Selector options count: ${selector.options.length}`);
        } else {
            console.log('Selector not found!');
        }
        
        console.log('=== End Debug ===');
    }

    /**
     * Test restoration functionality manually
     */
    testRestoration() {
        console.log('=== Manual HMI Restoration Test ===');
        
        // First, show current state
        this.debugLocalStorage();
        
        // Verify plugins are loaded
        this.verifyAllPluginsLoaded();
        
        // Try restoration
        console.log('Attempting manual restoration...');
        this.performHMIRestore(0);
        
        console.log('=== End Manual Test ===');
    }

    /**
     * Auto-minimize header when HMI is loaded
     */
    autoMinimizeHeaderOnHMILoad() {
        try {
            // Call the global function if it exists
            if (typeof window.autoMinimizeHeader === 'function') {
                window.autoMinimizeHeader();
            } else {
                console.warn('autoMinimizeHeader function not found');
            }
        } catch (error) {
            console.warn('Error auto-minimizing header:', error);
        }
    }

    /**
     * Setup event listeners for HMI controls
     */
    setupHMIControls() {
        const selector = document.getElementById('hmiSelector');
        
        if (!selector) {
            console.warn('HMI selector not found during setupHMIControls!');
            return;
        }
        
        // Remove any existing listeners by cloning the element
        const newSelector = selector.cloneNode(true);
        newSelector.id = 'hmiSelector'; // Ensure ID is preserved
        selector.parentNode.replaceChild(newSelector, selector);
        
        console.log('Setting up HMI selector event listener');
        
        // Add new listener that auto-loads HMI on selection
        newSelector.addEventListener('change', (e) => {
            console.log('HMI selector changed:', e.target.value);
            const selectedIndex = parseInt(e.target.value);
            
            if (!isNaN(selectedIndex) && this.hmiPlugins[selectedIndex]) {
                console.log(`User selected HMI index ${selectedIndex}: ${this.hmiPlugins[selectedIndex].name}`);
                
                // Check if we're in configuration mode and switch to HMI mode
                const viewToggle = document.getElementById('viewToggleSwitch');
                if (viewToggle && !viewToggle.checked) {
                    console.log('Switching from configuration to HMI mode');
                    viewToggle.checked = true;
                    if (typeof toggleView === 'function') {
                        toggleView();
                    }
                }
                
                // Save selection to localStorage
                this.saveSelectedHMI(selectedIndex);
                // Automatically load the selected HMI
                this.loadHMI(selectedIndex);
            } else if (e.target.value === '') {
                console.log('User selected empty option, clearing HMI');
                // Clear saved selection and unload current HMI
                this.clearSavedHMI();
                this.unloadCurrentHMI();
            }
        });
        
        console.log('HMI selector event listener setup complete');
    }

    /**
     * Load a specific HMI plugin
     * @param {number} pluginIndex - Index of the plugin to load
     * @param {boolean} saveToStorage - Whether to save this selection to localStorage (default: true)
     */
    async loadHMI(pluginIndex, saveToStorage = true) {
        if (pluginIndex < 0 || pluginIndex >= this.hmiPlugins.length) {
            console.error('Invalid HMI plugin index:', pluginIndex);
            return;
        }
        
        const plugin = this.hmiPlugins[pluginIndex];
        
        // Check if admin access is required
        if (this.isHMIAdminOnly(plugin) && !this.isAdmin) {
            console.log('Admin access required for:', plugin.name);
            this.showAdminLogin(async (success) => {
                if (success) {
                    // Repopulate selector to show admin HMIs
                    this.populateHeaderSelector();
                    // Try loading again
                    await this.loadHMI(pluginIndex, saveToStorage);
                } else {
                    // Reset selector
                    const selector = document.getElementById('hmiSelector');
                    if (selector) selector.value = '';
                }
            });
            return;
        }
        
        try {
            // Unload current HMI first
            if (this.currentPlugin) {
                await this.unloadCurrentHMI();
            }
            
            this.currentPlugin = plugin;
            
            console.log('Loading HMI plugin:', plugin.name);
            this.plcController.log(`Loading HMI: ${plugin.name || 'Unknown'}`);
            
            // Get HMI content
            let content = '';
            if (typeof plugin.getUI === 'function') {
                content = await plugin.getUI();
            } else if (typeof plugin.getHTML === 'function') {
                content = await plugin.getHTML();
            }
            
            // Load content into container
            const contentContainer = document.getElementById('hmiPluginContent');
            if (contentContainer && content) {
                contentContainer.innerHTML = content;
                
                // Set global reference for onclick handlers
                const className = plugin.constructor.name;
                if (className === 'BasicHMI') {
                    window.basicHMI = plugin;
                } else if (className === 'ProcessHMI') {
                    window.processHMI = plugin;
                } else if (className === 'DashboardHMI') {
                    window.dashboardHMI = plugin;
                } else if (className === 'SimpleHMI') {
                    window.simpleHMI = plugin;
                } else {
                    // Generic global reference for other HMI types
                    const globalName = className.toLowerCase().replace('hmi', '') + 'HMI';
                    window[globalName] = plugin;
                }
                
                // Initialize the plugin
                if (typeof plugin.initialize === 'function') {
                    await plugin.initialize();
                }
                
                // Notify plugin of current connection state
                if (this.plcController.isConnected && typeof plugin.onConnect === 'function') {
                    plugin.onConnect();
                }
                
                // Send current data if available
                if (this.plcController.modules && this.plcController.modules.length > 0 && typeof plugin.onDataUpdate === 'function') {
                    plugin.onDataUpdate(this.plcController.modules);
                }
                
                // Save to localStorage if requested (not when restoring)
                if (saveToStorage) {
                    this.saveSelectedHMI(pluginIndex);
                }
                
                this.plcController.log(`HMI loaded successfully: ${plugin.name}`);
                
                // Auto-minimize header and highlight minimize button (only if manually selected, not restored)
                if (saveToStorage) {
                    this.autoMinimizeHeaderOnHMILoad();
                }
            } else {
                throw new Error('No content available from HMI plugin');
            }
            
        } catch (error) {
            console.error('Error loading HMI plugin:', error);
            this.plcController.log(`Error loading HMI: ${error.message}`);
            this.currentPlugin = null;
        }
    }

    /**
     * Unload the current HMI plugin
     */
    async unloadCurrentHMI() {
        if (!this.currentPlugin) return;
        
        try {
            console.log('Unloading HMI plugin:', this.currentPlugin.name);
            this.plcController.log(`Unloading HMI: ${this.currentPlugin.name || 'Unknown'}`);
            
            // Call cleanup if available
            if (typeof this.currentPlugin.cleanup === 'function') {
                await this.currentPlugin.cleanup();
            }
            
            // Call onDisconnect if available
            if (typeof this.currentPlugin.onDisconnect === 'function') {
                this.currentPlugin.onDisconnect();
            }
            
            // Clear content
            const contentContainer = document.getElementById('hmiPluginContent');
            if (contentContainer) {
                contentContainer.innerHTML = `
                    <div class="hmi-placeholder">
                        <h3>No HMI Loaded</h3>
                        <p>Select an HMI plugin from the dropdown in the header to load an interactive interface.</p>
                    </div>
                `;
            }
            
            // Update header selector
            const selector = document.getElementById('hmiSelector');
            if (selector) selector.value = '';
            
            // Clear saved selection from localStorage
            this.clearSavedHMI();
            
            this.currentPlugin = null;
            this.plcController.log('HMI unloaded successfully');
            
        } catch (error) {
            console.error('Error unloading HMI plugin:', error);
            this.plcController.log(`Error unloading HMI: ${error.message}`);
        }
    }

    /**
     * Called when PLC connects
     */
    onConnect() {
        if (this.currentPlugin && typeof this.currentPlugin.onConnect === 'function') {
            this.currentPlugin.onConnect();
        }
    }

    /**
     * Called when PLC disconnects
     */
    onDisconnect() {
        if (this.currentPlugin && typeof this.currentPlugin.onDisconnect === 'function') {
            this.currentPlugin.onDisconnect();
        }
    }

    /**
     * Called when PLC data is updated
     * @param {Array} modules - Current modules data
     */
    onDataUpdate(modules) {
        if (this.currentPlugin && typeof this.currentPlugin.onDataUpdate === 'function') {
            this.currentPlugin.onDataUpdate(modules);
        }
    }

    /**
     * Get list of available HMI plugins
     * @returns {Array} Array of HMI plugin info
     */
    getAvailableHMIs() {
        return this.hmiPlugins.map((plugin, index) => ({
            index,
            name: plugin.name || `HMI Plugin ${index + 1}`,
            description: plugin.description || 'No description available'
        }));
    }

    /**
     * Check if an HMI is currently loaded
     * @returns {boolean} True if an HMI is loaded
     */
    isHMILoaded() {
        return this.currentPlugin !== null;
    }

    /**
     * Get current HMI plugin info
     * @returns {Object|null} Current HMI plugin info or null
     */
    getCurrentHMI() {
        if (!this.currentPlugin) return null;
        return {
            name: this.currentPlugin.name || 'Unknown',
            description: this.currentPlugin.description || 'No description'
        };
    }

    /**
     * Force reload all HMI plugins (for debugging)
     */
    async forceReload() {
        console.log('HMIManager: Force reloading all HMI plugins...');
        
        // Clear current state
        this.hmiPlugins = [];
        this.currentPlugin = null;
        this.initialized = false;
        
        if (this.hmiLoader) {
            this.hmiLoader.clearLoadedHMIs();
        }
        
        // Clear dropdown
        const selector = document.getElementById('hmiSelector');
        if (selector) {
            selector.innerHTML = '<option value="">Select HMI...</option>';
        }
        
        // Reload everything
        await this.initializeHMIPlugins();
        
        console.log('HMIManager: Force reload completed');
        this.plcController.log('HMI plugins force reloaded');
    }
}

/**
 * HMI Loader - Similar to ActionLoader but for HMI plugins
 */
class HMILoader {
    constructor() {
        this.loadedHMIs = [];
        this.hmiClasses = {};
        this.hmiMetadata = {}; // Store metadata for each HMI
        this.fileClassMap = {}; // Map filename -> resolved global class name
        this.fileClassKeyMap = {}; // Map filename -> unique class key in hmiClasses/hmiMetadata
    }

    /**
     * Clear loaded HMIs and classes (useful for reloading)
     */
    clearLoadedHMIs() {
        console.log('HMILoader: Clearing loaded HMIs...');
        this.loadedHMIs = [];
        this.hmiClasses = {};
        this.hmiMetadata = {};
        this.fileClassMap = {};
        this.fileClassKeyMap = {};
    }

    async loadHMIFromFolder() {
        try {
            console.log('HMILoader: Starting to load HMIs from folder...');
            
            // Clear previous state to prevent duplicates
            this.clearLoadedHMIs();
            
            // Get list of HMI files from the hmi folder
            const hmiFiles = await this.getHMIFiles();
            console.log('HMILoader: Found HMI files:', hmiFiles);
            
            // Load each file
            for (const hmiFileInfo of hmiFiles) {
                try {
                    // Handle both old format (string) and new format (object)
                    const filename = typeof hmiFileInfo === 'string' ? hmiFileInfo : hmiFileInfo.filename;
                    await this.loadHMIFile(filename);
                    
                    // Store metadata if it's an object with metadata
                    if (typeof hmiFileInfo === 'object' && hmiFileInfo.filename) {
                        const classKey = this.fileClassKeyMap[filename] || this.fileClassMap[filename] || this.getClassNameFromFile(filename);
                        this.hmiMetadata[classKey] = {
                            filename: hmiFileInfo.filename,
                            adminOnly: hmiFileInfo.adminOnly || false,
                            description: hmiFileInfo.description || ''
                        };
                        console.log(`HMILoader: Stored metadata for ${classKey}:`, this.hmiMetadata[classKey]);
                    }
                } catch (error) {
                    const filename = typeof hmiFileInfo === 'string' ? hmiFileInfo : hmiFileInfo.filename;
                    console.error(`Error loading HMI file ${filename}:`, error);
                }
            }
            
            console.log('HMILoader: Finished loading, classes found:', Object.keys(this.hmiClasses));
            return { classes: this.hmiClasses, metadata: this.hmiMetadata };
            
        } catch (error) {
            console.error('HMILoader: Error in loadHMIFromFolder:', error);
            return { classes: {}, metadata: {} };
        }
    }

    async getHMIFiles() {
        try {
            // Load HMI configuration from JSON file
            const cacheBust = `t=${Date.now()}`;
            const configResponse = await fetch(`hmi/hmi-config.json?${cacheBust}`, { cache: 'no-store' });
            if (!configResponse.ok) {
                throw new Error(`Failed to load HMI config: ${configResponse.status} ${configResponse.statusText}`);
            }
            
            const config = await configResponse.json();
            console.log('HMILoader: Loaded HMI configuration:', config);
            
            if (!config.hmis || !Array.isArray(config.hmis)) {
                throw new Error('Invalid HMI configuration format - missing hmis array');
            }
            
            const existingHMIFiles = [];
            
            // Check each configured HMI file
            for (const hmiConfig of config.hmis) {
                // Skip disabled HMIs
                if (!hmiConfig.enabled) {
                    console.log(`HMI ${hmiConfig.file} is disabled, skipping...`);
                    continue;
                }
                
                // Check if file exists
                try {
                    const response = await fetch(`hmi/${hmiConfig.file}?${cacheBust}`, { cache: 'no-store' });
                    if (response.ok) {
                        existingHMIFiles.push({
                            filename: hmiConfig.file,
                            description: hmiConfig.description || 'No description available',
                            adminOnly: hmiConfig.adminOnly || false
                        });
                        console.log(`HMI file ${hmiConfig.file} found and enabled (adminOnly: ${hmiConfig.adminOnly || false})`);
                    } else {
                        console.warn(`HMI file ${hmiConfig.file} configured but not found (${response.status})`);
                    }
                } catch (error) {
                    console.warn(`HMI file ${hmiConfig.file} configured but failed to check: ${error.message}`);
                }
            }
            
            console.log('HMILoader: Found existing HMI files:', existingHMIFiles);
            
            // If no enabled HMI files found in config, add hardcoded fallback
            if (existingHMIFiles.length === 0) {
                console.log('HMILoader: No enabled HMI files in config, adding hardcoded fallback defaultHMI.js');
                existingHMIFiles.push({
                    filename: 'defaultHMI.js',
                    description: 'Default fallback HMI (hardcoded)'
                });
            }
            
            return existingHMIFiles;
            
        } catch (error) {
            console.error('HMILoader: Error loading HMI configuration, falling back to discovery mode:', error);
            
            // Fallback: try to discover HMI files automatically
            return await this.discoverHMIFiles();
        }
    }

    /**
     * Fallback method to discover HMI files automatically if config file is missing
     */
    async discoverHMIFiles() {
        console.log('HMILoader: Attempting automatic HMI file discovery...');
        console.warn('HMILoader: No config file found and no way to dynamically discover files from file system due to browser security restrictions');
        
        // Since we can't dynamically discover files due to browser security,
        // and no config file is available, we can only provide the fallback
        const existingHMIFiles = [];
        
        console.log('HMILoader: No dynamic discovery possible, adding hardcoded fallback defaultHMI.js');
        existingHMIFiles.push({
            filename: 'defaultHMI.js',
            description: 'Default fallback HMI (config file missing)'
        });
        
        console.log('HMILoader: Fallback HMI files:', existingHMIFiles);
        return existingHMIFiles;
    }

    async loadHMIFile(filename) {
        const expectedClassName = this.getClassNameFromFile(filename);

        // Check if already loaded to prevent duplicates
        if (this.loadedHMIs.includes(filename)) {
            console.log(`HMI file ${filename} already loaded, skipping...`);
            const mappedClassName = this.fileClassMap[filename];
            if (mappedClassName && window[mappedClassName]) {
                this.registerClassForFile(filename, mappedClassName, window[mappedClassName]);
            }
            return;
        }
        
        // Extract class name and check if it already exists in window
        if (window[expectedClassName]) {
            console.log(`HMI class ${expectedClassName} already exists in global scope, using existing class`);
            this.loadedHMIs.push(filename);
            this.registerClassForFile(filename, expectedClassName, window[expectedClassName]);
            return;
        }
        
        // Handle hardcoded fallback defaultHMI.js
        if (filename === 'defaultHMI.js') {
            console.log('Loading hardcoded fallback DefaultHMI class...');
            this.loadedHMIs.push(filename);
            
            // Create hardcoded DefaultHMI class
            window.DefaultHMI = class DefaultHMI {
                constructor(plcController) {
                    this.plcController = plcController;
                    this.name = 'Default HMI';
                    this.description = 'Fallback HMI when no other HMIs are available';
                }
                
                async getUI() {
                    return `
                        <div style="padding: 20px; text-align: center; background: #2c3e50; color: white; border-radius: 10px; margin: 20px;">
                            <h2 style="color: #3498db; margin-bottom: 20px;">🏠 Default HMI</h2>
                            <p style="margin-bottom: 15px; font-size: 16px;">This is a fallback HMI interface.</p>
                            <p style="margin-bottom: 15px;">No other HMI plugins were found or enabled.</p>
                            <div style="background: #34495e; padding: 15px; border-radius: 5px; margin: 20px 0;">
                                <h3 style="color: #e67e22; margin-bottom: 10px;">To add HMI plugins:</h3>
                                <ul style="text-align: left; display: inline-block;">
                                    <li>Place .js files in the <code>hmi/</code> folder</li>
                                    <li>Update <code>hmi/hmi-config.json</code> to enable them</li>
                                    <li>Refresh the page to load new plugins</li>
                                </ul>
                            </div>
                            <div style="margin-top: 20px;">
                                <button onclick="location.reload()" style="
                                    background: #27ae60; 
                                    color: white; 
                                    border: none; 
                                    padding: 10px 20px; 
                                    border-radius: 5px; 
                                    cursor: pointer;
                                    font-size: 14px;
                                ">🔄 Refresh Page</button>
                            </div>
                        </div>
                    `;
                }
                
                async initialize() {
                    console.log('DefaultHMI: Initialized');
                }
                
                onConnect() {
                    console.log('DefaultHMI: PLC Connected');
                }
                
                onDisconnect() {
                    console.log('DefaultHMI: PLC Disconnected');
                }
                
                onDataUpdate(modules) {
                    // Default HMI doesn't need to handle data updates
                }
                
                cleanup() {
                    console.log('DefaultHMI: Cleanup');
                }
            };
            
            this.registerClassForFile(filename, 'DefaultHMI', window.DefaultHMI);
            console.log('DefaultHMI class created and registered');
            return Promise.resolve();
        }

        const globalsBeforeLoad = this.captureGlobalFunctionMap();

        // Execute plugin in an isolated function scope to avoid duplicate top-level class declaration errors.
        const response = await fetch(`hmi/${filename}?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`Failed to fetch ${filename}: ${response.status} ${response.statusText}`);
        }

        const code = await response.text();
        if (!code || code.trim().length === 0) {
            throw new Error(`HMI file ${filename} is empty`);
        }

        try {
            const executor = new Function('window', `${code}\n//# sourceURL=hmi/${filename}`);
            executor(window);
        } catch (error) {
            console.error(`Failed to execute HMI: ${filename}`, error);
            throw new Error(`Failed to execute ${filename}: ${error.message}`);
        }

        console.log(`Loaded HMI script: ${filename}`);
        this.loadedHMIs.push(filename);

        console.log(`Looking for HMI class: ${expectedClassName}`);
        const resolvedClassName = this.resolveLoadedClassName(filename, expectedClassName, globalsBeforeLoad);
        if (resolvedClassName && window[resolvedClassName]) {
            this.registerClassForFile(filename, resolvedClassName, window[resolvedClassName]);
            console.log(`Found and registered HMI class: ${resolvedClassName}`);
        } else {
            console.warn(`HMI class not found in global scope after loading ${filename}`);
            console.log(`Available window properties with 'HMI': ${Object.keys(window).filter(k => k.includes('HMI')).join(', ')}`);
        }
    }

    registerClassForFile(filename, className, classRef) {
        if (!filename || !className || typeof classRef !== 'function') return;

        this.fileClassMap[filename] = className;

        let classKey = `${className}@@${filename}`;
        if (!this.hmiClasses[classKey]) {
            this.hmiClasses[classKey] = classRef;
        } else {
            this.hmiClasses[classKey] = classRef;
        }

        this.fileClassKeyMap[filename] = classKey;
    }

    captureGlobalFunctionMap() {
        const map = {};
        for (const key of Object.keys(window)) {
            const value = window[key];
            if (typeof value === 'function') {
                map[key] = value;
            }
        }
        return map;
    }

    getChangedHmiFunctionGlobals(globalsBeforeLoad) {
        const changed = [];
        for (const key of Object.keys(window)) {
            const value = window[key];
            if (typeof value !== 'function') continue;
            if (!key.toLowerCase().includes('hmi')) continue;

            if (!Object.prototype.hasOwnProperty.call(globalsBeforeLoad, key) || globalsBeforeLoad[key] !== value) {
                changed.push(key);
            }
        }
        return changed;
    }

    buildAlternativeClassNames(filename, expectedClassName) {
        const baseName = filename.replace('.js', '');
        const alternatives = [
            expectedClassName,
            this.fileClassMap[filename] || '',
            expectedClassName.replace(/HMI$/i, ''),
            baseName.charAt(0).toUpperCase() + baseName.slice(1),
            baseName.charAt(0).toUpperCase() + baseName.slice(1) + 'HMI'
        ];

        const unique = [];
        for (const name of alternatives) {
            if (name && !unique.includes(name)) unique.push(name);
        }
        return unique;
    }

    resolveExistingClassName(filename, expectedClassName) {
        const mapped = this.fileClassMap[filename];
        if (mapped && typeof window[mapped] === 'function') {
            return mapped;
        }

        const candidates = this.buildAlternativeClassNames(filename, expectedClassName);
        for (const candidate of candidates) {
            if (typeof window[candidate] === 'function') {
                return candidate;
            }
        }

        // Heuristic fallback: match class-like globals to filename stem.
        const filenameStem = filename.replace('.js', '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const filenameStemNoHmi = filenameStem.replace(/hmi/g, '');

        for (const key of Object.keys(window)) {
            if (typeof window[key] !== 'function') continue;
            const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
            const normalizedNoHmi = normalized.replace(/hmi/g, '');

            if (normalized === filenameStem || normalizedNoHmi === filenameStemNoHmi) {
                return key;
            }
        }

        const unmappedCandidate = this.resolveSingleUnmappedHMIClass();
        if (unmappedCandidate) {
            console.log(`HMILoader: Using unmapped class fallback for ${filename}: ${unmappedCandidate}`);
            return unmappedCandidate;
        }

        return null;
    }

    resolveSingleUnmappedHMIClass() {
        const mappedClasses = new Set(Object.values(this.fileClassMap || {}));
        const candidates = Object.keys(window).filter((key) => {
            if (mappedClasses.has(key)) return false;
            const value = window[key];
            if (typeof value !== 'function') return false;

            const proto = value.prototype || {};
            return (
                typeof proto.getHTML === 'function' ||
                typeof proto.getUI === 'function' ||
                typeof proto.initialize === 'function' ||
                typeof proto.onDataUpdate === 'function'
            );
        });

        return candidates.length === 1 ? candidates[0] : null;
    }

    resolveLoadedClassName(filename, expectedClassName, globalsBeforeLoad) {
        const resolved = this.resolveExistingClassName(filename, expectedClassName);
        if (resolved) return resolved;

        const changedHmiGlobals = this.getChangedHmiFunctionGlobals(globalsBeforeLoad);
        if (changedHmiGlobals.length === 1) {
            console.log(`HMILoader: Using changed HMI global for ${filename}: ${changedHmiGlobals[0]}`);
            return changedHmiGlobals[0];
        }

        const candidates = Object.keys(window).filter((key) => {
            if (Object.prototype.hasOwnProperty.call(globalsBeforeLoad, key) && globalsBeforeLoad[key] === window[key]) return false;
            const value = window[key];
            if (typeof value !== 'function') return false;

            const proto = value.prototype || {};
            const hasInterfaceHints = (
                typeof proto.getHTML === 'function' ||
                typeof proto.getUI === 'function' ||
                typeof proto.initialize === 'function' ||
                typeof proto.onDataUpdate === 'function'
            );

            return hasInterfaceHints;
        });

        if (candidates.length > 0) {
            console.log(`HMILoader: Candidate classes discovered for ${filename}:`, candidates);
            return candidates[0];
        }

        return null;
    }

    getClassNameFromFile(filename) {
        // Convert filename to class name based on HMI naming patterns
        const baseName = filename.replace('.js', '');
        
        // Map known files to their exact class names
        const knownMappings = {
            'basicHMI': 'BasicHMI',
            'processHMI': 'ProcessHMI',
            'dashboardHMI': 'DashboardHMI',
            'simpleHMI': 'SimpleHMI',
            'windTunnelHMI': 'WindTunnelHMI',
            'pulseTimingHMI': 'PulseTimingHMI',
            'systemTestHMI': 'SystemTestHMI',
            'QMTestHMI': 'QMTestHMI',
            'defaultHMI': 'DefaultHMI'
        };
        
        if (knownMappings[baseName]) {
            return knownMappings[baseName];
        }
        
        // For unknown files, try to construct the class name
        let className;
        if (baseName.includes('_') || baseName.includes('-')) {
            // Handle snake_case or kebab-case
            className = baseName.split(/[_-]/)
                .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
                .join('') + (baseName.toLowerCase().includes('hmi') ? '' : 'HMI');
        } else {
            // Handle camelCase - convert to PascalCase and add HMI suffix if not present
            className = baseName.charAt(0).toUpperCase() + baseName.slice(1);
            if (!className.toLowerCase().includes('hmi')) {
                className += 'HMI';
            }
        }
        
        return className;
    }

    getLoadedHMIs() {
        return this.loadedHMIs;
    }

    getHMIClasses() {
        return this.hmiClasses;
    }
}

window.HMIManager = HMIManager;
window.HMILoader = HMILoader;