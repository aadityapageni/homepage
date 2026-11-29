const STORAGE_KEY = "homepage-data";
const ACTIVITY_STORAGE_KEY = "homepage-activity";
const WEATHER_STORAGE_KEY = "homepage-weather";
const THEME_STORAGE_KEY = "homepage-theme";
const SCENERY_STORAGE_KEY = "homepage-scenery";
const THEME_OPTIONS = new Set([
  "original", "everforest", "catppuccin", "gruvbox", "nord", "tokyo-night", "matte-black"
]);
const APP_VERSION = 1;
const ACTIVITY_VERSION = 1;
const TRACKING_CATEGORIES = {
  Productivity: ["docs.google.com", "calendar.google.com", "mail.google.com", "notion.so", "github.com", "slack.com", "linear.app", "trello.com", "figma.com"],
  Learning: ["wikipedia.org", "coursera.org", "khanacademy.org", "stackoverflow.com", "developer.mozilla.org", "udemy.com"],
  Social: ["reddit.com", "x.com", "twitter.com", "instagram.com", "facebook.com", "tiktok.com", "discord.com"],
  Video: ["youtube.com", "netflix.com", "twitch.tv", "vimeo.com"],
  News: ["bbc.com", "theguardian.com", "nytimes.com", "cnn.com", "reuters.com"]
};
const DEFAULT_DATA = {
  version: APP_VERSION,
  boards: [{ id: "today", name: "Today", notes: [], tasks: [] }],
  activeBoardId: "today",
  focusSessions: 0
};

const browserStorage = globalThis.browser?.storage?.local;
const byId = (id) => document.getElementById(id);
let data;
let timerInterval = null;
let remainingSeconds = 25 * 60;
let selectedDuration = 25;
let activity = { version: ACTIVITY_VERSION, days: {}, paused: false, lastTick: 0, activeHost: null };
let weather = {
  enabled: false, autoLocation: false, city: "", location: "", temperatureC: "", feelsLikeC: "",
  windKmph: "", humidity: "", description: "", forecast: [], fetchedAt: 0
};
let weatherError = false;
let weatherRequestController = null;
let selectedTheme = "original";
let sceneryEnabled = false;
async function loadData() {
  let saved;
  if (browserStorage) {
    saved = (await browserStorage.get(STORAGE_KEY))[STORAGE_KEY];
  } else {
    const raw = localStorage.getItem(STORAGE_KEY);
    saved = raw ? JSON.parse(raw) : null;
  }

  if (!saved || !Array.isArray(saved.boards) || saved.boards.length === 0) {
    return structuredClone(DEFAULT_DATA);
  }

  const boards = saved.boards
    .filter((board) => board && typeof board.id === "string" && typeof board.name === "string")
    .map((board) => ({
      id: board.id,
      name: board.name,
      notes: Array.isArray(board.notes) ? board.notes.filter(isValidNote) : [],
      tasks: Array.isArray(board.tasks) ? board.tasks.filter(isValidTask) : []
    }));

  if (boards.length === 0) return structuredClone(DEFAULT_DATA);
  return {
    version: APP_VERSION,
    boards,
    activeBoardId: boards.some((board) => board.id === saved.activeBoardId) ? saved.activeBoardId : boards[0].id,
    focusSessions: Number.isInteger(saved.focusSessions) && saved.focusSessions >= 0 ? saved.focusSessions : 0
  };
}

function isValidNote(note) {
  return note && typeof note.id === "string" && typeof note.title === "string" &&
    typeof note.body === "string" && typeof note.updatedAt === "string";
}

function isValidTask(task) {
  return task && typeof task.id === "string" && typeof task.text === "string" &&
    typeof task.done === "boolean";
}

function validActivityHost(host) {
  return typeof host === "string" && host.length <= 253 &&
    /^[a-z0-9.:[\]-]+$/i.test(host) && !host.startsWith(".") && !host.endsWith(".");
}

function normalizeActivity(value) {
  const days = {};
  if (value?.days && typeof value.days === "object" && !Array.isArray(value.days)) {
    for (const [date, sites] of Object.entries(value.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !sites || typeof sites !== "object" || Array.isArray(sites)) continue;
      const cleanSites = {};
      for (const [host, duration] of Object.entries(sites)) {
        if (validActivityHost(host) && Number.isFinite(duration) && duration > 0) cleanSites[host] = duration;
      }
      if (Object.keys(cleanSites).length) days[date] = cleanSites;
    }
  }
  return {
    version: ACTIVITY_VERSION,
    days,
    paused: value?.paused === true,
    lastTick: Number.isFinite(value?.lastTick) ? value.lastTick : 0,
    activeHost: validActivityHost(value?.activeHost) ? value.activeHost : null
  };
}

async function loadActivity() {
  let saved;
  if (browserStorage) {
    saved = (await browserStorage.get(ACTIVITY_STORAGE_KEY))[ACTIVITY_STORAGE_KEY];
  } else {
    const raw = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    saved = raw ? JSON.parse(raw) : null;
  }
  return normalizeActivity(saved);
}

async function saveActivity(value) {
  const normalized = normalizeActivity(value);
  if (browserStorage) {
    await browserStorage.set({ [ACTIVITY_STORAGE_KEY]: normalized });
  } else {
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(normalized));
  }
  activity = normalized;
}

