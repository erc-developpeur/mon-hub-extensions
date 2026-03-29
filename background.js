// background.js — Service Worker MegaHub v3.0
// Architecture: Auth via MegaHub App + Notifications Twitch/YouTube

const APP_URL = 'https://mega-hub-seven.vercel.app';

// =========================================================
// INSTALLATION
// =========================================================
chrome.runtime.onInstalled.addListener(() => {
    console.log('[MegaHub BG] Extension installée v3.0');
    chrome.alarms.create('fetchNotifications', { periodInMinutes: 5 });
});

// =========================================================
// RECEPTION DE LA SESSION DEPUIS auth-bridge.js
// =========================================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {

    // --- Session capturée depuis mega-hub-seven.vercel.app ---
    if (request.action === 'megahub_session_captured') {
        const { session, twitchToken } = request;
        if (!session || !session.accessToken || !session.userId) {
            sendResponse({ success: false, error: 'Session invalide' });
            return;
        }

        const toStore = {
            appUrl:            APP_URL,
            userId:            session.userId,
            userEmail:         session.email,
            userMeta:          session.userMeta,
            accessToken:       session.accessToken,
            refreshToken:      session.refreshToken,
            expiresAt:         session.expiresAt,
            sessionCapturedAt: Date.now()
        };

        // On détermine si le token est pour Twitch ou Youtube via l'onglet actif
        chrome.storage.local.get(['twitchLinkTabId', 'youtubeLinkTabId'], (data) => {
            const isTwitch  = sender.tab && sender.tab.id === data.twitchLinkTabId;
            const isYoutube = sender.tab && sender.tab.id === data.youtubeLinkTabId;

            if (twitchToken || isTwitch) {
                toStore.twitchToken  = twitchToken || request.providerToken; // compatibility
                toStore.twitchLinked = true;
                fetchTwitchUserInfo(toStore.twitchToken);
                chrome.storage.local.remove('twitchLinkTabId');
            }
            if (isYoutube) {
                toStore.youtubeToken = request.providerToken || twitchToken;
                fetchYoutubeUserInfo(toStore.youtubeToken);
                chrome.storage.local.remove('youtubeLinkTabId');
            }

            chrome.storage.local.set(toStore, () => {
                console.log(`[MegaHub BG] Session mise à jour pour ${session.email}`);
                chrome.action.setBadgeText({ text: '✓' });
                chrome.action.setBadgeBackgroundColor({ color: '#10b981' });

                // Fermer l'onglet de login automatiquement si ouvert par l'extension
                chrome.storage.local.get('loginTabId', ({ loginTabId }) => {
                    if (loginTabId && sender.tab?.id !== loginTabId) {
                        chrome.tabs.remove(loginTabId).catch(() => { });
                    } else if (sender.tab?.id) {
                        chrome.storage.local.get('loginTabId', (data) => {
                            if (data.loginTabId === sender.tab.id) {
                                setTimeout(() => chrome.tabs.remove(sender.tab.id).catch(() => { }), 1500);
                            }
                        });
                    }
                    chrome.storage.local.remove('loginTabId');
                });

                sendResponse({ success: true });
            });
        });
        return true; // Async response
    }

    // --- Réception manuelle d'info YouTube ---
    if (request.action === 'getYoutubeInfo') {
        fetchYoutubeUserInfo(request.token);
        sendResponse({ success: true });
        return true;
    }

    // --- Connexion YouTube via Supabase (Google OAuth) ---
    if (request.action === 'connectYoutube') {
        const SUPABASE_URL = 'https://mveepfuvayqpwifixjuw.supabase.co';
        const APP_URL      = 'https://mega-hub-seven.vercel.app';
        const redirectTo   = `${APP_URL}/dashboard`;
        // SCOPE CHANGÉ : On demande l'autorisation d'ajouter aux playlists
        const authUrl      = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&scopes=${encodeURIComponent('https://www.googleapis.com/auth/youtube')}`;
        chrome.tabs.create({ url: authUrl }, (tab) => { chrome.storage.local.set({ youtubeLinkTabId: tab.id }); });
        sendResponse({ success: true, pending: true });
        return true;
    }

    // --- SIMULATION DE NOTIFICATION AVANC\u00c9E ---
    if (request.action === 'simulate_notif') {
        const { type, url } = request;
        const notifId = `sim_${Date.now()}`;
        chrome.storage.local.set({ [notifId]: url });

        let videoTitle = type === 'youtube' ? 'Nouvelle vid\u00e9o \ud83d\udd34' : 'Live en cours ! \ud83d\udfe3';
        let videoMsg   = `Cliquez pour regarder sur le navigateur.`;
        let thumbUrl   = 'assets/logo.jpg';
        let videoId    = null;

        try {
            if (type === 'youtube') {
                if (url.includes('youtu.be/')) {
                    videoId = url.split('/').pop().split(/[?#]/)[0];
                } else if (url.includes('youtube.com/')) {
                    const urlObj = new URL(url);
                    videoId = urlObj.searchParams.get('v');
                }
                
                if (videoId) {
                    thumbUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
                    chrome.notifications.create(notifId, {
                        type: 'image', iconUrl: 'assets/logo.jpg', title: videoTitle,
                        message: videoMsg, imageUrl: thumbUrl,
                        buttons: [{ title: 'Regarder maintenant' }, { title: '\u23f1\ufe0f Plus tard' }],
                        priority: 2
                    });
                } else {
                    // Fallback si pas de videoId trouvé
                    chrome.notifications.create(notifId, {
                        type: 'basic', iconUrl: 'assets/logo.jpg', title: videoTitle,
                        message: videoMsg, priority: 2
                    });
                }
            }

            if (type === 'twitch') {
                const streamer = url.split('/').pop().split(/[?#]/)[0] || 'Streamer';
                videoTitle = `${streamer} est en LIVE ! \ud83d\udfe3`;
                thumbUrl   = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${streamer.toLowerCase()}-640x360.jpg`;
                
                chrome.notifications.create(notifId, {
                    type: 'basic', iconUrl: 'assets/logo.jpg', title: videoTitle,
                    message: videoMsg, buttons: [{ title: 'Regarder le Live' }], priority: 2
                });
            }
        } catch (e) {
            console.error('[MegaHub BG] Erreur simulation URL:', e.message);
            // Notif de secours ultra basique
            chrome.notifications.create(notifId, {
                type: 'basic', iconUrl: 'assets/logo.jpg', title: 'Erreur URL',
                message: 'Le lien saisi n\'est pas valide.', priority: 1
            });
        }

        // --- ENVOI DANS LA PAGE WEB (Toast) ---
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, {
                    action: 'show_in_page_notif',
                    data: { platform: type, title: videoTitle, message: videoMsg, thumbUrl: thumbUrl, url: url }
                }).catch(() => { });
            }
        });

        sendResponse({ success: true });
        return;
    }

    // --- GESTION DES CLICS SUR BOUTONS ---
    chrome.notifications.onButtonClicked.addListener((id, btnIdx) => {
        if (!id.startsWith('sim_')) return;
        chrome.storage.local.get(id, (data) => {
            const url = data[id];
            if (url && btnIdx === 0) {
                chrome.tabs.create({ url: url });
                chrome.notifications.clear(id);
            }
        });
    });

    // Clic simple sur la notification
    chrome.notifications.onClicked.addListener((id) => {
        if (id.startsWith('sim_')) {
            chrome.storage.local.get(id, (data) => {
                if (data[id]) {
                    chrome.tabs.create({ url: data[id] });
                    chrome.notifications.clear(id);
                }
            });
        }
    });

    // --- Ouverture du login MegaHub ---
    if (request.action === 'openLogin') {
        const APP_URL = 'https://mega-hub-seven.vercel.app';
        chrome.tabs.create({ url: `${APP_URL}/login` }, (tab) => {
            chrome.storage.local.set({ loginTabId: tab.id });
            sendResponse({ success: true, tabId: tab.id });
        });
        return true;
    }

    // --- Réception token Twitch depuis auth-bridge (URL hash après OAuth Twitch) ---
    if (request.action === 'megahub_twitch_token') {
        const { twitchToken } = request;
        if (twitchToken) {
            chrome.storage.local.set({ twitchToken, twitchLinked: true }, () => {
                console.log('[MegaHub BG] ✅ Twitch provider_token reçu et stocké');
                fetchTwitchUserInfo(twitchToken);
                sendResponse({ success: true });
            });
            return true;
        }
        sendResponse({ success: false });
        return;
    }

