import type { Page } from './fixtures';
async function installControllableWebSocket(page: Page) {
  await page.addInitScript(() => {
    class ControlledWebSocket extends EventTarget {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;

      readonly url: string;
      readyState = ControlledWebSocket.CONNECTING;
      sent: string[] = [];

      constructor(url: string) {
        super();
        this.url = url;
        const win = window as unknown as { __tripWsSockets: ControlledWebSocket[] };
        win.__tripWsSockets.push(this);
        window.setTimeout(() => {
          if (this.readyState !== ControlledWebSocket.CONNECTING) return;
          this.readyState = ControlledWebSocket.OPEN;
          this.dispatchEvent(new Event('open'));
        }, 0);
      }

      send(data: string) {
        this.sent.push(String(data));
      }

      close() {
        if (this.readyState === ControlledWebSocket.CLOSED) return;
        this.readyState = ControlledWebSocket.CLOSED;
        this.dispatchEvent(
          new CloseEvent('close', { code: 1000, reason: 'manual', wasClean: true }),
        );
      }

      __serverMessage(event: unknown) {
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
      }

      __serverClose(code: number, reason: string) {
        if (this.readyState === ControlledWebSocket.CLOSED) return;
        this.readyState = ControlledWebSocket.CLOSED;
        this.dispatchEvent(new CloseEvent('close', { code, reason, wasClean: false }));
      }
    }

    const win = window as unknown as {
      WebSocket: typeof WebSocket;
      __tripWsSockets: ControlledWebSocket[];
    };
    win.__tripWsSockets = [];
    win.WebSocket = ControlledWebSocket as unknown as typeof WebSocket;
  });
}

async function waitForSocketCount(page: Page, count: number) {
  await page.waitForFunction((expected) => {
    const sockets = (window as unknown as { __tripWsSockets?: { readyState: number }[] })
      .__tripWsSockets;
    const all = sockets ?? [];
    return all.length >= expected && all[all.length - 1]?.readyState === WebSocket.OPEN;
  }, count);
}

async function sendServerEvent(page: Page, event: unknown, socketIndex = -1) {
  await page.evaluate(
    ({ event: payload, socketIndex: index }) => {
      const sockets = (
        window as unknown as { __tripWsSockets: { __serverMessage(event: unknown): void }[] }
      ).__tripWsSockets;
      const target = index < 0 ? sockets[sockets.length + index] : sockets[index];
      if (!target) throw new Error(`No fake WebSocket at index ${index}`);
      target.__serverMessage(payload);
    },
    { event, socketIndex },
  );
}

export { installControllableWebSocket, waitForSocketCount, sendServerEvent };