async function loadWeather() {
  let saved;
  if (browserStorage) {
    saved = (await browserStorage.get(WEATHER_STORAGE_KEY))[WEATHER_STORAGE_KEY];
  } else {
    const raw = localStorage.getItem(WEATHER_STORAGE_KEY);
    saved = raw ? JSON.parse(raw) : null;
  }
  return {
    enabled: saved?.enabled === true,
    autoLocation: saved?.autoLocation === true,
    city: typeof saved?.city === "string" ? saved.city.slice(0, 60) : "",
    location: typeof saved?.location === "string" ? saved.location : "",
    latitude: typeof saved?.latitude === "number" && saved.latitude >= -90 && saved.latitude <= 90
      ? saved.latitude
      : null,
    temperatureC: typeof saved?.temperatureC === "string" ? saved.temperatureC : "",
    feelsLikeC: typeof saved?.feelsLikeC === "string" ? saved.feelsLikeC : "",
    windKmph: typeof saved?.windKmph === "string" ? saved.windKmph : "",
    humidity: typeof saved?.humidity === "string" ? saved.humidity : "",
    description: typeof saved?.description === "string" ? saved.description : "",
    forecast: Array.isArray(saved?.forecast) ? saved.forecast
      .filter((day) => day && typeof day.date === "string")
      .slice(0, 3)
      .map((day) => ({
        date: day.date,
        high: typeof day.high === "string" ? day.high : "—",
        low: typeof day.low === "string" ? day.low : "—",
        description: typeof day.description === "string" ? day.description : ""
      })) : [],
    fetchedAt: Number.isFinite(saved?.fetchedAt) ? saved.fetchedAt : 0
  };
}

async function loadScenery() {
  let saved;
  if (browserStorage) {
    saved = (await browserStorage.get(SCENERY_STORAGE_KEY))[SCENERY_STORAGE_KEY];
  } else {
    saved = localStorage.getItem(SCENERY_STORAGE_KEY) === "true";
  }
  return saved === true;
}

async function saveScenery(enabled) {
  if (browserStorage) {
    await browserStorage.set({ [SCENERY_STORAGE_KEY]: enabled });
  } else {
    localStorage.setItem(SCENERY_STORAGE_KEY, String(enabled));
  }
  sceneryEnabled = enabled;
  renderScenery();
}

function renderScenery() {
  const root = document.documentElement;
  root.dataset.scenery = String(sceneryEnabled);
  if (!sceneryEnabled) {
    delete root.dataset.time;
    delete root.dataset.season;
    delete root.dataset.rain;
    delete root.dataset.backgroundOnly;
    byId("scenery-only").checked = false;
    const landscape = document.getElementById("scene-landscape");
    if (landscape) {
      landscape.removeAttribute("src");
      delete landscape.dataset.frame;
    }
    return;
  }

  const now = new Date();
  const hour = now.getHours();
  root.dataset.time = hour >= 5 && hour < 8 ? "sunrise"
    : hour >= 8 && hour < 17 ? "day"
      : hour >= 17 && hour < 20 ? "sunset"
        : "night";

  const southernHemisphere = typeof weather.latitude === "number" && weather.latitude < 0;
  const month = (now.getMonth() + (southernHemisphere ? 6 : 0)) % 12;
  root.dataset.season = month >= 2 && month <= 4 ? "spring"
    : month >= 5 && month <= 7 ? "summer"
      : month >= 8 && month <= 10 ? "autumn"
        : "winter";
  root.dataset.rain = String(root.dataset.season === "summer" && hour >= 15 && hour < 17);
  const landscape = document.getElementById("scene-landscape");
  const frame = `${root.dataset.season}-${String(hour).padStart(2, "0")}`;
  if (landscape && landscape.dataset.frame !== frame) {
    landscape.src = `assets/hourly/landscape-${frame}.webp`;
    landscape.dataset.frame = frame;
  }
  const starfield = document.getElementById("scene-starfield");
  if (starfield && !starfield.children.length) {
    for (let index = 0; index < 160; index++) {
      const star = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      star.setAttribute("cx", String((index * 137.508 + 27) % 1600));
      star.setAttribute("cy", String((index * 83.173 + 19) % 250));
      star.setAttribute("r", String(0.5 + (index % 5) * 0.18));
      star.setAttribute("opacity", String(0.35 + (index % 7) * 0.08));
      starfield.append(star);
    }
  }
}

