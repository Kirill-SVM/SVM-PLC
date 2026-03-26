class PluginManager {
    constructor(plcController) {
        this.plcController = plcController;
        this.plugins = [];
        this.initialized = false;
        this.pluginContainer = document.getElementById('pluginContainer');
        if (!this.pluginContainer) {
            console.error('Plugin container not found! Make sure you have an element with id="pluginContainer" in your HTML.');
        }
    }

    register(pluginClass) {
        const pluginInstance = new pluginClass(this.plcController);
        this.plugins.push(pluginInstance);
    }

    initializePlugins() {
        if (!this.pluginContainer) return;
        if (this.initialized) return; // Only initialize once

        // Clear container first to prevent duplicates
        this.pluginContainer.innerHTML = '';

        // First, inject all UIs
        this.plugins.forEach(plugin => {
            if (typeof plugin.getUI === 'function') {
                this.pluginContainer.innerHTML += plugin.getUI();
            }
        });

        // Then, initialize all plugins (to attach event listeners to the now-existing UI)
        this.plugins.forEach(plugin => {
            if (typeof plugin.initialize === 'function') {
                try {
                    plugin.initialize();
                } catch (error) {
                    console.error(`Error initializing plugin ${plugin.constructor.name}:`, error);
                }
            }
        });

        this.initialized = true;
    }

    onConnect() {
        this.plugins.forEach(plugin => {
            if (typeof plugin.onConnect === 'function') {
                plugin.onConnect();
            }
        });
    }

    onDisconnect() {
        this.plugins.forEach(plugin => {
            if (typeof plugin.onDisconnect === 'function') {
                plugin.onDisconnect();
            }
        });
    }

    onDataUpdate(modules) {
        this.plugins.forEach(plugin => {
            if (typeof plugin.onDataUpdate === 'function') {
                plugin.onDataUpdate(modules);
            }
        });
    }
}
