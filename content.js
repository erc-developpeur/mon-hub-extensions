// content.js — Logique des Toasts In-Page (Réactivée)
'use strict';

console.log('[MegaHub Script] Initialis\u00e9 sur la page.');

// \u00c9couter les notifications venant du background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'show_in_page_notif') {
        const { platform, title, message, thumbUrl, url } = request.data;
        
        // Supprimer l'ancienne s'il y en a une en cours
        const existing = document.getElementById('mh-active-toast');
        if (existing) existing.remove();

        // Cr\u00e9er le Toast
        const toast = document.createElement('div');
        toast.id = 'mh-active-toast';
        toast.className = 'megahub-toast';

        // Construire le contenu
        let html = `
            <div class="megahub-toast-header">
                <span class="m-platform-tag">
                    ${platform === 'twitch' ? '🟣' : '🔴'} <span>Assitant Mega Hub</span>
                </span>
                <span class="mh-close-toast" style="font-size: 16px; opacity: 0.5; cursor:pointer;">\u00d7</span>
            </div>
            <div class="megahub-toast-title">${title}</div>
            <div class="megahub-toast-msg">${message}</div>
            ${thumbUrl ? `<img src="${thumbUrl}" class="megahub-toast-thumb" alt="vignette">` : ''}
            <div style="margin-top:8px;">
                <div class="btn-toast-view" id="mh-btn-watch" style="width:100%;">Regarder maintenant</div>
            </div>
        `;

        toast.innerHTML = html;
        document.body.appendChild(toast);

        // Gestion des clics
        const btnWatch = toast.querySelector('#mh-btn-watch');
        const btnClose = toast.querySelector('.mh-close-toast');

        if (btnWatch) btnWatch.onclick = () => { window.open(url, '_blank'); toast.remove(); };
        if (btnClose) btnClose.onclick = (e) => { e.stopPropagation(); toast.remove(); };

        // Dispara\u00eet apr\u00e8s 5 secondes avec animation
        setTimeout(() => {
            if (toast.parentNode) {
                toast.style.transform = 'translateX(120%)';
                toast.style.opacity = '0';
                toast.style.transition = 'all 0.5s cubic-bezier(0.18, 0.89, 0.32, 1.28)';
                setTimeout(() => { if (toast.parentNode) toast.remove(); }, 500);
            }
        }, 5000);
    }
});