async function loadTheme() {
  let saved;
  if (browserStorage) {
    saved = (await browserStorage.get(THEME_STORAGE_KEY))[THEME_STORAGE_KEY];
  } else {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  }
  const theme = THEME_OPTIONS.has(saved) ? saved : "original";
  applyTheme(theme);
  return theme;
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

async function saveTheme(theme) {
  if (!THEME_OPTIONS.has(theme)) throw new TypeError("Unknown homepage theme.");
  if (browserStorage) {
    await browserStorage.set({ [THEME_STORAGE_KEY]: theme });
  } else {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }
}

function showTopSitesMessage(message, isError = false) {
  const container = byId("top-sites");
  container.replaceChildren();
  const status = document.createElement("p");
  status.className = `top-sites-message${isError ? " error" : ""}`;
  status.setAttribute("role", "status");
  status.textContent = message;
  container.append(status);
}

function renderTopSites(sites) {
  const container = byId("top-sites");
  container.replaceChildren();
  const topSites = (Array.isArray(sites) ? sites : []).flatMap((site) => {
    try {
      const url = new URL(site.url);
      return ["http:", "https:"].includes(url.protocol) ? [{ site, url }] : [];
    } catch {
      return [];
    }
  }).slice(0, 6);

  if (!topSites.length) {
    showTopSitesMessage("Your Firefox top sites will appear here.");
    return;
  }

  for (const { site, url } of topSites) {
    const link = document.createElement("a");
    link.className = "top-site";
    link.href = url.href;
    const hostname = url.hostname.replace(/^www\./, "");
    link.title = hostname;
    const icon = document.createElement("span");
    icon.className = "top-site-icon";
    icon.setAttribute("aria-hidden", "true");
    if (typeof site.favicon === "string" && site.favicon.startsWith("data:image/")) {
      const image = document.createElement("img");
      image.src = site.favicon;
      image.alt = "";
      image.addEventListener("error", () => {
        image.remove();
        icon.textContent = url.hostname.replace(/^www\./, "").slice(0, 1).toUpperCase();
      }, { once: true });
      icon.append(image);
    } else {
      icon.textContent = url.hostname.replace(/^www\./, "").slice(0, 1).toUpperCase();
    }
    const name = document.createElement("span");
    name.className = "top-site-name";
    name.textContent = hostname;
    link.append(icon, name);
    container.append(link);
  }
}

async function loadTopSites() {
  if (typeof globalThis.browser?.topSites?.get !== "function") {
    showTopSitesMessage("Firefox top sites are available when this extension is installed in Firefox.", true);
    return;
  }
  try {
    const sites = await browser.topSites.get({ includeFavicon: true });
    renderTopSites(sites);
  } catch (error) {
    console.error("Could not load Firefox top sites.", error);
    showTopSitesMessage("Firefox top sites could not be loaded.", true);
  }
}

async function saveWeather() {
  if (browserStorage) {
    await browserStorage.set({ [WEATHER_STORAGE_KEY]: weather });
  } else {
    localStorage.setItem(WEATHER_STORAGE_KEY, JSON.stringify(weather));
  }
}

async function saveSettingsTheme(theme) {
  await saveTheme(theme);
  selectedTheme = theme;
  applyTheme(theme);
}

async function saveData() {
  if (browserStorage) {
    await browserStorage.set({ [STORAGE_KEY]: data });
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }
}

function activeBoard() {
  return data.boards.find((board) => board.id === data.activeBoardId);
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function setStatus(message, isError = false) {
  const status = byId("status-message");
  status.textContent = message;
  status.classList.toggle("error", isError);
  if (message) {
    window.clearTimeout(setStatus.timeout);
    setStatus.timeout = window.setTimeout(() => { status.textContent = ""; }, 3500);
  }
}

function renderWeather() {
  const summary = byId("weather-summary");
  const temperature = byId("weather-temperature");
  const pill = byId("weather-pill");
  if (!weather.enabled) {
    pill.hidden = true;
    pill.classList.remove("has-weather");
    closeWeatherPopover();
    return;
  }
  pill.hidden = false;
  if (!weather.autoLocation && !weather.city) {
    summary.textContent = "Set city";
    temperature.textContent = "";
    pill.classList.remove("has-weather");
    pill.setAttribute("aria-label", "Set weather location");
    renderWeatherDetails();
    return;
  }

  const displayLocation = weather.autoLocation ? weather.location || "Your location" : weather.city;
  const description = weather.description || (weatherError ? "Unavailable" : "");
  summary.textContent = description ? `${displayLocation} · ${description}` : displayLocation;
  temperature.textContent = weather.temperatureC ? `${weather.temperatureC}°C` : "";
  pill.classList.add("has-weather");
  pill.setAttribute(
    "aria-label",
    weather.temperatureC && weather.description
      ? `Weather in ${displayLocation}: ${weather.description}, ${weather.temperatureC} degrees Celsius. Show details`
      : `Weather for ${displayLocation}${weatherError ? " is unavailable" : ""}. Show details`
  );
  pill.title = weatherError
    ? `Show weather details for ${displayLocation}; the forecast could not be refreshed`
    : `Show weather details for ${displayLocation}`;
  renderWeatherDetails();
}

function renderWeatherDetails() {
  byId("weather-location").textContent = weather.location || weather.city ||
    (weather.autoLocation ? "Finding your location…" : "Set a city in Settings");
  byId("weather-detail-temperature").textContent = weather.temperatureC || "—";
  byId("weather-condition").textContent = weather.description || (weatherError ? "Weather unavailable" : "Loading forecast…");
  byId("weather-feels-like").textContent = weather.feelsLikeC || "—";
  byId("weather-wind").textContent = weather.windKmph || "—";
  byId("weather-humidity").textContent = weather.humidity || "—";
  renderWeatherIcon(byId("weather-current-icon"), weather.description);

  const forecast = byId("weather-forecast");
  forecast.replaceChildren();
  for (const day of weather.forecast.slice(0, 3)) {
    const item = document.createElement("div");
    item.className = "weather-forecast-day";
    const name = document.createElement("span");
    name.className = "weather-forecast-name";
    const date = new Date(`${day.date}T12:00:00`);
    name.textContent = Number.isNaN(date.getTime())
      ? day.date
      : new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(date);
    const icon = document.createElement("span");
    icon.className = "weather-icon weather-icon-small";
    icon.setAttribute("aria-hidden", "true");
    renderWeatherIcon(icon, day.description);
    const temperatures = document.createElement("span");
    temperatures.className = "weather-forecast-temperatures";
    const high = document.createElement("strong");
    high.textContent = `${day.high}°`;
    const low = document.createElement("span");
    low.textContent = `${day.low}°`;
    temperatures.append(high, low);
    item.append(name, icon, temperatures);
    forecast.append(item);
  }
  byId("weather-popover-status").textContent = weatherError
    ? "Forecast unavailable. Check your connection."
    : weather.fetchedAt ? "" : "Loading forecast…";
}

function renderWeatherIcon(container, description) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const text = description.toLowerCase();
  const paths = text.includes("sun") || text.includes("clear")
    ? ["M24 7v4", "M24 37v4", "M7 24h4", "M37 24h4", "M12 12l3 3", "M33 33l3 3", "M36 12l-3 3", "M12 36l3-3", "M31 24a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z"]
    : ["M10 33h26a8 8 0 0 0 .5-16A12 12 0 0 0 14 19a7 7 0 0 0-4 14Z"];
  for (const pathData of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathData);
    svg.append(path);
  }
  if (/rain|drizzle|shower/.test(text)) {
    const rain = document.createElementNS("http://www.w3.org/2000/svg", "path");
    rain.setAttribute("d", "m17 37-2 4m11-4-2 4m11-4-2 4");
    svg.append(rain);
  }
  container.replaceChildren(svg);
}

