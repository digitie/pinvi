// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
export function defaultRemember(mode) {
    return mode === "google";
}
export function rememberPayload(remember) {
    if (typeof remember !== "boolean")
        throw new TypeError("로그인 유지 설정 오류");
    return { remember_me: remember };
}
function base64url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
/** 브라우저 전용. 네이티브는 플랫폼의 난수·SHA-256 구현을 사용한다. */
export async function createWebProof() {
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    return { verifier, challenge: base64url(new Uint8Array(digest)) };
}
function googleError(code) {
    return Object.assign(new Error("Android Google 로그인 오류"), { code });
}
function nonBlank(value) {
    return typeof value === "string" && value.length > 0 && !/\s/.test(value);
}
// 세션 토큰과 크기 제한이 다르다. 서명과 클레임은 서버에서 검증한다.
function validIdToken(value) {
    return nonBlank(value) && value.length <= 8192;
}
export async function signInAndroidGoogle({ clientId, nonce, bridge }) {
    if (!bridge)
        throw googleError("UNAVAILABLE");
    if (!nonBlank(clientId) || !nonBlank(nonce))
        throw googleError("FAILED");
    let idToken;
    try {
        idToken = await bridge.signIn(clientId, nonce);
    }
    catch (error) {
        // 네이티브 예외의 메시지와 원본 응답은 호출자에게 전달하지 않는다.
        const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
        throw googleError(code === "CANCELLED" || code === "UNAVAILABLE" ? code : "FAILED");
    }
    if (!validIdToken(idToken))
        throw googleError("FAILED");
    return idToken;
}
const unsupportedStart = Symbol("native-start 404");
function invalid() {
    throw new Error("지도 로그인 응답 오류");
}
function parseSession(value) {
    if (!value || typeof value !== "object" || !("authenticated" in value) ||
        value.authenticated !== true || !("remember_me" in value) ||
        typeof value.remember_me !== "boolean")
        invalid();
    return { authenticated: true, remember_me: value.remember_me };
}
function validToken(value) {
    return typeof value === "string" && /^[A-Za-z0-9._~-]{1,1024}$/.test(value);
}
function parseAndroidSession(data) {
    const session = parseSession(data);
    if (!data || !("token" in data) || !validToken(data.token))
        invalid();
    const { token } = data;
    return { ...session, token };
}
function checkProof(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
        throw new Error("지도 로그인 증명 오류");
    }
}
function googleUrl(value) {
    if (!value || typeof value !== "object" || !("authorize_url" in value))
        invalid();
    const url = value.authorize_url;
    if (typeof url !== "string" || !url.startsWith("https://accounts.google.com/") ||
        /[\s\\#]/.test(url) || new URL(url).origin !== "https://accounts.google.com")
        invalid();
    return url;
}
export function createMapAuthClient(client, options) {
    const native = client === "fuel-android";
    const origin = options?.origin ?? "";
    if (native) {
        if (!origin.startsWith("https://") || new URL(origin).origin !== origin || !options?.fetch) {
            throw new Error("Android 인증 서버 설정 오류");
        }
    }
    else if (origin || !["fuel", "ev", "parking", "forest"].includes(client)) {
        throw new Error("웹 인증 서버 설정 오류");
    }
    const root = origin + "/map-auth/" + client + "/";
    const send = options?.fetch ?? fetch;
    async function request(action, body, token) {
        const bearer = native && (action === "session" || action === "logout");
        if (bearer && !validToken(token))
            throw new Error("Android 세션 오류");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), client === "forest" ? 15000 : 12000);
        try {
            const response = await send(root + action, {
                method: body ? "POST" : "GET",
                redirect: "error",
                signal: controller.signal,
                ...(native
                    ? { credentials: "omit" }
                    : { credentials: "same-origin", mode: "same-origin",
                        cache: "no-store", referrerPolicy: "no-referrer" }),
                headers: {
                    ...(native && { "Cache-Control": "no-store" }),
                    ...(body && { "Content-Type": "application/json" }),
                    ...(bearer && { Authorization: "Bearer " + token }),
                },
                body: body && JSON.stringify(body),
            });
            if (action === "native-start" && response.status === 404)
                throw unsupportedStart;
            if (response.status === 401 && (action === "session" || action === "logout"))
                return null;
            if (action === "logout")
                return response.status === 204 ? null : invalid();
            if (response.status !== 200)
                invalid();
            const data = await response.json();
            if (!data || typeof data !== "object")
                invalid();
            return data;
        }
        finally {
            clearTimeout(timer);
        }
    }
    const auth = {
        async start(challenge, remember) {
            checkProof(challenge);
            return googleUrl(await request("start", { code_challenge: challenge, ...rememberPayload(remember) }));
        },
        async exchange(code, verifier) {
            checkProof(code);
            checkProof(verifier);
            const data = await request("exchange", { code, code_verifier: verifier });
            return native ? parseAndroidSession(data) : parseSession(data);
        },
        async session(token) {
            const data = await request("session", undefined, token);
            return data === null ? null : parseSession(data);
        },
        async logout(token) {
            await request("logout", {}, token);
        },
    };
    if (!native)
        return auth;
    return {
        ...auth,
        async nativeStart(remember) {
            try {
                const data = await request("native-start", rememberPayload(remember));
                if (!data || !("client_id" in data) || !nonBlank(data.client_id) ||
                    !("nonce" in data) || !nonBlank(data.nonce))
                    invalid();
                return { client_id: data.client_id, nonce: data.nonce };
            }
            catch (error) {
                throw googleError(error === unsupportedStart ? "UNAVAILABLE" : "FAILED");
            }
        },
        async nativeExchange(idToken, nonce) {
            if (!validIdToken(idToken) || !nonBlank(nonce))
                throw googleError("FAILED");
            try {
                return parseAndroidSession(await request("native-exchange", { id_token: idToken, nonce }));
            }
            catch {
                throw googleError("FAILED");
            }
        },
    };
}
