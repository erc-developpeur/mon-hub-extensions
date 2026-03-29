// popup.js — MegaHub Extension v3.5 (Fr)
'use strict';

document.addEventListener('DOMContentLoaded', function () {
    var APP_URL = 'https://mega-hub-seven.vercel.app';

    // =========================================================
    // ELEMENTS — IDs match popup.html
    // =========================================================
    var screenLogin    = document.getElementById('screen-login');
    var screenMain     = document.getElementById('screen-main');
    var btnLogin       = document.getElementById('btn-login');
    var loginNotice    = document.getElementById('login-status');
    var userAvatar     = document.getElementById('user-avatar');
    var avatarImg      = document.getElementById('user-avatar-img');
    var userName       = document.getElementById('user-name');
    var userEmailEl    = document.getElementById('user-email');
    var pageTitle      = document.getElementById('page-title');
    var pageUrl        = document.getElementById('page-url');
    var statusMsg      = document.getElementById('status-msg');
    var actionWatch    = document.getElementById('action-watchlist');
    var actionFinder   = document.getElementById('action-finder');
    var actionCompare  = document.getElementById('action-compare');
    var btnLogout      = document.getElementById('btn-logout');
    var btnTwitch      = document.getElementById('btn-twitch');
    var btnYoutube     = document.getElementById('btn-youtube');

    function getTwitchSt()  { return document.getElementById('twitch-status'); }
    function getYoutubeSt() { return document.getElementById('youtube-status'); }

    // =========================================================
    // HELPERS
    // =========================================================
    function show(el) { if (el) { el.classList.add('active'); } }
    function hide(el) { if (el) { el.classList.remove('active'); } }

    function showStatus(msg, type) {
        if (!statusMsg) return;
        statusMsg.textContent = msg;
        statusMsg.className = 'status-box vis ' + (type || 'nfo');
        setTimeout(function () { statusMsg.className = 'status-box'; }, 4000);
    }

    function showLoginScreen() {
        show(screenLogin);
        hide(screenMain);
    }

    function showMainScreen(data) {
        hide(screenLogin);
        show(screenMain);

        var email = data.userEmail || '';
        var meta  = data.userMeta  || {};

        // Avatar (Twitch > Youtube > MegaHub)
        var avUrl = (data.twitchUser ? data.twitchUser.profile_image_url : null)
                  || (data.youtubeUser ? data.youtubeUser.profile_image_url : null)
                  || meta.avatar_url || meta.picture;
        
        // Nom affiché (Pseudo Twitch > Nom MegaHub > Email)
        var display = (data.twitchUser ? data.twitchUser.display_name : null)
                    || meta.full_name || meta.name || meta.display_name
                    || (email ? email.split('@')[0] : '') || 'Utilisateur';

        if (userAvatar && avatarImg) {
            if (avUrl) {
                avatarImg.src = avUrl;
                avatarImg.style.display = 'block';
                if (userAvatar.lastChild.nodeType === 3) userAvatar.lastChild.textContent = '';
            } else {
                avatarImg.style.display = 'none';
                if (userAvatar.lastChild.nodeType === 3) 
                    userAvatar.lastChild.textContent = display.charAt(0).toUpperCase();
            }
        }

        if (userName)    userName.textContent    = display;
        if (userEmailEl) userEmailEl.textContent = email;

        chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
            if (tabs && tabs[0]) {
                if (pageTitle) pageTitle.textContent = tabs[0].title || 'Page actuelle';
                if (pageUrl)   pageUrl.textContent   = tabs[0].url   || '---';
            }
        });

        // Twitch UI update
        if (data.twitchToken || data.twitchLinked) {
            if (btnTwitch) { btnTwitch.textContent = '\u2713 Actif'; btnTwitch.classList.add('connected'); }
            var ts = getTwitchSt();
            var twPseudo = data.twitchUser ? ' - ' + data.twitchUser.display_name : '';
            var twLabel = document.querySelector('#action-twitch .nname');
            if (twLabel) twLabel.textContent = 'Twitch' + twPseudo;
            if (ts) ts.textContent = 'Notifications activ\u00e9es';
        }

        // Youtube UI update
        if (data.youtubeToken) {
            if (btnYoutube) { btnYoutube.textContent = '\u2713 Actif'; btnYoutube.classList.add('connected'); }
            var ys = getYoutubeSt();
            var ytPseudo = data.youtubeUser ? ' - ' + data.youtubeUser.display_name : '';
            var ytLabel = document.querySelector('#action-youtube .nname');
            if (ytLabel) ytLabel.textContent = 'YouTube' + ytPseudo;
            if (ys) ys.textContent = 'Notifications activ\u00e9es';
        }
    }

    function extractTitle(tab) {
        if (!tab) return '';
        var url = tab.url || '';
        var t   = tab.title || '';
        if (url.indexOf('google.com/search') !== -1) {
            try {
                var q = new URL(url).searchParams.get('q') || '';
                return q.replace(/\b(film|serie|s\u00e9rie|movie|watch)\b/gi, '').replace(/\s+/g, ' ').trim() || t;
            } catch (e) {}
        }
        return t.split(/\s[-|–]\s/)[0].trim() || t;
    }

    // =========================================================
    // LISTENERS
    // =========================================================
    if (btnLogin) {
        btnLogin.addEventListener('click', function () {
            btnLogin.disabled = true;
            btnLogin.textContent = '⌛ Ouverture...';
            if (loginNotice) loginNotice.style.display = 'block';
            chrome.runtime.sendMessage({ action: 'openLogin' });
        });
    }

    if (btnLogout) {
        btnLogout.addEventListener('click', function () {
            chrome.runtime.sendMessage({ action: 'logout' }, function () {
                showLoginScreen();
            });
        });
    }

    var IS_DEV = true; // --- MODE D\u00c9VELOPPEMENT ---

    // Afficher les outils de dev si n\u00e9cessaire
    var devTools = document.getElementById('dev-tools');
    if (devTools && IS_DEV) devTools.style.display = 'block';

    if (actionWatch) {
       actionWatch.addEventListener('click', function () {
            chrome.storage.local.get(['accessToken', 'userId', 'appUrl'], function (cfg) {
                if (!cfg.accessToken) { showStatus('Connectez-vous d\'abord', 'err'); return; }
                chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
                    var tab = tabs[0];
                    showStatus('Ajout en cours...', 'nfo');
                    fetch((cfg.appUrl || APP_URL) + '/api/add-extension', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.accessToken },
                        body: JSON.stringify({ userId: cfg.userId, title: extractTitle(tab), url: tab.url, type: 'movie' })
                    })
                    .then(function(r){ if(r.ok) showStatus('✅ Ajout\u00e9 \u00e0 votre Watchlist !', 'ok'); })
                    .catch(function(){ showStatus('Erreur de connexion', 'err'); });
                });
            });
       });
    }

    // --- LOGIQUE COMPARATEUR (RECHERCHE AUTOMATIQUE) ---
    var btnCompare = document.getElementById('btn-compare');
    if (btnCompare) {
        btnCompare.addEventListener('click', function() {
            chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
                var tab = tabs[0];
                if (!tab) return;
                
                var query = cleanTitleForCompare(tab.title);
                chrome.tabs.create({ url: `https://mega-hub-seven.vercel.app/compare?q=${encodeURIComponent(query)}` });
            });
        });
    }

    function cleanTitleForCompare(title) {
        if (!title) return '';
        
        // 1. Supprimer les suffixes de sites de streaming et moteurs de recherche courants
        var cleaned = title.replace(/\s*[-|]\s*(Netflix|Disney\+|\s*Prime Video|Amazon|Apple TV\+|Canal\+|YouTube|Hulu|HBO|Cine\+|Google Search|Recherche Google|Bing|Wikipedia|IMDb|AlloCin\u00e9).*/gi, '');
        
        // 2. Supprimer les pr\u00e9fixes de type "Regarder" ou "Watch"
        cleaned = cleaned.replace(/^(Watch|Regarder|Streaming|Film|S\u00e9rie|Episode)\s+/gi, '');
        
        // 3. Cas particulier de Google (parfois le titre est "titanic film - Recherche Google")
        cleaned = cleaned.replace(/\s*-\s*Recherche Google$/gi, '');
        
        return cleaned.trim() || title;
    }

    // --- AUTRES ACTIONS ---
    var btnDashboard = document.getElementById('btn-dashboard');
    if (btnDashboard) {
        btnDashboard.addEventListener('click', function() {
            chrome.tabs.create({ url: 'https://mega-hub-seven.vercel.app/dashboard' });
        });
    }

    var btnSites = document.getElementById('btn-sites');
    if (btnSites) {
        btnSites.addEventListener('click', function() {
            chrome.tabs.create({ url: 'https://mega-hub-seven.vercel.app/mes-sites' });
        });
    }

    // --- TESTS NOTIFICATIONS AVEC URL R\u00c9ELLE ---
    var btnTestTwitch  = document.getElementById('test-tw-notif');
    var btnTestYoutube = document.getElementById('test-yt-notif');
    var testUrlInput   = document.getElementById('dev-test-url');

    if (btnTestTwitch) {
        btnTestTwitch.addEventListener('click', function () {
            var url = testUrlInput ? testUrlInput.value : '';
            chrome.runtime.sendMessage({
                action: 'simulate_notif',
                type: 'twitch',
                url: url || 'https://twitch.tv/squeezie'
            });
        });
    }

    if (btnTestYoutube) {
        btnTestYoutube.addEventListener('click', function () {
            var url = testUrlInput ? testUrlInput.value : '';
            chrome.runtime.sendMessage({
                action: 'simulate_notif',
                type: 'youtube',
                url: url || 'https://www.youtube.com/@Squeezie'
            });
        });
    }

    if (actionFinder) {
        actionFinder.addEventListener('click', function () {
            chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
                chrome.tabs.create({ url: APP_URL + '/finder?q=' + encodeURIComponent(extractTitle(tabs[0])) });
            });
        });
    }

    if (actionCompare) {
        actionCompare.addEventListener('click', function () {
            chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
                chrome.tabs.create({ url: APP_URL + '/compare?q=' + encodeURIComponent(extractTitle(tabs[0])) });
            });
        });
    }

    if (btnTwitch) {
        btnTwitch.addEventListener('click', function () {
            if (btnTwitch.classList.contains('connected')) return;
            btnTwitch.disabled = true;
            btnTwitch.textContent = '...';
            chrome.runtime.sendMessage({ action: 'connectTwitch' }, function (r) {
                if (r && r.pending) {
                    btnTwitch.textContent = '⏳ Attente...';
                    var ts = getTwitchSt();
                    if (ts) ts.textContent = 'Autorisez dans l\'onglet ouvert';
                }
            });
        });
    }

    if (btnYoutube) {
        btnYoutube.addEventListener('click', function () {
            if (btnYoutube.classList.contains('connected')) return;
            btnYoutube.disabled = true;
            btnYoutube.textContent = '...';
            chrome.runtime.sendMessage({ action: 'connectYoutube' }, function (r) {
                if (r && r.pending) {
                    btnYoutube.textContent = '⏳ Attente...';
                    var ys = getYoutubeSt();
                    if (ys) ys.textContent = 'Autorisez dans l\'onglet ouvert';
                }
            });
        });
    }

    // =========================================================
    // INIT & STORAGE WATCH
    // =========================================================
    chrome.storage.local.get(
        ['userId', 'userEmail', 'userMeta', 'accessToken', 'twitchToken', 'youtubeToken', 'twitchUser', 'youtubeUser'],
        function (stored) {
            if (stored && stored.userId && stored.accessToken) {
                showMainScreen(stored);
            } else {
                showLoginScreen();
            }
        }
    );

    chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        var keys = ['accessToken', 'twitchUser', 'youtubeUser', 'twitchToken', 'youtubeToken'];
        var redraw = false;
        for (var i=0; i<keys.length; i++) { if (changes[keys[i]]) redraw = true; }
        if (redraw) {
            chrome.storage.local.get(
                ['userId', 'userEmail', 'userMeta', 'accessToken', 'twitchToken', 'youtubeToken', 'twitchUser', 'youtubeUser'],
                function (d) { if (d.userId) showMainScreen(d); }
            );
        }
    });

});