function closeWeatherPopover() {
  const popover = byId("weather-popover");
  popover.hidden = true;
  byId("weather-pill").setAttribute("aria-expanded", "false");
}

function toggleWeatherPopover() {
  if (!weather.enabled || (!weather.autoLocation && !weather.city)) {
    openSettingsDialog();
    return;
  }
  const popover = byId("weather-popover");
  const open = popover.hidden;
  popover.hidden = !open;
  byId("weather-pill").setAttribute("aria-expanded", String(open));
  if (open && !weather.fetchedAt) void updateWeather();
}

function openSettingsDialog() {
  closeWeatherPopover();
  byId("theme-options").querySelectorAll('input[name="theme"]').forEach((input) => {
    input.checked = input.value === selectedTheme;
  });
  const enabled = byId("weather-enabled");
  const autoLocation = byId("weather-auto-location");
  const city = byId("weather-city-input");
  enabled.checked = weather.enabled;
  autoLocation.checked = weather.autoLocation;
  city.value = weather.city;
  byId("scenery-enabled").checked = sceneryEnabled;
  updateWeatherSettingFields();
  byId("settings-message").textContent = "";
  byId("settings-dialog").showModal();
  enabled.focus();
}

function updateWeatherSettingFields() {
  const enabled = byId("weather-enabled").checked;
  const autoLocation = byId("weather-auto-location");
  const city = byId("weather-city-input");
  autoLocation.disabled = !enabled;
  city.disabled = !enabled || autoLocation.checked;
  city.required = enabled && !autoLocation.checked;
}

async function saveSettings(event) {
  event.preventDefault();
  const theme = byId("theme-options").querySelector('input[name="theme"]:checked')?.value ?? selectedTheme;
  const enabled = byId("weather-enabled").checked;
  const autoLocation = byId("weather-auto-location").checked;
  const city = byId("weather-city-input").value.trim().slice(0, 60);
  const scenery = byId("scenery-enabled").checked;
  const message = byId("settings-message");
  message.textContent = "";
  if (enabled && !autoLocation && !city) {
    byId("weather-city-input").focus();
    return;
  }

  const locationChanged = enabled &&
    (city !== weather.city || autoLocation !== weather.autoLocation);
  const weatherSettingsChanged = enabled && (!weather.enabled || locationChanged);

  try {
    if (weatherSettingsChanged && globalThis.browser?.permissions?.request) {
      const granted = await browser.permissions.request({ origins: ["https://wttr.in/*"] });
      if (!granted) {
        message.textContent = "Weather stays off until wttr.in access is allowed.";
        return;
      }
    }

    await saveSettingsTheme(theme);
    weather.enabled = enabled;
    weather.autoLocation = autoLocation;
    weather.city = city;
    if (locationChanged) {
      weather.location = "";
      weather.latitude = null;
      weather.temperatureC = "";
      weather.feelsLikeC = "";
      weather.windKmph = "";
      weather.humidity = "";
      weather.description = "";
      weather.forecast = [];
      weather.fetchedAt = 0;
      weatherError = false;
    }
    if (!enabled) {
      weatherRequestController?.abort();
      weatherError = false;
    }
    await saveWeather();
    await saveScenery(scenery);
    renderWeather();
    byId("settings-dialog").close();

    if (weatherSettingsChanged) {
      await updateWeather();
    } else if (globalThis.browser?.permissions?.contains && globalThis.browser?.permissions?.remove) {
      const hasPermission = await browser.permissions.contains({ origins: ["https://wttr.in/*"] });
      if (hasPermission) await browser.permissions.remove({ origins: ["https://wttr.in/*"] });
    }
  } catch (error) {
    console.error("Could not save homepage settings.", error);
    if (byId("settings-dialog").open) {
      message.textContent = "Settings could not be saved. Try again.";
    } else {
      setStatus("Weather is off, but wttr.in access could not be removed.", true);
    }
  }
}