// ... helpers pour récupérer les infos ...

function fetchTwitchUserInfo(token) {
    if (!token) return;
    const CLIENT_ID = '5gaav7h2i7g1q4ae9d2bwg8nne7es6';
    fetch('https://api.twitch.tv/helix/users', {
        headers: {
            'Authorization': `Bearer ${token}`,
            'Client-Id': CLIENT_ID
        }
    })
    .then(res => res.json())
    .then(data => {
        if (data && data.data && data.data[0]) {
            const user = data.data[0];
            chrome.storage.local.set({
                twitchUser: {
                    display_name: user.display_name,
                    profile_image_url: user.profile_image_url
                }
            });
        }
    })
    .catch(err => console.error('[MegaHub BG] Erreur Twitch API:', err));
}

function fetchYoutubeUserInfo(token) {
    if (!token) return;
    // API Google pour chopper les infos de la chaîne YouTube
    fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.json())
    .then(data => {
        if (data && data.items && data.items[0]) {
            const channel = data.items[0].snippet;
            chrome.storage.local.set({
                youtubeUser: {
                    display_name: channel.title,
                    profile_image_url: channel.thumbnails.default.url
                }
            });
            console.log(`[MegaHub BG] YouTube user capturé: ${channel.title}`);
        }
    })
    .catch(err => console.error('[MegaHub BG] Erreur YouTube API:', err));
}

    // --- Déconnexion ---
    if (request.action === 'logout') {
        chrome.storage.local.remove([
            'userId', 'userEmail', 'userMeta', 'accessToken',
            'refreshToken', 'expiresAt', 'sessionCapturedAt',
            'twitchToken', 'youtubeToken', 'lastTwitchStreams', 'lastYoutubeVideos'
        ], () => {
            chrome.action.setBadgeText({ text: '' });
            sendResponse({ success: true });
        });
        return true;
    }

    // --- Connexion Twitch via Supabase OAuth ---
    if (request.action === 'connectTwitch') {
        const SUPABASE_URL = 'https://mveepfuvayqpwifixjuw.supabase.co';
        const APP_URL      = 'https://mega-hub-seven.vercel.app';
        const redirectTo   = `${APP_URL}/dashboard`;
        const authUrl      = `${SUPABASE_URL}/auth/v1/authorize?provider=twitch&redirect_to=${encodeURIComponent(redirectTo)}&scopes=${encodeURIComponent('user:read:follows')}`;
        chrome.tabs.create({ url: authUrl }, (tab) => { chrome.storage.local.set({ twitchLinkTabId: tab.id }); });
        sendResponse({ success: true, pending: true });
        return true;
    }

    // --- Connexion YouTube via Supabase (Google OAuth) ---
    if (request.action === 'connectYoutube') {
        const SUPABASE_URL = 'https://mveepfuvayqpwifixjuw.supabase.co';
        const APP_URL      = 'https://mega-hub-seven.vercel.app';
        const redirectTo   = `${APP_URL}/dashboard`;
        const authUrl      = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&scopes=${encodeURIComponent('https://www.googleapis.com/auth/youtube.readonly')}`;
        chrome.tabs.create({ url: authUrl }, (tab) => { chrome.storage.local.set({ youtubeLinkTabId: tab.id }); });
        sendResponse({ success: true, pending: true });
        return true;
    }

});

// =========================================================
// POLLING NOTIFICATIONS (toutes les 5 minutes)
// =========================================================
chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'fetchNotifications') {
        fetchTwitchStreams();
        fetchYoutubeVideos();
    }
});

// =========================================================
// TWITCH — Streams en direct des chaînes suivies
// =========================================================
async function fetchTwitchStreams() {
    const { twitchToken } = await chrome.storage.local.get('twitchToken');
    if (!twitchToken) return;

    const TWITCH_CLIENT_ID = 'YOUR_TWITCH_CLIENT_ID'; // ← Remplacer

    try {
        const userRes = await fetch('https://api.twitch.tv/helix/users', {
            headers: {
                'Authorization': `Bearer ${twitchToken}`,
                'Client-Id': TWITCH_CLIENT_ID
            }
        });
        if (!userRes.ok) {
            if (userRes.status === 401) await chrome.storage.local.remove('twitchToken');
            return;
        }
        const userData = await userRes.json();
        const userId = userData.data[0]?.id;
        if (!userId) return;

        const streamsRes = await fetch(`https://api.twitch.tv/helix/streams/followed?user_id=${userId}`, {
            headers: {
                'Authorization': `Bearer ${twitchToken}`,
                'Client-Id': TWITCH_CLIENT_ID
            }
        });
        if (!streamsRes.ok) return;
        const streamsData = await streamsRes.json();

        const { lastTwitchStreams = [] } = await chrome.storage.local.get('lastTwitchStreams');
        const currentIds = [];

        for (const stream of streamsData.data) {
            currentIds.push(stream.id);
            if (!lastTwitchStreams.includes(stream.id)) {
                chrome.notifications.create(`twitch_${stream.id}`, {
                    type: 'basic',
                    iconUrl: 'assets/twitch-icon.png',
                    title: `🔴 ${stream.user_name} est en LIVE !`,
                    message: stream.title,
                    priority: 2,
                    buttons: [{ title: 'Regarder' }]
                });
            }
        }

        await chrome.storage.local.set({ lastTwitchStreams: currentIds });

    } catch (e) {
        console.error('[MegaHub BG] Twitch fetch error:', e);
    }
}

