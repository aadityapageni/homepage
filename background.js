const ACTIVITY_KEY = "homepage-activity";
const ALARM_NAME = "homepage-activity-minute";
const IDLE_THRESHOLD_SECONDS = 60;
const MAX_RECOVERY_MS = 2 * 60 * 1000;

let workQueue = Promise.resolve();

function enqueue(work) {
  const result = workQueue.then(work);
  workQueue = result.catch((error) => {
    console.error("homepage activity tracking failed.", error);
  });
  return result;
}

function defaultActivity() {
  return { version: 1, days: {}, paused: false, lastTick: 0, activeHost: null };
}

async function readActivity() {
  const stored = await browser.storage.local.get(ACTIVITY_KEY);
  const value = stored[ACTIVITY_KEY];
  if (!value || typeof value !== "object" || !value.days || typeof value.days !== "object") {
    return defaultActivity();
  }
  return {
    version: 1,
    days: value.days,
    paused: value.paused === true,
    lastTick: Number.isFinite(value.lastTick) ? value.lastTick : 0,
    activeHost: typeof value.activeHost === "string" ? value.activeHost : null
  };
}

async function writeActivity(value) {
  await browser.storage.local.set({ [ACTIVITY_KEY]: value });
}

function dateKey(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function recordInterval(activity, host, start, end) {
  let cursor = start;
  while (cursor < end) {
    const date = new Date(cursor);
    const nextDay = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    const segmentEnd = Math.min(end, nextDay);
    const key = dateKey(cursor);
    activity.days[key] ??= {};
    activity.days[key][host] = (activity.days[key][host] || 0) + segmentEnd - cursor;
    cursor = segmentEnd;
  }
}

async function getActiveHost() {
  const [idleState, focusedWindow] = await Promise.all([
    browser.idle.queryState(IDLE_THRESHOLD_SECONDS),
    browser.windows.getLastFocused()
  ]);
  if (
    idleState !== "active" ||
    !focusedWindow ||
    focusedWindow.id === browser.windows.WINDOW_ID_NONE ||
    focusedWindow.focused === false ||
    focusedWindow.incognito
  ) {
    return null;
  }

  const [tab] = await browser.tabs.query({ active: true, windowId: focusedWindow.id });
  if (!tab || tab.incognito || typeof tab.url !== "string") return null;

  try {
    const url = new URL(tab.url);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function reconcile(resetElapsed = false) {
  const activity = await readActivity();
  const now = Date.now();
  if (resetElapsed) {
    activity.lastTick = now;
    activity.activeHost = null;
  } else if (activity.activeHost && activity.lastTick && !activity.paused) {
    const elapsed = Math.min(MAX_RECOVERY_MS, Math.max(0, now - activity.lastTick));
    if (elapsed > 0) recordInterval(activity, activity.activeHost, now - elapsed, now);
  }

  activity.lastTick = now;
  activity.activeHost = activity.paused ? null : await getActiveHost();
  await writeActivity(activity);
}

function scheduleReconcile(resetElapsed = false) {
  void enqueue(() => reconcile(resetElapsed));
}

browser.tabs.onActivated.addListener(() => scheduleReconcile());
browser.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === "complete") scheduleReconcile();
});
browser.tabs.onRemoved.addListener(() => scheduleReconcile());
browser.windows.onFocusChanged.addListener(() => scheduleReconcile());
browser.idle.onStateChanged.addListener(() => scheduleReconcile());
browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) scheduleReconcile();
});
browser.runtime.onStartup.addListener(() => {
  void browser.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  scheduleReconcile(true);
});
browser.runtime.onInstalled.addListener(() => {
  void browser.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  scheduleReconcile(true);
});
browser.runtime.onMessage.addListener((message) => {
  if (message?.type !== "homepage-activity-command") return undefined;
  return enqueue(async () => {
    const activity = await readActivity();
    const now = Date.now();
    if (activity.activeHost && activity.lastTick && !activity.paused) {
      const elapsed = Math.min(MAX_RECOVERY_MS, Math.max(0, now - activity.lastTick));
      if (elapsed > 0) recordInterval(activity, activity.activeHost, now - elapsed, now);
    }

    if (message.command === "pause") activity.paused = true;
    if (message.command === "resume") activity.paused = false;
    if (message.command === "clear") activity.days = {};
    activity.lastTick = now;
    activity.activeHost = activity.paused ? null : await getActiveHost();
    await writeActivity(activity);
    return { paused: activity.paused };
  });
});