async function updateWeather(force = false) {
  if (!weather.enabled || (!weather.autoLocation && !weather.city) ||
      (!force && weather.temperatureC && Date.now() - weather.fetchedAt < 30 * 60 * 1000)) return;
  const city = weather.city;
  const autoLocation = weather.autoLocation;
  weatherRequestController?.abort();
  const controller = new AbortController();
  weatherRequestController = controller;
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    byId("weather-popover-status").textContent = weather.fetchedAt ? "Updating forecast…" : "Loading forecast…";
    const url = autoLocation
      ? "https://wttr.in/?format=j1&lang=en"
      : `https://wttr.in/${encodeURIComponent(city)}?format=j1&lang=en`;
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!response.ok) throw new Error(`wttr.in returned HTTP ${response.status}.`);
    const result = await response.json();
    const current = result.current_condition?.[0];
    const temperatureC = current?.temp_C;
    const description = current?.weatherDesc?.[0]?.value;
    if (typeof temperatureC !== "string" || typeof description !== "string") {
      throw new Error("wttr.in returned an unexpected weather response.");
    }

    if (!weather.enabled || weather.city !== city || weather.autoLocation !== autoLocation) return;
    const forecast = Array.isArray(result.weather) ? result.weather.slice(0, 3).map((day) => {
      const hourly = Array.isArray(day.hourly) ? day.hourly : [];
      const midday = hourly.find((hour) => hour.time === "1200") || hourly[0];
      return {
        date: typeof day.date === "string" ? day.date : "",
        high: typeof day.maxtempC === "string" ? day.maxtempC : "—",
        low: typeof day.mintempC === "string" ? day.mintempC : "—",
        description: typeof midday?.weatherDesc?.[0]?.value === "string" ? midday.weatherDesc[0].value : ""
      };
    }) : [];
    const location = result.nearest_area?.[0]?.areaName?.[0]?.value;
    const latitude = Number(result.nearest_area?.[0]?.latitude);
    weather.location = typeof location === "string"
      ? location
      : autoLocation ? "Your location" : city;
    weather.latitude = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 ? latitude : null;
    weather.temperatureC = temperatureC;
    weather.description = description;
    weather.feelsLikeC = typeof current?.FeelsLikeC === "string" ? current.FeelsLikeC : "";
    weather.windKmph = typeof current?.windspeedKmph === "string" ? current.windspeedKmph : "";
    weather.humidity = typeof current?.humidity === "string" ? current.humidity : "";
    weather.forecast = forecast;
    weather.fetchedAt = Date.now();
    weatherError = false;
    await saveWeather();
    renderScenery();
    renderWeather();
  } catch (error) {
    if (controller.signal.aborted) return;
    console.error("Could not load weather from wttr.in.", error);
    weatherError = true;
    renderWeather();
    setStatus("Weather couldn't load. Check your connection or location settings.", true);
  } finally {
    window.clearTimeout(timeout);
    if (weatherRequestController === controller) weatherRequestController = null;
  }
}

function updateClock() {
  byId("clock").textContent = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

function renderNotes() {
  const list = byId("notes-list");
  list.replaceChildren();
  const board = activeBoard();
  if (board.notes.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Nothing written down yet. Start with a small thought.";
    list.append(empty);
    return;
  }

  for (const note of [...board.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const card = document.createElement("article");
    card.className = "note-card";
    const title = document.createElement("input");
    title.className = "note-title";
    title.type = "text";
    title.maxLength = 100;
    title.placeholder = "Untitled note";
    title.value = note.title;
    title.setAttribute("aria-label", "Note title");
    const body = document.createElement("textarea");
    body.className = "note-body";
    body.maxLength = 10000;
    body.placeholder = "Write something…";
    body.value = note.body;
    body.setAttribute("aria-label", "Note text");
    const meta = document.createElement("div");
    meta.className = "note-meta";
    const date = document.createElement("span");
    date.textContent = `EDITED ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(note.updatedAt)).toUpperCase()}`;
    const saved = document.createElement("span");
    saved.textContent = "saved locally";
    meta.append(date, saved);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "note-delete";
    remove.setAttribute("aria-label", "Delete note");
    remove.title = "Delete note";
    remove.textContent = "×";
    remove.addEventListener("click", async () => {
      board.notes = board.notes.filter((item) => item.id !== note.id);
      await persistAndRender();
    });
    const update = async () => {
      note.title = title.value;
      note.body = body.value;
      note.updatedAt = new Date().toISOString();
      date.textContent = `EDITED ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(note.updatedAt)).toUpperCase()}`;
      await persist();
    };
    title.addEventListener("input", update);
    body.addEventListener("input", update);
    card.append(title, body, meta, remove);
    list.append(card);
  }
}

function renderTasks() {
  const board = activeBoard();
  const list = byId("task-list");
  list.replaceChildren();
  const doneCount = board.tasks.filter((task) => task.done).length;
  byId("task-count").textContent = board.tasks.length
    ? `${doneCount} of ${board.tasks.length} complete`
    : "Make room for what matters.";
  for (const task of board.tasks) {
    const item = document.createElement("li");
    item.className = `task-item${task.done ? " done" : ""}`;
    const check = document.createElement("input");
    check.className = "task-check";
    check.type = "checkbox";
    check.checked = task.done;
    check.setAttribute("aria-label", `Mark "${task.text}" ${task.done ? "not done" : "done"}`);
    check.addEventListener("change", async () => {
      task.done = check.checked;
      await persistAndRender();
    });
    const text = document.createElement("span");
    text.className = "task-text";
    text.textContent = task.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "task-delete";
    remove.setAttribute("aria-label", `Delete task: ${task.text}`);
    remove.textContent = "×";
    remove.addEventListener("click", async () => {
      board.tasks = board.tasks.filter((item) => item.id !== task.id);
      await persistAndRender();
    });
    item.append(check, text, remove);
    list.append(item);
  }
}

function renderBoard() {
  renderNotes();
  renderTasks();
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function recentDateKeys(count) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Array.from({ length: count }, (_value, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (count - index - 1));
    return date;
  });
}

function formatTrackedTime(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  if (seconds === 0) return "0m";
  if (seconds < 60) return "<1m";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return hours ? `${hours}h ${remainingMinutes}m` : `${minutes}m`;
}

function categoryForHost(host) {
  for (const [category, roots] of Object.entries(TRACKING_CATEGORIES)) {
    if (roots.some((root) => host === root || host.endsWith(`.${root}`))) return category;
  }
  return "Other";
}

function summarizeActivity(period) {
  const dates = period === "today" ? [recentDateKeys(1)[0]] : recentDateKeys(7);
  const sites = new Map();
  for (const date of dates) {
    for (const [host, milliseconds] of Object.entries(activity.days[dateKey(date)] || {})) {
      sites.set(host, (sites.get(host) || 0) + milliseconds);
    }
  }
  return { dates, sites };
}

function renderActivityChart() {
  const chart = byId("activity-chart");
  chart.replaceChildren();
  const days = recentDateKeys(7).map((date) => {
    const total = Object.values(activity.days[dateKey(date)] || {}).reduce((sum, duration) => sum + duration, 0);
    return { date, total };
  });
  const max = Math.max(...days.map((day) => day.total), 0);
  for (const { date, total } of days) {
    const row = document.createElement("div");
    row.className = `chart-row${dateKey(date) === dateKey(new Date()) ? " today" : ""}`;
    row.setAttribute("aria-label", `${new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(date)}: ${formatTrackedTime(total)}`);
    const dayLabel = document.createElement("span");
    dayLabel.className = "chart-day";
    dayLabel.textContent = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date);
    const track = document.createElement("div");
    track.className = "chart-track";
    const bar = document.createElement("div");
    bar.className = "chart-bar";
    bar.style.width = max > 0 && total > 0 ? `${Math.max(3, (total / max) * 100)}%` : "0%";
    track.append(bar);
    const time = document.createElement("span");
    time.className = "chart-time";
    time.textContent = formatTrackedTime(total);
    row.append(dayLabel, track, time);
    chart.append(row);
  }
}

