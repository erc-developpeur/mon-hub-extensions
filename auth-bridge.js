/**
 * auth-bridge.js — MegaHub Extension v3.1
 * INJECTÉ UNIQUEMENT sur https://mega-hub-seven.vercel.app/*
 *
 * L'app utilise @supabase/ssr (Next.js) → la session est stockée
 * dans un COOKIE nommé "sb-[project-ref]-auth-token" (pas localStorage).
 * La valeur est préfixée "base64-" puis du JSON base64-encodé.
 * Supabase peut aussi découper la valeur en "...-auth-token.0", "...-auth-token.1", etc.
 */

(function () {
    'use strict';

    var SENT_FLAG = '__mh_session_sent';

    // =========================================================
    // 1. Lecture et assemblage des cookies Supabase
    // =========================================================
    function getAllCookies() {
        var result = {};
        document.cookie.split(';').forEach(function (pair) {
            var idx = pair.indexOf('=');
            if (idx < 0) return;
            var key = pair.slice(0, idx).trim();
            var val = pair.slice(idx + 1).trim();
            result[key] = val;
        });
        return result;
    }

    function findSupabaseCookie(cookies) {
        // Chercher la clé principale "sb-*-auth-token"
        var mainKey = null;
        Object.keys(cookies).forEach(function (k) {
            if (/^sb-.+-auth-token$/.test(k)) {
                mainKey = k;
            }
        });
        if (!mainKey) return null;

        // Assembler les chunks si découpage (sb-*-auth-token.0, .1, ...)
        var assembled = '';
        var i = 0;
        while (cookies[mainKey + '.' + i] !== undefined) {
            assembled += decodeURIComponent(cookies[mainKey + '.' + i]);
            i++;
        }

        // Si pas de chunks, utiliser la valeur principale
        if (!assembled) {
            assembled = decodeURIComponent(cookies[mainKey]);
        }

        return assembled || null;
    }

    function parseSupabaseCookieValue(raw) {
        if (!raw) return null;
        try {
            var jsonStr = raw;
            // Supabase SSR préfixe "base64-" → décoder
            if (raw.startsWith('base64-')) {
                jsonStr = atob(raw.slice(7));
            }
            return JSON.parse(jsonStr);
        } catch (e) {
            console.warn('[MegaHub Bridge] Erreur de parsing cookie:', e);
            return null;
        }
    }

    function extractSession() {
        var cookies = getAllCookies();
        var raw     = findSupabaseCookie(cookies);
        if (!raw) return null;

        var parsed = parseSupabaseCookieValue(raw);
        if (!parsed) return null;

        // Structure Supabase SSR: { access_token, refresh_token, user, expires_at }
        // ou { session: { access_token, ... } } selon la version
        var session = parsed.session || parsed;

        if (!session.access_token) return null;

        return {
            accessToken:  session.access_token,
            refreshToken: session.refresh_token || null,
            userId:       session.user ? session.user.id : null,
            email:        session.user ? session.user.email : null,
            userMeta:     session.user ? (session.user.user_metadata || {}) : {},
            expiresAt:    session.expires_at || null
        };
    }

    // =========================================================
    // 2. Envoi de la session à l'extension
    // =========================================================
    function sendSession(session, twitchToken) {
        if (!session || !session.accessToken || !session.userId) return;

        console.log('[MegaHub Bridge] Session trouvée pour:', session.email);

        var payload = {
            action:  'megahub_session_captured',
            session: session
        };
        if (twitchToken) payload.twitchToken = twitchToken;

        chrome.runtime.sendMessage(payload, function (response) {
            if (chrome.runtime.lastError) return; // popup fermé, pas critique
            if (response && response.success) {
                console.log('[MegaHub Bridge] ✅ Session transmise au background');
            }
        });
    }

    // =========================================================
    // 3. Vérifier si Supabase a redirigé ici avec des tokens dans le hash
    //    Ça arrive quand redirect_to pointe vers mon-mega-hub.vercel.app (404)
    //    mais Chrome injecte quand même ce script et peut lire le hash de l'URL
    // =========================================================
    function parseHashTokens() {
        var hash = window.location.hash;
        if (!hash || hash.length < 2) return null;
        try {
            var params = new URLSearchParams(hash.slice(1)); // retire '#'
            var accessToken   = params.get('access_token');
            var providerToken = params.get('provider_token');
            var refreshToken  = params.get('refresh_token');
            var expiresIn     = params.get('expires_in');
            var tokenType     = params.get('token_type');

            if (!accessToken) return null;

            // Décoder le payload JWT pour extraire userId et email
            var userId = null;
            var email  = null;
            var meta   = {};
            try {
                var parts   = accessToken.split('.');
                var payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
                userId = payload.sub || null;
                email  = payload.email || null;
                meta   = payload.user_metadata || {};
            } catch (e) {}

            return {
                accessToken:   accessToken,
                providerToken: providerToken || null,
                refreshToken:  refreshToken  || null,
                userId:        userId,
                email:         email,
                userMeta:      meta
            };
        } catch (e) {
            return null;
        }
    }

    // =========================================================
    // 4. Vérification immédiate du hash (fonctionne sur pages 404)
    // =========================================================
    var hashData = parseHashTokens();
    if (hashData && hashData.accessToken && hashData.userId) {
        console.log('[MegaHub Bridge] ✅ Tokens trouvés dans URL hash pour:', hashData.email);

        // Envoyer la session complète extraite du hash
        chrome.runtime.sendMessage({
            action: 'megahub_session_captured',
            session: {
                accessToken:  hashData.accessToken,
                refreshToken: hashData.refreshToken,
                userId:       hashData.userId,
                email:        hashData.email,
                userMeta:     hashData.userMeta,
                expiresAt:    null
            },
            twitchToken: hashData.providerToken || null
        }, function (r) {
            if (chrome.runtime.lastError) return;
            console.log('[MegaHub Bridge] ✅ Session (hash) transmise au background');
        });

        // Aussi envoyer le twitchToken séparément pour plus de robustesse
        if (hashData.providerToken) {
            chrome.runtime.sendMessage({
                action:      'megahub_twitch_token',
                twitchToken: hashData.providerToken
            }, function (r) { if (chrome.runtime.lastError) return; });
        }

        // On arrête ici — pas besoin de polling si on a tout dans le hash
        return;
    }

    // =========================================================
    // 5. Polling cookie (connexion normale sur mega-hub-seven.vercel.app)
    // =========================================================
    var lastAccessToken = null;
    var pollCount       = 0;
    var maxPolls        = 240; // 2 minutes
    var pollTimer       = null;

    function poll() {
        pollCount++;
        var session = extractSession();

        if (session && session.accessToken !== lastAccessToken) {
            lastAccessToken = session.accessToken;
            sendSession(session, null);
        }

        if (pollCount >= maxPolls) {
            clearInterval(pollTimer);
        }
    }

    pollTimer = setInterval(poll, 500);
    console.log('[MegaHub Bridge] Surveillance active sur', window.location.hostname, '…');

})();
