'use client';

import { compassHeading, HEADING_NOTE, turnTo } from '@pinvi/domain';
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
const OFF: HeadingState = { on: false, problem: null };

let state: HeadingState | undefined;
const stateListeners = new Set<() => void>();
const angleListeners = new Set<(heading: number) => void>();
let running = false;
let resumed = false;
let silent: ReturnType<typeof setTimeout> | undefined;
let frame = 0;
let target: number | null = null;
let shown: number | null = null;

type OrientationSensor = { requestPermission?: () => Promise<string> } | undefined;
const sensor = () => window.DeviceOrientationEvent as unknown as OrientationSensor;

/** 센서를 쓸 권한. 묻지 않는 브라우저에서는 늘 있다. */
const ask = async () => {
  const answer = await sensor()
    ?.requestPermission?.()
    .catch(() => 'denied');
  return !answer || answer === 'granted';
};
function stored() {
  try {
    return window.localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

/** 권한을 묻는 브라우저에서는 켠 값이 남아 있어도 확인할 때까지(`resume`) 꺼진 것으로 본다. */
function current(): HeadingState {
  state ??= { on: stored() && !sensor()?.requestPermission, problem: null };
  return state;
}

/** 켠 값을 이어 쓴다. 누르지 않고 물으면 이미 허락한 브라우저만 답하고, iOS는 거절하므로 누를 때까지 꺼 둔다. */
async function resume() {
  if (resumed) return;
  resumed = true;
  if (!stored() || current().on || !(await ask()) || !stored()) return;
  update({ on: true });
  refresh();
}

function update(next: Partial<HeadingState>) {
  const before = current();
  const after = { ...before, ...next };
  if (after.on === before.on && after.problem === before.problem) return;
  state = after;
  stateListeners.forEach((notify) => notify());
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

/** 켠다. iOS는 누른 그 순간에만 권한을 물을 수 있다. 켜졌으면 true다. */
export async function turnOnHeading(): Promise<boolean> {
  if (current().on) return true;
  if (!(await ask())) {
    update({ on: false, problem: 'denied' });
    return false;
  }
  store(true);
  update({ on: true, problem: null });
  refresh();
  return true;
}

export function turnOffHeading() {
  store(false);
  update(OFF);
  refresh();
}

function subscribe(notify: () => void) {
  stateListeners.add(notify);
  void resume();
  return () => void stateListeners.delete(notify);
}

export function useHeadingState() {
  return useSyncExternalStore(subscribe, current, () => OFF);
}

export const HEADING_PROBLEM: Record<HeadingProblem, string> = {
  denied: '방향 센서 권한이 꺼져 있습니다. 브라우저 설정에서 허용해 주세요.',
  ...HEADING_NOTE,
};