function renderHomeActivity(sites) {
  const list = byId("home-tracker-sites");
  list.replaceChildren();
  if (sites.length === 0) {
    const empty = document.createElement("p");
    empty.className = "home-tracker-empty";
    empty.textContent = activity.paused ? "Tracking is paused." : "Your website activity will appear here.";
    list.append(empty);
    return;
  }

  const maxDuration = sites[0][1];
  for (const [host, duration] of sites.slice(0, 3)) {
    const row = document.createElement("div");
    row.className = "site-row home-site-row";
    const info = document.createElement("div");
    info.className = "site-info";
    const favicon = document.createElement("span");
    favicon.className = "site-favicon";
    favicon.setAttribute("aria-hidden", "true");
    favicon.textContent = host.charAt(0);
    const name = document.createElement("span");
    name.className = "site-name";
    name.textContent = host;
    info.append(favicon, name);
    const time = document.createElement("span");
    time.className = "site-duration";
    time.textContent = formatTrackedTime(duration);
    const meter = document.createElement("div");
    meter.className = "site-meter";
    meter.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.style.width = `${Math.max(3, (duration / maxDuration) * 100)}%`;
    meter.append(fill);
    row.append(info, time, meter);
    list.append(row);
  }
}

function renderActivity() {
  if (!byId("activity-total")) return;
  const period = byId("activity-period").value;
  const { sites } = summarizeActivity(period);
  const sortedSites = [...sites.entries()].sort((a, b) => b[1] - a[1]);
  const total = sortedSites.reduce((sum, [_host, duration]) => sum + duration, 0);
  byId("activity-total").textContent = formatTrackedTime(total);
  byId("activity-total-caption").textContent = period === "today" ? "Today, across active tabs" : "Across the last 7 days";
  byId("activity-site-count").textContent = sortedSites.length;
  byId("activity-top-site").textContent = sortedSites[0]?.[0] || "—";
  byId("activity-top-time").textContent = sortedSites[0] ? formatTrackedTime(sortedSites[0][1]) : "No activity yet";
  byId("site-list-caption").textContent = period === "today" ? "Today, by website." : "Last 7 days, by website.";
  const todaySites = [...summarizeActivity("today").sites.entries()].sort((a, b) => b[1] - a[1]);
  const todayTotal = todaySites.reduce((sum, [_host, duration]) => sum + duration, 0);
  byId("tracked-today").textContent = formatTrackedTime(todayTotal);
  byId("home-tracked-total").textContent = formatTrackedTime(todayTotal);
  byId("home-tracker-state").textContent = activity.paused ? "Paused" : todaySites.length ? "Tracking" : "";
  renderHomeActivity(todaySites);
  byId("tracking-toggle").textContent = activity.paused ? "Resume tracking" : "Pause tracking";
  byId("tracking-toggle").classList.toggle("paused", activity.paused);

  const sitesList = byId("activity-sites");
  sitesList.replaceChildren();
  if (sortedSites.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = activity.paused ? "Tracking is paused." : "Your website activity will appear here.";
    sitesList.append(empty);
  } else {
    const maxDuration = sortedSites[0][1];
    for (const [host, duration] of sortedSites.slice(0, 12)) {
      const row = document.createElement("div");
      row.className = "site-row";
      const info = document.createElement("div");
      info.className = "site-info";
      const favicon = document.createElement("span");
      favicon.className = "site-favicon";
      favicon.setAttribute("aria-hidden", "true");
      favicon.textContent = host.charAt(0);
      const names = document.createElement("span");
      names.className = "site-names";
      const name = document.createElement("span");
      name.className = "site-name";
      name.textContent = host;
      const category = document.createElement("span");
      category.className = "site-category";
      category.textContent = categoryForHost(host);
      names.append(name, category);
      info.append(favicon, names);
      const time = document.createElement("span");
      time.className = "site-duration";
      time.textContent = formatTrackedTime(duration);
      const meter = document.createElement("div");
      meter.className = "site-meter";
      meter.setAttribute("aria-hidden", "true");
      const fill = document.createElement("span");
      fill.style.width = `${Math.max(3, (duration / maxDuration) * 100)}%`;
      meter.append(fill);
      row.append(info, time, meter);
      sitesList.append(row);
    }
  }

  const categories = new Map();
  for (const [host, duration] of sortedSites) {
    const category = categoryForHost(host);
    categories.set(category, (categories.get(category) || 0) + duration);
  }
  const categoryList = byId("category-breakdown");
  categoryList.replaceChildren();
  for (const [name, duration] of [...categories.entries()].sort((a, b) => b[1] - a[1])) {
    const chip = document.createElement("span");
    chip.className = "category-chip";
    const label = document.createElement("span");
    label.textContent = name;
    const amount = document.createElement("strong");
    amount.textContent = formatTrackedTime(duration);
    chip.append(label, amount);
    categoryList.append(chip);
  }
  if (categories.size === 0) {
    const empty = document.createElement("span");
    empty.className = "chart-empty";
    empty.textContent = "Category totals appear as you browse.";
    categoryList.append(empty);
  }
  renderActivityChart();
}

