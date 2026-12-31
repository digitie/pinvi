export declare function defaultRemember(mode: "google" | "password" | "pinvi-mobile"): boolean;
export declare function rememberPayload(remember: boolean): {
    remember_me: boolean;
};
/** 브라우저 전용. 네이티브는 플랫폼의 난수·SHA-256 구현을 사용한다. */
export declare function createWebProof(): Promise<{
    verifier: string;
    challenge: string;
}>;
export type WebMapClient = "fuel" | "ev" | "parking" | "forest";
export type MapSession = {
    authenticated: true;
    remember_me: boolean;
};
export type AndroidSession = MapSession & {
    token: string;
};
export interface AndroidGoogleBridge {
    signIn(clientId: string, nonce: string): Promise<string>;
    clear(): Promise<void>;
}
export declare function signInAndroidGoogle({ clientId, nonce, bridge }: {
    clientId: string;
    nonce: string;
    bridge: AndroidGoogleBridge | null;
}): Promise<string>;
type Transport = (url: string, init: RequestInit) => Promise<Pick<Response, "status" | "json">>;
type AndroidOptions = {
    origin: string;
    fetch: Transport;
};
interface MapAuthClient<T extends [] | [token: string], S extends MapSession> {
    start(challenge: string, remember: boolean): Promise<string>;
    exchange(code: string, verifier: string): Promise<S>;
    session(...args: T): Promise<MapSession | null>;
    logout(...args: T): Promise<void>;
}
interface AndroidMapAuthClient extends MapAuthClient<[token: string], AndroidSession> {
    nativeStart(remember: boolean): Promise<{
        client_id: string;
        nonce: string;
    }>;
    nativeExchange(idToken: string, nonce: string): Promise<AndroidSession>;
}
/** 웹은 같은 출처의 쿠키만, Android는 앱 설정에서 받은 HTTPS 출처와 Bearer만 사용한다. */
export declare function createMapAuthClient(client: WebMapClient, options?: {
    fetch?: Transport;
}): MapAuthClient<[], MapSession>;
export declare function createMapAuthClient(client: "fuel-android", options: AndroidOptions): AndroidMapAuthClient;
export {};
