'use client';

import { turnTo } from '@pinvi/domain';
import { useSyncExternalStore } from 'react';

/**
 * 휴대폰이 보는 방향. 켠 값만 기기에 남기고 방향은 저장하거나 보내지 않는다. 듣는 곳(`watchHeading`)이 있고 켜져 있고
 * 화면이 보일 때만 센서를 쓴다. 나침반은 자북을 가리키므로 쓰는 쪽에서 편각을 더해 진북으로 바꾼다.
 */
export type HeadingProblem = 'denied' | 'silent' | 'low';
export interface HeadingState {
  on: boolean;
  problem: HeadingProblem | null;
}
type CompassEvent = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};

const KEY = 'pinvi.map.heading.v1';
const EVENTS = ['deviceorientationabsolute', 'deviceorientation'] as const;
/** 센서가 있으면 바로 값이 온다. */
const SILENT_MS = 3000;
/** iOS가 알려 주는 오차(도). 이보다 크면 여덟 방향도 틀릴 수 있다. */
const LOW_ACCURACY = 25;
const RAD = Math.PI / 180;
const OFF: HeadingState = { on: false, problem: null };

let state: HeadingState | undefined;
const stateListeners = new Set<() => void>();
const angleListeners = new Set<(heading: number) => void>();
let running = false;
let silent: ReturnType<typeof setTimeout> | undefined;
let frame = 0;
let target: number | null = null;
let shown: number | null = null;

function current(): HeadingState {
  if (state) return state;
  try {
    state = { on: window.localStorage.getItem(KEY) === 'on', problem: null };
  } catch {
    state = OFF;
  }
  return state;
}

function update(next: Partial<HeadingState>) {
  const before = current();
  const after = { ...before, ...next };
  if (after.on === before.on && after.problem === before.problem) return;
  state = after;
  stateListeners.forEach((notify) => notify());
}

/**
 * 화면 위쪽과 뒷면이 향한 쪽을 합해 방위를 구한다. 눕혀 들면 화면 위쪽이, 세워 들면 뒷면(카메라 쪽)이 향한 쪽이 된다.
 * 각도는 W3C Device Orientation의 Z-X'-Y'' 순서이고 `turned`는 화면이 돌아간 각도다.
 */
export function compassHeading(alpha: number, beta: number, gamma: number, turned: number) {
  const [a, b, g, t] = [alpha * RAD, beta * RAD, gamma * RAD, turned * RAD];
  const right = [
    Math.cos(a) * Math.cos(g) - Math.sin(a) * Math.sin(b) * Math.sin(g),
    Math.sin(a) * Math.cos(g) + Math.cos(a) * Math.sin(b) * Math.sin(g),
  ] as const;
  const top = [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b)] as const;
  const back = [
    -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g),
    -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g),
  ] as const;
  const east = right[0] * Math.sin(t) + top[0] * Math.cos(t) + back[0];
  const north = right[1] * Math.sin(t) + top[1] * Math.cos(t) + back[1];
  return (Math.atan2(east, north) / RAD + 360) % 360;
}

function onOrientation(event: Event) {
  const { alpha, beta, gamma, absolute, webkitCompassHeading, webkitCompassAccuracy } =
    event as CompassEvent;
  const turned = window.screen.orientation?.angle ?? 0;
  let low = false;
  if (typeof webkitCompassHeading === 'number') {
    target = (webkitCompassHeading + turned + 360) % 360;
    const error = webkitCompassAccuracy ?? 0;
    low = error < 0 || error > LOW_ACCURACY;
  } else if (absolute && alpha != null) {
    target = compassHeading(alpha, beta ?? 0, gamma ?? 0, turned);
  } else return;
  clearTimeout(silent);
  update({ problem: low ? 'low' : null });
  frame ||= requestAnimationFrame(step);
}

/** 떨림을 줄여 따라간다. 움직임 줄이기를 켰으면 5° 넘게 돌았을 때만 한 번에 옮긴다. */
function step() {
  frame = 0;
  if (target == null) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const left = shown == null ? 0 : turnTo(shown, target);
  if (shown == null || (still && Math.abs(left) >= 5)) shown = target;
  else if (still || Math.abs(left) < 0.3) return;
  else {
    shown = (shown + left * 0.25 + 360) % 360;
    frame = requestAnimationFrame(step);
  }
  const heading = shown;
  angleListeners.forEach((notify) => notify(heading));
}

/** 켜짐, 듣는 곳, 보이는 화면에 맞춰 센서를 켜고 끈다. */
function refresh() {
  const wanted = current().on && angleListeners.size > 0 && !document.hidden;
  if (wanted === running) return;
  running = wanted;
  for (const name of EVENTS) {
    if (wanted) window.addEventListener(name, onOrientation);
    else window.removeEventListener(name, onOrientation);
  }
  clearTimeout(silent);
  if (wanted) {
    silent = setTimeout(() => update({ problem: 'silent' }), SILENT_MS);
    return;
  }
  cancelAnimationFrame(frame);
  frame = 0;
  target = null;
  shown = null;
  if (current().problem !== 'denied') update({ problem: null });
}

/** 방향(자북 기준)을 듣는다. 꺼져 있으면 켤 때까지 기다린다. 듣는 곳이 모두 없어지면 센서가 멈춘다. */
export function watchHeading(onHeading: (heading: number) => void) {
  if (angleListeners.size === 0) document.addEventListener('visibilitychange', refresh);
  angleListeners.add(onHeading);
  if (shown != null) onHeading(shown);
  refresh();
  return () => {
    angleListeners.delete(onHeading);
    if (angleListeners.size === 0) document.removeEventListener('visibilitychange', refresh);
    refresh();
  };
}

function store(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // 저장소를 막은 브라우저에서도 이 탭에서는 켜진 채로 둔다.
  }
}

/** 켜고 끈다. iOS는 누른 그 순간에만 권한을 물을 수 있다. 켜졌으면 true다. */
export async function toggleHeading(): Promise<boolean> {
  if (current().on) {
    store(false);
    update(OFF);
    refresh();
    return false;
  }
  const sensor = window.DeviceOrientationEvent as
    (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
  if (sensor?.requestPermission) {
    const answer = await sensor.requestPermission().catch(() => 'denied');
    if (answer !== 'granted') {
      update({ on: false, problem: 'denied' });
      return false;
    }
  }
  store(true);
  update({ on: true, problem: null });
  refresh();
  return true;
}

function subscribe(notify: () => void) {
  stateListeners.add(notify);
  return () => void stateListeners.delete(notify);
}

export function useHeadingState() {
  return useSyncExternalStore(subscribe, current, () => OFF);
}

export const HEADING_PROBLEM: Record<HeadingProblem, string> = {
  denied: '방향 센서 권한이 꺼져 있습니다. 브라우저 설정에서 허용해 주세요.',
  silent: '방향을 읽지 못했습니다. 껐다 켜도 같으면 방향 센서가 없는 기기입니다.',
  low: '방향이 정확하지 않습니다. 휴대폰을 8자로 움직여 주세요.',
};