function showView(view) {
  const isTracker = view === "tracker";
  const workspace = document.querySelector(".workspace");
  workspace.dataset.view = view;
  byId("board-content").hidden = isTracker;
  byId("tracking-view").hidden = !isTracker;
  byId("tracker-nav").classList.toggle("active", isTracker);
  byId("tracker-nav").setAttribute("aria-current", isTracker ? "page" : "false");
  byId("workspace-nav").classList.toggle("active", !isTracker);
  byId("workspace-nav").setAttribute("aria-current", isTracker ? "false" : "page");
  if (isTracker) renderActivity();
}

async function runActivityCommand(command) {
  try {
    if (globalThis.browser?.runtime?.sendMessage) {
      await browser.runtime.sendMessage({ type: "homepage-activity-command", command });
      activity = await loadActivity();
    } else if (command === "pause" || command === "resume") {
      activity.paused = command === "pause";
      if (activity.paused) activity.activeHost = null;
      activity.lastTick = Date.now();
      await saveActivity(activity);
    } else if (command === "clear") {
      activity.days = {};
      activity.lastTick = Date.now();
      activity.activeHost = null;
      await saveActivity(activity);
    }
    byId("activity-status").textContent = "";
    byId("activity-status").classList.remove("error");
    renderActivity();
  } catch (error) {
    console.error("Could not update browsing activity.", error);
    byId("activity-status").textContent = "Could not update tracking settings. Try again.";
    byId("activity-status").classList.add("error");
  }
}

function installActivityListener() {
  globalThis.browser?.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[ACTIVITY_STORAGE_KEY]) return;
    activity = normalizeActivity(changes[ACTIVITY_STORAGE_KEY].newValue);
    renderActivity();
  });
}

async function persist() {
  try {
    await saveData();
    return true;
  } catch (error) {
    console.error("Could not save homepage data.", error);
    setStatus("Could not save your changes. Check browser storage settings.", true);
    return false;
  }
}

async function persistAndRender() {
  const saved = await persist();
  renderBoard();
  return saved;
}

function formatTimer(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  byId("timer").textContent = `${minutes}:${remainder}`;
}

function stopTimer() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function setTimerRunning(isRunning) {
  byId("focus-toggle").textContent = isRunning ? "Pause" : "Start focus";
  byId("focus-status").textContent = isRunning ? "You're doing great" : "Ready when you are";
  byId("duration-select").disabled = isRunning;
}

async function completeFocusSession() {
  stopTimer();
  remainingSeconds = 0;
  formatTimer(remainingSeconds);
  setTimerRunning(false);
  data.focusSessions += 1;
  byId("session-count").textContent = data.focusSessions;
  byId("focus-status").textContent = "Session complete — nice work";
  await persist();
  setStatus("Focus session complete. Take a moment before the next one.");
}

function startTimer() {
  stopTimer();
  setTimerRunning(true);
  timerInterval = window.setInterval(() => {
    remainingSeconds -= 1;
    formatTimer(remainingSeconds);
    if (remainingSeconds <= 0) void completeFocusSession();
  }, 1000);
}

function updateDuration() {
  selectedDuration = Number(byId("duration-select").value);
  if (timerInterval !== null) return;
  remainingSeconds = selectedDuration * 60;
  formatTimer(remainingSeconds);
  setTimerRunning(false);
}

function addNote() {
  const note = { id: makeId(), title: "", body: "", updatedAt: new Date().toISOString() };
  activeBoard().notes.unshift(note);
  void persistAndRender().then(() => {
    const titleInput = byId("notes-list").querySelector(".note-title");
    titleInput?.focus();
  });
}

