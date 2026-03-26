class SimpleHMI {
    constructor(plcController) {
        this.plcController = plcController;
        this.name = 'Simple Test HMI';
        this.description = 'Simple HMI for testing the plugin system';
    }

    async getHTML() {
        return `
            <div style="padding: 20px; background: #f0f8ff; border-radius: 10px; text-align: center;">
                <h2>Simple Test HMI</h2>
                <p>This is a simple test HMI to verify the plugin system works correctly.</p>
                <div style="margin: 20px 0;">
                    <strong>Connection Status:</strong> 
                    <span id="simpleHMIStatus">${this.plcController.isConnected ? 'Connected' : 'Disconnected'}</span>
                </div>
                <button onclick="simpleHMI.testFunction()" style="padding: 10px 20px; background: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">
                    Test Button
                </button>
            </div>
        `;
    }

    async initialize() {
        console.log('SimpleHMI: Initialized');
        this.updateStatus();
    }

    updateStatus() {
        const statusElement = document.getElementById('simpleHMIStatus');
        if (statusElement) {
            statusElement.textContent = this.plcController.isConnected ? 'Connected' : 'Disconnected';
            statusElement.style.color = this.plcController.isConnected ? 'green' : 'red';
        }
    }

    testFunction() {
        alert('Simple HMI test button clicked!');
        this.plcController.log('Simple HMI test button clicked');
    }

    onConnect() {
        this.updateStatus();
    }

    onDisconnect() {
        this.updateStatus();
    }

    onDataUpdate(modules) {
        // Update with new data if needed
    }

    async cleanup() {
        console.log('SimpleHMI: Cleaned up');
    }
}

// Expose class to global scope for dynamic loading
window.SimpleHMI = SimpleHMI;

// Create global reference for onclick handlers
window.simpleHMI = null;