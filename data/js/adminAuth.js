class AdminAuth {
    constructor(plcController) {
        this.plcController = plcController;
        this.adminPasswordHash = 'b5abb3731dd458bf52e5424af44ac257e4dac4a92e61e55c053f475e59e2cbea';
        this.adminPasswordHashSimple = '4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f4e544c8f';
        this.adminPassword = 'svmpass';
        this.isAdmin = false;
        this.checkAdminSession();
    }

    checkAdminSession() {
        const legacySession = sessionStorage.getItem('hmiAdminAuth');
        this.isAdmin = sessionStorage.getItem('plcAdminAuth') === 'true' || legacySession === 'true';
        if (this.isAdmin) {
            sessionStorage.setItem('plcAdminAuth', 'true');
            sessionStorage.removeItem('hmiAdminAuth');
        }
        setTimeout(() => this.updateAdminButtons(), 100);
    }

    async hashPassword(password) {
        if (window.crypto && window.crypto.subtle) {
            try {
                const encoder = new TextEncoder();
                const data = encoder.encode(password);
                const hashBuffer = await crypto.subtle.digest('SHA-256', data);
                return Array.from(new Uint8Array(hashBuffer))
                    .map(byte => byte.toString(16).padStart(2, '0'))
                    .join('');
            } catch (error) {
                console.warn('crypto.subtle failed, using fallback hash', error);
            }
        }
        return this.simpleHash(password);
    }

    simpleHash(value) {
        let hash = 0;
        for (let i = 0; i < value.length; i++) {
            hash = ((hash << 5) - hash) + value.charCodeAt(i);
            hash |= 0;
        }
        return (hash >>> 0).toString(16).padStart(8, '0').repeat(8).substring(0, 64);
    }

    async verifyAdminPassword(password) {
        if (!window.crypto || !window.crypto.subtle) {
            return password === this.adminPassword;
        }
        const hash = await this.hashPassword(password);
        return hash === this.adminPasswordHash || hash === this.adminPasswordHashSimple;
    }

    showAdminLogin() {
        const modal = document.createElement('div');
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:10000;';
        modal.innerHTML = `
            <div style="background:white;padding:30px;border-radius:8px;min-width:300px;">
                <h3 style="margin-top:0;color:#333;">Admin Authentication Required</h3>
                <p style="color:#666;margin-bottom:20px;">This page requires administrator access.</p>
                <form id="adminLoginForm" onsubmit="return false;">
                    <div style="margin-bottom:15px;">
                        <input type="password" id="adminPasswordInput" placeholder="Enter admin password"
                               style="width:100%;padding:10px;border:1px solid #ddd;border-radius:4px;box-sizing:border-box;">
                    </div>
                    <div style="display:flex;gap:10px;justify-content:flex-end;">
                        <button type="button" id="adminModalCancelBtn">Cancel</button>
                        <button type="submit" id="adminModalLoginBtn">Login</button>
                    </div>
                    <div id="adminLoginError" style="color:#dc3545;margin-top:10px;font-size:14px;display:none;"></div>
                </form>
            </div>`;
        document.body.appendChild(modal);

        const passwordInput = modal.querySelector('#adminPasswordInput');
        const loginForm = modal.querySelector('#adminLoginForm');
        const errorDiv = modal.querySelector('#adminLoginError');
        const closeModal = () => modal.remove();
        passwordInput.focus();

        const handleLogin = async event => {
            if (event) event.preventDefault();
            if (await this.verifyAdminPassword(passwordInput.value)) {
                this.isAdmin = true;
                sessionStorage.setItem('plcAdminAuth', 'true');
                this.plcController.log('Admin authentication successful');
                closeModal();
                this.updateAdminButtons();
            } else {
                errorDiv.textContent = 'Invalid password';
                errorDiv.style.display = 'block';
                passwordInput.value = '';
                passwordInput.focus();
            }
        };

        loginForm.onsubmit = handleLogin;
        modal.querySelector('#adminModalLoginBtn').onclick = handleLogin;
        modal.querySelector('#adminModalCancelBtn').onclick = closeModal;
        modal.onclick = event => {
            if (event.target === modal) closeModal();
        };
    }

    adminLogout() {
        if (this.plcController.simulatorRunning) {
            this.plcController.stopSimulator();
        }
        this.isAdmin = false;
        sessionStorage.removeItem('plcAdminAuth');
        sessionStorage.removeItem('hmiAdminAuth');
        this.plcController.log('Admin logged out');
        this.updateAdminButtons();
    }

    updateAdminButtons() {
        const loginBtn = document.getElementById('adminLoginBtn');
        const logoutBtn = document.getElementById('adminLogoutBtn');
        if (loginBtn) loginBtn.style.display = this.isAdmin ? 'none' : 'inline-block';
        if (logoutBtn) logoutBtn.style.display = this.isAdmin ? 'inline-block' : 'none';

        const adminTabs = {
            'calibration': 'calibrationTab',
            'firmware-update': 'firmwareUpdateTab',
            'terminal': 'terminalTab',
            'simulator': 'simulatorTab'
        };
        Object.entries(adminTabs).forEach(([tabId, buttonId]) => {
            const tab = document.getElementById(buttonId);
            const content = document.getElementById(`${tabId}-tab`);
            if (tab) tab.style.display = this.isAdmin ? 'inline-block' : 'none';
            if (!this.isAdmin && content && content.classList.contains('active') && typeof window.showTab === 'function') {
                window.showTab('modules');
            }
        });
    }
}