async function exportData() {
  try {
    const activityBackup = await loadActivity();
    const backup = {
      ...data,
      activity: {
        version: ACTIVITY_VERSION,
        days: activityBackup.days,
        paused: activityBackup.paused
      }
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `homepage-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Your backup is ready.");
  } catch (error) {
    console.error("Could not export homepage data.", error);
    setStatus("Could not export your data.", true);
  }
}

async function importData(file) {
  try {
    const imported = JSON.parse(await file.text());
    if (!imported || !Array.isArray(imported.boards) || imported.boards.length === 0) {
      throw new Error("The selected file is not a homepage backup.");
    }
    const normalized = await normalizeImportedData(imported);
    const importedActivity = normalizeActivity(imported.activity);
    if (!window.confirm("Importing replaces the boards and notes on this device. Continue?")) return;
    data = normalized;
    if (await persistAndRender()) {
      await saveActivity({ ...importedActivity, lastTick: Date.now(), activeHost: null });
      setStatus("Backup imported successfully.");
    }
  } catch (error) {
    console.error("Could not import homepage data.", error);
    setStatus(error instanceof SyntaxError ? "That file isn't valid JSON." : error.message || "Could not import that file.", true);
  } finally {
    byId("import-file").value = "";
  }
}

async function normalizeImportedData(imported) {
  const boards = imported.boards.filter((board) => board && typeof board.name === "string");
  if (boards.length === 0) throw new Error("The backup doesn't contain any valid boards.");
  const normalizedBoards = boards.map((board) => ({
    id: typeof board.id === "string" ? board.id : makeId(),
    name: board.name.trim().slice(0, 40) || "Untitled board",
    notes: Array.isArray(board.notes) ? board.notes.filter(isValidNote) : [],
    tasks: Array.isArray(board.tasks) ? board.tasks.filter(isValidTask) : []
  }));
  return {
    version: APP_VERSION,
    boards: normalizedBoards,
    activeBoardId: normalizedBoards.some((board) => board.id === imported.activeBoardId)
      ? imported.activeBoardId
      : normalizedBoards[0].id,
    focusSessions: Number.isInteger(imported.focusSessions) && imported.focusSessions >= 0 ? imported.focusSessions : 0
  };
}

async function init() {
  try {
    installActivityListener();
    [data, activity, selectedTheme, sceneryEnabled] = await Promise.all([
      loadData(), loadActivity(), loadTheme(), loadScenery()
    ]);
    try {
      weather = await loadWeather();
    } catch (error) {
      console.error("Could not load the saved weather location.", error);
      setStatus("The saved weather location couldn't load.", true);
    }
    renderScenery();
    window.setInterval(renderScenery, 30_000);
    byId("scenery-only").addEventListener("change", (event) => {
      document.documentElement.dataset.backgroundOnly = String(event.currentTarget.checked);
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) renderScenery();
    });
    updateClock();
    window.setInterval(updateClock, 30_000);
    void loadTopSites();
    renderBoard();
    showView("workspace");
    renderActivity();
    renderWeather();
    void updateWeather();
    byId("session-count").textContent = data.focusSessions;
    formatTimer(remainingSeconds);

    byId("settings-button").addEventListener("click", openSettingsDialog);
    byId("weather-pill").addEventListener("click", toggleWeatherPopover);
    byId("weather-popover-close").addEventListener("click", closeWeatherPopover);
    byId("weather-refresh").addEventListener("click", () => void updateWeather(true));
    byId("weather-settings").addEventListener("click", openSettingsDialog);
    document.addEventListener("click", (event) => {
      if (!byId("weather-pill").contains(event.target) && !byId("weather-popover").contains(event.target)) {
        closeWeatherPopover();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeWeatherPopover();
    });
    byId("weather-enabled").addEventListener("change", updateWeatherSettingFields);
    byId("weather-auto-location").addEventListener("change", updateWeatherSettingFields);
    byId("theme-options").addEventListener("change", (event) => {
      if (THEME_OPTIONS.has(event.target.value)) applyTheme(event.target.value);
    });
    byId("settings-dialog").addEventListener("close", () => applyTheme(selectedTheme));
    byId("settings-cancel").addEventListener("click", () => byId("settings-dialog").close());
    byId("settings-form").addEventListener("submit", saveSettings);
    byId("workspace-nav").addEventListener("click", () => showView("workspace"));
    byId("tracker-nav").addEventListener("click", () => showView("tracker"));
    byId("open-tracker-button").addEventListener("click", () => showView("tracker"));
    byId("activity-period").addEventListener("change", renderActivity);
    byId("tracking-toggle").addEventListener("click", () => {
      void runActivityCommand(activity.paused ? "resume" : "pause");
    });
    byId("clear-activity").addEventListener("click", () => {
      if (window.confirm("Clear all saved browsing activity on this device?")) void runActivityCommand("clear");
    });
    byId("add-note-button").addEventListener("click", addNote);
    byId("export-button").addEventListener("click", () => void exportData());
    byId("import-button").addEventListener("click", () => byId("import-file").click());
    byId("import-file").addEventListener("change", (event) => {
      const [file] = event.target.files;
      if (file) void importData(file);
    });
    byId("task-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = byId("task-input");
      const text = input.value.trim();
      if (!text) {
        input.focus();
        return;
      }
      activeBoard().tasks.unshift({ id: makeId(), text: text.slice(0, 180), done: false });
      input.value = "";
      await persistAndRender();
      input.focus();
    });
    byId("focus-toggle").addEventListener("click", () => {
      if (timerInterval !== null) {
        stopTimer();
        setTimerRunning(false);
      } else if (remainingSeconds <= 0) {
        remainingSeconds = selectedDuration * 60;
        formatTimer(remainingSeconds);
        startTimer();
      } else {
        startTimer();
      }
    });
    byId("timer-reset").addEventListener("click", () => {
      stopTimer();
      remainingSeconds = selectedDuration * 60;
      formatTimer(remainingSeconds);
      setTimerRunning(false);
    });
    byId("duration-select").addEventListener("change", updateDuration);
  } catch (error) {
    console.error("Could not start homepage.", error);
    setStatus("homepage couldn't load your saved data. Check browser storage settings.", true);
  }
}

void init();