// =========================================================
// YOUTUBE — Nouvelles vidéos des abonnements
// =========================================================
async function fetchYoutubeVideos() {
    const { accessToken } = await chrome.storage.local.get('accessToken');
    // On réutilise le token MegaHub/Google si l'app utilise un provider Google
    // Sinon, youtubeToken si connecté séparément
    const { youtubeToken } = await chrome.storage.local.get('youtubeToken');
    const token = youtubeToken || accessToken;
    if (!token) return;

    try {
        const res = await fetch(
            'https://youtube.googleapis.com/youtube/v3/activities?part=snippet,contentDetails&mine=true&maxResults=15',
            { headers: { 'Authorization': `Bearer ${token}`, 'Accept': 'application/json' } }
        );
        if (!res.ok) return;

        const data = await res.json();
        const { lastYoutubeVideos = [] } = await chrome.storage.local.get('lastYoutubeVideos');
        const currentIds = [];

        for (const item of data.items || []) {
            const videoId = item.contentDetails?.upload?.videoId;
            if (!videoId) continue;
            currentIds.push(videoId);
            if (!lastYoutubeVideos.includes(videoId)) {
                chrome.notifications.create(`yt_${videoId}`, {
                    type: 'basic',
                    iconUrl: 'assets/youtube-icon.png',
                    title: `▶️ ${item.snippet.channelTitle}`,
                    message: item.snippet.title,
                    priority: 2
                });
            }
        }

        await chrome.storage.local.set({ lastYoutubeVideos: currentIds });

    } catch (e) {
        console.error('[MegaHub BG] YouTube fetch error:', e);
    }
}

// Clic sur une notification Twitch → ouvre le stream
chrome.notifications.onButtonClicked.addListener((notifId, btnIndex) => {
    if (notifId.startsWith('twitch_') && btnIndex === 0) {
        // On ne connaît pas le nom ici, ouvre la page suivis
        chrome.tabs.create({ url: 'https://www.twitch.tv/directory/following/live' });
    }
});
