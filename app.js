"use strict";

const API_URL = "https://efa-bw.de/nvbw/XML_DM_REQUEST";
const STORAGE_KEY = "departure-monitor-panels-v1";
const SETTINGS_STORAGE_KEY = "departure-monitor-settings-v1";
const MAX_PANELS = 5;
const PANEL_LIMIT_MESSAGE =
  `Du kannst höchstens ${MAX_PANELS} Abfahrtstafeln erstellen. Entferne zuerst eine bestehende Tafel.`;
const VEHICLE_TYPE_IDS = {
  trains: [0, 13, 14, 15, 16, 17, 18],
  sbahn: [1],
  stadtbahn: [2, 3, 4, 8, 11],
  bus: [5, 6, 7, 10, 19],
};
const DEFAULT_VEHICLE_TYPES = {
  trains: true,
  sbahn: true,
  stadtbahn: true,
  bus: true,
};
const DEFAULT_SETTINGS = {
  queryLimit: 10,
  showCancelled: true,
  apiKey: "",
};
const REFRESH_COOLDOWN_MS = 10_000;
const TIME_ZONE = "Europe/Berlin";

const addButton = document.querySelector("#add-location");
const addDialog = document.querySelector("#add-dialog");
const panelLimitDialog = document.querySelector("#panel-limit-dialog");
const panelLimitMessage = document.querySelector("#panel-limit-message");
const closePanelLimitDialogButton = document.querySelector(
  "#close-panel-limit-dialog",
);
const dismissPanelLimitDialogButton = document.querySelector(
  "#dismiss-panel-limit-dialog",
);
const addForm = document.querySelector("#add-form");
const cancelDialogButton = document.querySelector("#cancel-dialog");
const closeDialogButton = document.querySelector("#close-dialog");
const confirmLocationButton = document.querySelector("#confirm-location");
const dialogStatus = document.querySelector("#dialog-status");
const locationOptions = document.querySelector("#location-options");
const locationSearch = document.querySelector("#location-search");
const panelGrid = document.querySelector("#panel-grid");
const emptyState = document.querySelector("#empty-state");
const appAlert = document.querySelector("#app-alert");
const apiKeyWarning = document.querySelector("#api-key-warning");
const openSettingsButton = document.querySelector("#open-settings");
const settingsDialog = document.querySelector("#settings-dialog");
const closeSettingsButton = document.querySelector("#close-settings");
const doneSettingsButton = document.querySelector("#done-settings");
const deleteDialog = document.querySelector("#delete-dialog");
const deleteDialogMessage = document.querySelector("#delete-dialog-message");
const closeDeleteDialogButton = document.querySelector("#close-delete-dialog");
const cancelDeleteButton = document.querySelector("#cancel-delete");
const confirmDeleteButton = document.querySelector("#confirm-delete");
const departureHintsDialog = document.querySelector("#departure-hints-dialog");
const departureHintsService = document.querySelector("#departure-hints-service");
const departureHintList = document.querySelector("#departure-hint-list");
const closeDepartureHintsButton = document.querySelector("#close-departure-hints");
const departureWarningsDialog = document.querySelector("#departure-warnings-dialog");
const departureWarningsService = document.querySelector(
  "#departure-warnings-service",
);
const departureWarningList = document.querySelector("#departure-warning-list");
const closeDepartureWarningsButton = document.querySelector(
  "#close-departure-warnings",
);
const panelSettingsDialog = document.querySelector("#panel-settings-dialog");
const panelSettingsForm = document.querySelector("#panel-settings-form");
const panelSettingsStopName = document.querySelector("#panel-settings-stop-name");
const panelRawDataLink = document.querySelector("#panel-raw-data-link");
const displayNameInput = document.querySelector("#display-name");
const travelTimeInput = document.querySelector("#travel-time-minutes");
const travelTimeOutput = document.querySelector("#travel-time-value");
const closePanelSettingsButton = document.querySelector(
  "#close-panel-settings",
);
const cancelPanelSettingsButton = document.querySelector(
  "#cancel-panel-settings",
);
const queryLimitInput = document.querySelector("#query-limit");
const queryLimitOutput = document.querySelector("#query-limit-value");
const queryLimitError = document.querySelector("#query-limit-error");
const showCancelledInput = document.querySelector("#show-cancelled");
const apiKeyInput = document.querySelector("#api-key");
const panelVehicleTypeInputs = {
  trains: document.querySelector("#panel-show-trains"),
  sbahn: document.querySelector("#panel-show-sbahn"),
  stadtbahn: document.querySelector("#panel-show-stadtbahn"),
  bus: document.querySelector("#panel-show-bus"),
};
const selectedLocation = document.querySelector("#selected-location");
const stationStatus = document.querySelector("#station-status");
const stationStatusMessage = document.querySelector("#station-status-message");
const stationSpinner = document.querySelector("#station-spinner");

const panelRequests = new Map();
const panelNextRefreshAt = new Map();
const panelRefreshTimers = new Map();
const pendingPanelRefreshes = new Map();
let stations = [];
let locationMatches = [];
let selectedLocationData = null;
let activeLocationOption = -1;
let draggedPanelId = null;
let panelSequence = 0;
let pendingPanelDeletion = null;
let settings = { ...DEFAULT_SETTINGS };
let pendingPanelSettings = null;
let legacyVehicleTypes = null;

const timeFormatter = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function createElement(tag, className = "", text = "") {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text) {
    element.textContent = text;
  }
  return element;
}

function htmlToText(html) {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  parsed.body.querySelectorAll("br").forEach((lineBreak) => {
    lineBreak.replaceWith("\n");
  });
  parsed.body.querySelectorAll("div, li, p").forEach((block) => {
    block.append("\n");
  });
  return parsed.body.textContent
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function showMessageDialog(
  dialog,
  service,
  list,
  name,
  messages,
  className,
  iconClass,
  iconText,
) {
  service.textContent = name;
  list.replaceChildren(
    ...messages.map((content) => {
      const item = createElement("li");
      const message = createElement("p", className);
      const icon = createElement("span", iconClass, iconText);
      icon.setAttribute("aria-hidden", "true");
      message.append(icon, createElement("span", "", content));
      item.append(message);
      return item;
    }),
  );
  dialog.showModal();
}

function setStationStatus(loading, message, isError = false) {
  stationSpinner.hidden = !loading;
  stationStatusMessage.textContent = message;
  stationStatus.dataset.error = String(isError);
}

function showAppAlert(message) {
  appAlert.textContent = message;
  appAlert.hidden = !message;
}

function updateApiKeyWarning() {
  apiKeyWarning.hidden = Boolean(settings.apiKey.trim());
}

function isValidVehicleTypes(vehicleTypes) {
  return (
    vehicleTypes &&
    typeof vehicleTypes === "object" &&
    !Array.isArray(vehicleTypes) &&
    Object.keys(VEHICLE_TYPE_IDS).every(
      (type) => typeof vehicleTypes[type] === "boolean",
    )
  );
}

function restoreSettings() {
  legacyVehicleTypes = null;
  try {
    const serialized = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (serialized) {
      const saved = JSON.parse(serialized);
      if (
        !saved ||
        !Number.isInteger(saved.queryLimit) ||
        saved.queryLimit < 5 ||
        saved.queryLimit > 30 ||
        typeof saved.showCancelled !== "boolean" ||
        (saved.apiKey !== undefined && typeof saved.apiKey !== "string")
      ) {
        throw new Error("Die gespeicherten Abfahrtseinstellungen sind ungültig.");
      }
      settings = {
        queryLimit: saved.queryLimit,
        showCancelled: saved.showCancelled,
        apiKey: saved.apiKey ?? "",
      };
      if (isValidVehicleTypes(saved.vehicleTypes)) {
        legacyVehicleTypes = { ...saved.vehicleTypes };
      }
    }
  } catch (error) {
    console.error("Einstellungen konnten nicht wiederhergestellt werden:", error);
    showAppAlert(`Einstellungen konnten nicht wiederhergestellt werden: ${error.message}`);
  }

  queryLimitInput.value = String(settings.queryLimit);
  updateQueryLimitOutput();
  showCancelledInput.checked = settings.showCancelled;
  apiKeyInput.value = settings.apiKey;
  updateApiKeyWarning();
}

function saveSettings() {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (error) {
    console.error("Einstellungen konnten nicht gespeichert werden:", error);
    showAppAlert(`Einstellungen konnten nicht gespeichert werden: ${error.message}`);
  }
}

function loadStationIndex() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("./stations.js", document.baseURI).href;
    script.async = true;
    script.onload = () => {
      try {
        if (!Array.isArray(window.STATION_DATA)) {
          throw new Error("stations.js enthält keine Haltestellendaten.");
        }
        const index = window.STATION_DATA.map((entry) => {
          if (!Array.isArray(entry) || entry.length !== 2) {
            throw new Error("stations.js enthält einen ungültigen Haltestelleneintrag.");
          }
          const [dhid, name] = entry;
          if (typeof dhid !== "string" || typeof name !== "string") {
            throw new Error("stations.js enthält eine Haltestelle ohne DHID oder Namen.");
          }
          return { dhid, name, normalized: name.toLocaleLowerCase("de") };
        });
        window.STATION_DATA = null;
        resolve(index);
      } catch (error) {
        reject(error);
      }
    };
    script.onerror = () => reject(new Error("stations.js konnte nicht geladen werden."));
    document.head.append(script);
  });
}

function readSavedPanels() {
  try {
    const serialized = window.localStorage.getItem(STORAGE_KEY);
    if (!serialized) {
      return [];
    }

    const saved = JSON.parse(serialized);
    if (!Array.isArray(saved)) {
      throw new Error("Die gespeicherten Haltestellen sind keine Liste.");
    }
    const panels = saved.map((station, index) => {
      const vehicleTypes =
        station?.vehicleTypes === undefined
          ? legacyVehicleTypes ?? DEFAULT_VEHICLE_TYPES
          : station.vehicleTypes;
      if (
        !station ||
        typeof station.dhid !== "string" ||
        typeof station.name !== "string" ||
        (station.displayName !== undefined &&
          typeof station.displayName !== "string") ||
        (station.travelTimeMinutes !== undefined &&
          (!Number.isInteger(station.travelTimeMinutes) ||
            station.travelTimeMinutes < 0 ||
            station.travelTimeMinutes > 30)) ||
        !isValidVehicleTypes(vehicleTypes)
      ) {
        throw new Error(`Die gespeicherte Haltestelle ${index + 1} ist ungültig.`);
      }
      return {
        dhid: station.dhid,
        name: station.name,
        displayName: station.displayName || "",
        travelTimeMinutes: station.travelTimeMinutes ?? 0,
        vehicleTypes: {
          trains: vehicleTypes.trains,
          sbahn: vehicleTypes.sbahn,
          stadtbahn: vehicleTypes.stadtbahn,
          bus: vehicleTypes.bus,
        },
      };
    });
    legacyVehicleTypes = null;
    return panels;
  } catch (error) {
    console.error("Gespeicherte Haltestellen konnten nicht wiederhergestellt werden:", error);
    showAppAlert(`Gespeicherte Haltestellen konnten nicht wiederhergestellt werden: ${error.message}`);
    return [];
  }
}

function savePanelOrder() {
  const saved = [...panelGrid.children].map((panel) => ({
    dhid: panel.dataset.dhid,
    name: panel.dataset.name,
    displayName: panel.dataset.displayName || "",
    travelTimeMinutes: Number(panel.dataset.travelTimeMinutes || 0),
    vehicleTypes: getPanelVehicleTypes(panel),
  }));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch (error) {
    console.error("Haltestellen konnten nicht gespeichert werden:", error);
    showAppAlert(`Haltestellen konnten nicht gespeichert werden: ${error.message}`);
  }
}

function updateEmptyState() {
  emptyState.hidden = panelGrid.childElementCount > 0;
}

function removePanel(panel, panelId) {
  panelRequests.get(panelId)?.abort();
  panelRequests.delete(panelId);
  const refreshTimer = panelRefreshTimers.get(panelId);
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    panelRefreshTimers.delete(panelId);
  }
  panelNextRefreshAt.delete(panelId);
  pendingPanelRefreshes.delete(panelId);
  panel.remove();
  updateEmptyState();
  savePanelOrder();
}

function makePanelMessage(message, isError = false, loading = false) {
  const container = createElement(
    "div",
    `panel-message${isError ? " error" : ""}`,
  );
  if (loading) {
    container.append(createElement("span", "spinner"));
  }
  const text = createElement("span", "", message);
  container.append(text);
  return container;
}

function formatRequestTime(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("de-DE", {
      timeZone: TIME_ZONE,
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  return {
    itdDate: `${parts.year}${parts.month}${parts.day}`,
    itdTime: `${parts.hour}${parts.minute}`,
  };
}

function isCancelled(event) {
  const statuses = Array.isArray(event.realtimeStatus)
    ? event.realtimeStatus
    : [event.realtimeStatus];
  return (
    event.isCancelled === true ||
    event.isCanceled === true ||
    event.cancelled === true ||
    event.cancellation?.isCancelled === true ||
    event.properties?.isCancelled === true ||
    statuses.some((status) => /cancel/i.test(String(status || "")))
  );
}

function getUpcomingDepartures(
  stopEvents,
  requestSettings = settings,
  now = Date.now(),
) {
  return stopEvents
    .map((event) => {
      const plannedTime = Date.parse(event.departureTimePlanned);
      if (!Number.isFinite(plannedTime)) {
        return null;
      }
      const estimatedTime = Date.parse(event.departureTimeEstimated);
      const effectiveTime = Number.isFinite(estimatedTime)
        ? estimatedTime
        : plannedTime;
      if (effectiveTime < now) {
        return null;
      }
      return {
        event,
        plannedTime,
        estimatedTime: Number.isFinite(estimatedTime) ? estimatedTime : null,
        effectiveTime,
        cancelled: isCancelled(event),
      };
    })
    .filter(
      (departure) =>
        departure &&
        (requestSettings.showCancelled || !departure.cancelled),
    )
    .sort((left, right) => left.effectiveTime - right.effectiveTime)
    .slice(0, requestSettings.queryLimit);
}

function getProductIcon(productName) {
  const product = productName.toLocaleLowerCase("de");
  if (product.includes("bus")) {
    return { symbol: "🚌", className: "mode-bus" };
  }
  if (product.includes("s-bahn") || product.includes("s bahn")) {
    return { symbol: "S", className: "mode-sbahn" };
  }
  if (product.includes("u-bahn") || product.includes("u bahn")) {
    return { symbol: "🚇", className: "mode-ubahn" };
  }
  if (product.includes("stadtbahn")) {
    return { symbol: "🚋", className: "mode-stadtbahn" };
  }
  if (
    product.includes("tram") ||
    product.includes("straßenbahn") ||
    product.includes("strassenbahn")
  ) {
    return { symbol: "🚊", className: "mode-tram" };
  }
  if (
    product.includes("train") ||
    product.includes("zug") ||
    product.includes("bahn") ||
    product.includes("intercity") ||
    /^(ice|ic|ec|re|rb|ire|mex)(\s|$)/.test(product)
  ) {
    return { symbol: "🚆", className: "mode-train" };
  }
  return null;
}

function createDepartureRow(departure) {
  const { event, plannedTime, estimatedTime, cancelled } = departure;
  const row = createElement(
    "article",
    `departure-row${cancelled ? " cancelled" : ""}`,
  );
  row.dataset.departureTime = String(estimatedTime ?? plannedTime);
  row.dataset.cancelled = String(cancelled);
  const time = createElement(
    "time",
    "departure-time",
    timeFormatter.format(new Date(plannedTime)),
  );
  time.dateTime = new Date(plannedTime).toISOString();
  const timeBlock = createElement("div", "departure-time-block");
  timeBlock.append(time);
  row.append(timeBlock);
  const notificationActions = createElement(
    "div",
    "departure-notification-actions",
  );

  const details = createElement("div", "departure-details");
  const line = createElement("div", "departure-line");
  const transportation = event.transportation || {};
  const productName = transportation.product?.name || "ÖPNV";
  const transportName =
    transportation.name || transportation.number || "Unbekannte Verbindung";
  const locationProperties = event.location?.properties || {};
  const platformValue =
    locationProperties.platformName ?? locationProperties.platform;
  const platform =
    typeof platformValue === "string" || typeof platformValue === "number"
      ? String(platformValue).trim()
      : "";
  const productIcon = getProductIcon(productName);
  if (productIcon) {
    const icon = createElement(
      "span",
      `product-icon ${productIcon.className}`,
      productIcon.symbol,
    );
    icon.title = productName;
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", productName);
    line.append(icon);
  }
  const infos = Array.isArray(event.infos)
    ? event.infos.flatMap((info) =>
        Array.isArray(info?.infoLinks)
          ? info.infoLinks
              .map((link) =>
                typeof link?.content === "string"
                  ? htmlToText(link.content)
                  : "",
              )
              .filter(Boolean)
          : [],
      )
    : [];
  const hints = Array.isArray(event.hints)
    ? event.hints
        .map((hint) =>
          typeof hint?.content === "string" ? hint.content.trim() : "",
        )
        .filter(Boolean)
    : [];
  const transportNameElement = createElement(
    "span",
    "transport-name",
    transportName,
  );
  line.append(transportNameElement);
  if (platform) {
    line.append(
      createElement("span", "departure-platform", platform),
    );
  }
  if (hints.length) {
    const hintButton = createElement(
      "button",
      "departure-alert-button hint-alert-button",
      "i",
    );
    hintButton.type = "button";
    hintButton.setAttribute("aria-haspopup", "dialog");
    hintButton.setAttribute("aria-controls", "departure-hints-dialog");
    hintButton.setAttribute(
      "aria-label",
      `Hinweise für ${transportName} anzeigen`,
    );
    hintButton.addEventListener("click", () => {
      showMessageDialog(
        departureHintsDialog,
        departureHintsService,
        departureHintList,
        transportName,
        hints,
        "departure-hint",
        "hint-icon",
        "ⓘ",
      );
    });
    notificationActions.append(hintButton);
  }
  if (infos.length) {
    const warningButton = createElement(
      "button",
      "departure-alert-button warning-alert-button",
      "i",
    );
    warningButton.type = "button";
    warningButton.setAttribute("aria-haspopup", "dialog");
    warningButton.setAttribute("aria-controls", "departure-warnings-dialog");
    warningButton.setAttribute(
      "aria-label",
      `Verkehrsmeldungen für ${transportName} anzeigen`,
    );
    warningButton.addEventListener("click", () => {
      showMessageDialog(
        departureWarningsDialog,
        departureWarningsService,
        departureWarningList,
        transportName,
        infos,
        "departure-info",
        "warning-icon",
        "⚠",
      );
    });
    notificationActions.append(warningButton);
  }

  if (estimatedTime !== null) {
    const difference = estimatedTime - plannedTime;
    const delay = Math.round(difference / 60000);
    const isOnTime = Math.abs(difference) < 60000;
    const estimated = createElement(
      "time",
      "departure-time-estimated",
      timeFormatter.format(new Date(estimatedTime)),
    );
    if (isOnTime) {
      estimated.classList.add("on-time");
    } else if (delay > 0) {
      estimated.classList.add("late");
    }
    estimated.dateTime = new Date(estimatedTime).toISOString();
    timeBlock.append(estimated);

    const delayClass = isOnTime ? "" : delay > 0 ? " late" : " early";
    const delayText = isOnTime
      ? "Pünktlich"
      : delay > 0
        ? `+${delay} Min.`
        : `${delay} Min.`;
    timeBlock.append(
      createElement("span", `delay-badge${delayClass}`, delayText),
    );
  }
  if (cancelled) {
    timeBlock.append(createElement("span", "cancelled-badge", "Entfällt"));
  }

  details.append(line);
  const origin = transportation.origin?.name;
  const destination = transportation.destination?.name;
  if (origin && destination) {
    const route = createElement("p", "transport-route");
    route.append(
      createElement("span", "", origin),
      createElement("span", "route-arrow", "→"),
      createElement("span", "", destination),
    );
    details.append(route);
  }
  if (notificationActions.childElementCount) {
    details.append(notificationActions);
  }
  row.append(details);
  return row;
}

function updatePanelReachability(panel) {
  const travelTimeMinutes = Number(panel.dataset.travelTimeMinutes || 0);
  const reachableAfter = Date.now() + travelTimeMinutes * 60_000;

  panel.querySelectorAll(".departure-row").forEach((row) => {
    row.classList.remove("reachable", "unreachable");
    if (travelTimeMinutes === 0) {
      return;
    }

    const departureTime = Number(row.dataset.departureTime);
    const reachable =
      row.dataset.cancelled !== "true" && departureTime >= reachableAfter;
    row.classList.add(reachable ? "reachable" : "unreachable");
  });
}

function buildRequestUrl(dhid, requestSettings = settings) {
  const url = new URL(API_URL);
  const { itdDate, itdTime } = formatRequestTime();
  url.search = new URLSearchParams({
    common_macro: "dm",
    type_dm: "any",
    name_dm: dhid,
    itdDate,
    itdTime,
    mode: "direct",
    useRealtime: "1",
    outputFormat: "rapidJSON",
    limit: String(requestSettings.queryLimit),
    excludedMeans: "checkbox",
  }).toString();
  const excludedVehicleTypes = [12];
  for (const [type, ids] of Object.entries(VEHICLE_TYPE_IDS)) {
    if (!requestSettings.vehicleTypes[type]) {
      excludedVehicleTypes.push(...ids);
    }
  }
  excludedVehicleTypes.forEach((id) =>
    url.searchParams.append(`exclMOT_${id}`, "1"),
  );
  return url;
}

function getPanelRequestSettings(panel) {
  return {
    ...settings,
    vehicleTypes: getPanelVehicleTypes(panel),
  };
}

function schedulePanelRefresh(panel, delay) {
  const panelId = panel.dataset.panelId;
  if (panelRefreshTimers.has(panelId)) {
    return;
  }

  const timer = setTimeout(() => {
    panelRefreshTimers.delete(panelId);
    const remaining = (panelNextRefreshAt.get(panelId) || 0) - Date.now();
    if (remaining > 0) {
      schedulePanelRefresh(panel, remaining);
      return;
    }

    const pending = pendingPanelRefreshes.get(panelId);
    pendingPanelRefreshes.delete(panelId);
    if (pending && panel.isConnected) {
      refreshPanel(pending.panel, pending.station);
    } else if (panel.isConnected && !panelRequests.has(panelId)) {
      panel.querySelector(".refresh-button").disabled = false;
    }
  }, Math.max(0, delay));
  panelRefreshTimers.set(panelId, timer);
}

async function refreshPanel(panel, station) {
  if (!panel.isConnected) {
    return;
  }

  const panelId = panel.dataset.panelId;
  const remaining = (panelNextRefreshAt.get(panelId) || 0) - Date.now();
  if (remaining > 0) {
    pendingPanelRefreshes.set(panelId, { panel, station });
    panel.querySelector(".refresh-button").disabled = true;
    schedulePanelRefresh(panel, remaining);
    return;
  }

  const scheduledTimer = panelRefreshTimers.get(panelId);
  if (scheduledTimer) {
    clearTimeout(scheduledTimer);
    panelRefreshTimers.delete(panelId);
  }
  pendingPanelRefreshes.delete(panelId);
  panelRequests.get(panelId)?.abort();
  const controller = new AbortController();
  panelRequests.set(panelId, controller);
  panelNextRefreshAt.set(panelId, Date.now() + REFRESH_COOLDOWN_MS);
  schedulePanelRefresh(panel, REFRESH_COOLDOWN_MS);
  const requestSettings = getPanelRequestSettings(panel);

  const content = panel.querySelector(".departure-content");
  const updated = panel.querySelector(".last-updated");
  const refreshButton = panel.querySelector(".refresh-button");
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 30000);

  refreshButton.disabled = true;
  content.setAttribute("aria-busy", "true");
  content.replaceChildren(makePanelMessage("Abfahrten werden aktualisiert…", false, true));
  updated.textContent = "Wird aktualisiert";

  try {
    const response = await fetch(
      buildRequestUrl(station.dhid, requestSettings),
      {
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!response.ok) {
      throw new Error(`EFA meldete HTTP ${response.status}.`);
    }
    const data = await response.json();
    if (!Array.isArray(data.stopEvents)) {
      throw new Error("Die EFA-Antwort enthält keine Abfahrtsdaten.");
    }

    if (panelRequests.get(panelId) !== controller) {
      return;
    }

    const departures = getUpcomingDepartures(data.stopEvents, requestSettings);
    if (departures.length === 0) {
      content.replaceChildren(makePanelMessage("Keine anstehenden Abfahrten."));
    } else {
      content.replaceChildren(
        ...departures.map((departure) => createDepartureRow(departure)),
      );
      updatePanelReachability(panel);
    }
    updated.textContent = `Aktualisiert ${timeFormatter.format(new Date())}`;
  } catch (error) {
    if (panelRequests.get(panelId) !== controller) {
      return;
    }
    if (error.name === "AbortError" && !timedOut) {
      return;
    }
    console.error(`Abfahrten für ${station.dhid} konnten nicht geladen werden:`, error);
    const message = timedOut
      ? "Zeitüberschreitung bei der Anfrage. Versuche, die Daten zu aktualisieren."
      : error.message.startsWith("EFA meldete") ||
          error.message.startsWith("Die EFA-Antwort")
        ? error.message
        : "Abfahrten konnten nicht geladen werden. Prüfe deine Verbindung und den Browserzugriff auf efa-bw.de.";
    content.replaceChildren(makePanelMessage(message, true));
    updated.textContent = "Aktualisierung fehlgeschlagen";
  } finally {
    clearTimeout(timeout);
    if (panelRequests.get(panelId) === controller) {
      content.setAttribute("aria-busy", "false");
      refreshButton.disabled =
        Date.now() < (panelNextRefreshAt.get(panelId) || 0);
      panelRequests.delete(panelId);
    }
  }
}

function refreshAllPanels() {
  [...panelGrid.children].forEach((panel) => {
    refreshPanel(panel, {
      dhid: panel.dataset.dhid,
      name: panel.dataset.name,
    });
  });
}

function handleQueryLimitChange() {
  const queryLimit = Number(queryLimitInput.value);
  if (!Number.isInteger(queryLimit) || queryLimit < 5 || queryLimit > 30) {
    queryLimitError.textContent = "Gib eine ganze Zahl zwischen 5 und 30 ein.";
    queryLimitInput.setAttribute("aria-invalid", "true");
    queryLimitInput.value = String(settings.queryLimit);
    updateQueryLimitOutput();
    return;
  }

  queryLimitError.textContent = "";
  queryLimitInput.removeAttribute("aria-invalid");
  updateQueryLimitOutput();
  if (queryLimit === settings.queryLimit) {
    return;
  }

  settings = { ...settings, queryLimit };
  saveSettings();
  refreshAllPanels();
}

function updateQueryLimitOutput() {
  queryLimitOutput.value = queryLimitInput.value;
}

function closeOptionsMenus(exceptMenu = null) {
  panelGrid.querySelectorAll(".options-menu").forEach((menu) => {
    if (menu === exceptMenu) {
      return;
    }
    menu.querySelector(".options-dropdown").hidden = true;
    menu
      .querySelector(".options-button")
      .setAttribute("aria-expanded", "false");
  });
}

function getPanelDisplayName(panel) {
  return panel.dataset.displayName || panel.dataset.name;
}

function getPanelVehicleTypes(panel) {
  return {
    trains: panel.dataset.showTrains === "true",
    sbahn: panel.dataset.showSbahn === "true",
    stadtbahn: panel.dataset.showStadtbahn === "true",
    bus: panel.dataset.showBus === "true",
  };
}

function updateTravelTimeOutput() {
  const minutes = Number(travelTimeInput.value);
  const value =
    minutes === 0
      ? "Aus"
      : `${minutes} ${minutes === 1 ? "Minute" : "Minuten"}`;
  travelTimeOutput.value = value;
  travelTimeInput.setAttribute("aria-valuetext", value);
}

function showPanelLimitDialog() {
  panelLimitMessage.textContent = PANEL_LIMIT_MESSAGE;
  panelLimitDialog.showModal();
}

function createPanel(station, persist = true) {
  if (panelGrid.childElementCount >= MAX_PANELS) {
    return false;
  }

  const panelId = `panel-${Date.now()}-${++panelSequence}`;
  const panel = createElement("article", "departure-card");
  panel.dataset.panelId = panelId;
  panel.dataset.dhid = station.dhid;
  panel.dataset.name = station.name;
  panel.dataset.displayName =
    typeof station.displayName === "string" ? station.displayName.trim() : "";
  panel.dataset.travelTimeMinutes = String(station.travelTimeMinutes ?? 0);
  const vehicleTypes = station.vehicleTypes ?? DEFAULT_VEHICLE_TYPES;
  panel.dataset.showTrains = String(vehicleTypes.trains);
  panel.dataset.showSbahn = String(vehicleTypes.sbahn);
  panel.dataset.showStadtbahn = String(vehicleTypes.stadtbahn);
  panel.dataset.showBus = String(vehicleTypes.bus);
  const displayName = getPanelDisplayName(panel);

  const header = createElement("header", "card-header");
  const dragHandle = createElement("button", "drag-handle", "⋮⋮");
  dragHandle.type = "button";
  dragHandle.draggable = true;
  dragHandle.setAttribute("aria-label", `${displayName} neu anordnen`);
  dragHandle.title = "Zum Neuanordnen ziehen";

  const stationHeading = createElement("div", "station-heading");
  stationHeading.setAttribute("role", "button");
  stationHeading.setAttribute("tabindex", "0");
  stationHeading.setAttribute("aria-expanded", "true");
  stationHeading.append(createElement("h3", "", displayName));
  stationHeading.append(createElement("p", "", station.dhid));

  const actions = createElement("div", "card-actions");
  const refreshButton = createElement("button", "icon-button refresh-button", "↻");
  refreshButton.type = "button";
  refreshButton.setAttribute(
    "aria-label",
    `Abfahrten für ${displayName} aktualisieren`,
  );
  refreshButton.title = "Abfahrten aktualisieren";
  const optionsMenu = createElement("div", "options-menu");
  const optionsButton = createElement("button", "icon-button options-button", "⋯");
  optionsButton.type = "button";
  optionsButton.setAttribute("aria-label", `Optionen für ${displayName}`);
  optionsButton.setAttribute("aria-expanded", "false");
  optionsButton.title = "Optionen";
  const optionsDropdown = createElement("div", "options-dropdown");
  optionsDropdown.id = `${panelId}-options-dropdown`;
  optionsDropdown.hidden = true;
  const deleteButton = createElement("button", "options-menu-item delete-menu-item");
  deleteButton.type = "button";
  const deleteIcon = createElement("span", "options-menu-icon", "🗑");
  deleteIcon.setAttribute("aria-hidden", "true");
  deleteButton.append(deleteIcon, createElement("span", "", "Löschen"));
  const settingsButton = createElement(
    "button",
    "options-menu-item",
  );
  settingsButton.type = "button";
  const settingsIcon = createElement("span", "options-menu-icon", "⚙");
  settingsIcon.setAttribute("aria-hidden", "true");
  settingsButton.append(settingsIcon, createElement("span", "", "Einstellungen"));
  optionsButton.setAttribute("aria-controls", optionsDropdown.id);
  optionsDropdown.append(settingsButton, deleteButton);
  optionsMenu.append(optionsButton, optionsDropdown);
  actions.append(refreshButton, optionsMenu);
  header.append(dragHandle, stationHeading, actions);

  const content = createElement("div", "departure-content");
  content.id = `${panelId}-content`;
  stationHeading.setAttribute("aria-controls", content.id);
  content.setAttribute("aria-live", "polite");
  content.setAttribute("aria-busy", "true");
  content.append(makePanelMessage("Abfahrten werden geladen…", false, true));
  const footer = createElement("footer", "card-footer");
  footer.append(createElement("span", "", "Nächste Abfahrten"));
  footer.append(createElement("span", "last-updated", "Lädt…"));
  panel.append(header, content, footer);
  panelGrid.append(panel);
  updateEmptyState();

  const togglePanel = () => {
    const isCollapsed = panel.classList.toggle("is-collapsed");
    stationHeading.setAttribute("aria-expanded", String(!isCollapsed));
  };
  header.addEventListener("click", (event) => {
    if (event.target.closest("button")) {
      return;
    }
    togglePanel();
  });
  stationHeading.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    togglePanel();
  });
  refreshButton.addEventListener("click", () => refreshPanel(panel, station));
  optionsButton.addEventListener("click", () => {
    const shouldOpen = optionsDropdown.hidden;
    closeOptionsMenus(optionsMenu);
    optionsDropdown.hidden = !shouldOpen;
    optionsButton.setAttribute("aria-expanded", String(shouldOpen));
  });
  deleteButton.addEventListener("click", () => {
    closeOptionsMenus();
    optionsButton.focus();
    pendingPanelDeletion = { panel, panelId };
    deleteDialogMessage.textContent =
      `Abfahrtstafel für ${getPanelDisplayName(panel)} entfernen?`;
    deleteDialog.showModal();
  });
  settingsButton.addEventListener("click", () => {
    closeOptionsMenus();
    optionsButton.focus();
    pendingPanelSettings = panel;
    panelSettingsStopName.textContent = `Einstellungen für ${panel.dataset.name}`;
    displayNameInput.value = panel.dataset.displayName || "";
    displayNameInput.placeholder = panel.dataset.name;
    travelTimeInput.value = panel.dataset.travelTimeMinutes || "0";
    panelRawDataLink.href = buildRequestUrl(
      panel.dataset.dhid,
      getPanelRequestSettings(panel),
    ).href;
    const vehicleTypes = getPanelVehicleTypes(panel);
    for (const [type, input] of Object.entries(panelVehicleTypeInputs)) {
      input.checked = vehicleTypes[type];
    }
    updateTravelTimeOutput();
    panelSettingsDialog.showModal();
    displayNameInput.focus();
  });
  dragHandle.addEventListener("dragstart", (event) => {
    draggedPanelId = panelId;
    panel.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", panelId);
  });
  dragHandle.addEventListener("dragend", () => {
    draggedPanelId = null;
    panel.classList.remove("is-dragging");
    panelGrid
      .querySelectorAll(".drag-over")
      .forEach((item) => item.classList.remove("drag-over"));
  });

  if (persist) {
    savePanelOrder();
  }
  refreshPanel(panel, station);
  return true;
}

document.addEventListener("click", (event) => {
  if (!event.target.closest(".options-menu")) {
    closeOptionsMenus();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") {
    return;
  }
  const openDropdown = panelGrid.querySelector(
    ".options-dropdown:not([hidden])",
  );
  if (openDropdown) {
    const optionsMenu = openDropdown.closest(".options-menu");
    closeOptionsMenus();
    optionsMenu.querySelector(".options-button").focus();
  }
});

panelGrid.addEventListener("dragover", (event) => {
  if (!draggedPanelId) {
    return;
  }
  const target = event.target.closest(".departure-card");
  if (!target || target.dataset.panelId === draggedPanelId) {
    return;
  }
  event.preventDefault();
  panelGrid
    .querySelectorAll(".drag-over")
    .forEach((item) => item.classList.remove("drag-over"));
  target.classList.add("drag-over");
});

panelGrid.addEventListener("drop", (event) => {
  if (!draggedPanelId) {
    return;
  }
  const target = event.target.closest(".departure-card");
  const dragged = [...panelGrid.children].find(
    (panel) => panel.dataset.panelId === draggedPanelId,
  );
  if (!target || !dragged || target === dragged) {
    return;
  }
  event.preventDefault();
  const panels = [...panelGrid.children];
  if (panels.indexOf(dragged) < panels.indexOf(target)) {
    target.after(dragged);
  } else {
    target.before(dragged);
  }
  target.classList.remove("drag-over");
  savePanelOrder();
});

function hideLocationOptions() {
  locationOptions.replaceChildren();
  locationOptions.hidden = true;
  locationSearch.setAttribute("aria-expanded", "false");
  locationSearch.removeAttribute("aria-activedescendant");
  locationMatches = [];
  activeLocationOption = -1;
}

function chooseLocation(station) {
  selectedLocationData = station;
  locationSearch.value = station.name;
  hideLocationOptions();
  confirmLocationButton.disabled = false;
  selectedLocation.hidden = false;
  selectedLocation.textContent = `${station.name} · ${station.dhid}`;
  dialogStatus.classList.remove("error");
  dialogStatus.textContent = "Haltestelle ausgewählt.";
}

function setActiveLocationOption(index) {
  activeLocationOption = index;
  for (const [optionIndex, option] of [...locationOptions.children].entries()) {
    const active = optionIndex === activeLocationOption;
    option.setAttribute("aria-selected", String(active));
    if (active) {
      locationSearch.setAttribute("aria-activedescendant", option.id);
    }
  }
}

function updateLocationOptions() {
  selectedLocationData = null;
  confirmLocationButton.disabled = true;
  selectedLocation.hidden = true;
  dialogStatus.classList.remove("error");
  hideLocationOptions();

  const query = locationSearch.value.trim().toLocaleLowerCase("de");
  if (query.length < 3) {
    dialogStatus.textContent = "Gib mindestens 3 Zeichen ein, um zu suchen.";
    return;
  }

  locationMatches = stations
    .filter((station) => station.normalized.startsWith(query))
    .sort((left, right) =>
      left.name.localeCompare(right.name, "de", { sensitivity: "base" }) ||
      left.dhid.localeCompare(right.dhid),
    );
  if (locationMatches.length === 0) {
    dialogStatus.textContent = "Keine passenden Haltestellen gefunden.";
    return;
  }

  locationOptions.replaceChildren(
    ...locationMatches.map((station, index) => {
      const option = createElement("button", "location-option");
      option.type = "button";
      option.id = `location-option-${index}`;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      option.addEventListener("pointerdown", (event) => event.preventDefault());
      option.addEventListener("click", () => chooseLocation(station));
      option.append(
        createElement("span", "", station.name),
        createElement("span", "location-option-dhid", station.dhid),
      );
      return option;
    }),
  );
  locationOptions.hidden = false;
  locationSearch.setAttribute("aria-expanded", "true");
  dialogStatus.textContent = `${locationMatches.length} passende Haltestellen.`;
}

function resetAddDialog() {
  selectedLocationData = null;
  locationSearch.value = "";
  confirmLocationButton.disabled = true;
  selectedLocation.hidden = true;
  dialogStatus.classList.remove("error");
  dialogStatus.textContent = "Gib mindestens 3 Zeichen ein, um zu suchen.";
  hideLocationOptions();
}

addButton.addEventListener("click", () => {
  resetAddDialog();
  if (panelGrid.childElementCount >= MAX_PANELS) {
    showPanelLimitDialog();
    return;
  }
  addDialog.showModal();
  locationSearch.focus();
});

cancelDialogButton.addEventListener("click", () => addDialog.close());
closeDialogButton.addEventListener("click", () => addDialog.close());
closePanelLimitDialogButton.addEventListener("click", () =>
  panelLimitDialog.close(),
);
dismissPanelLimitDialogButton.addEventListener("click", () =>
  panelLimitDialog.close(),
);
panelLimitDialog.addEventListener("click", (event) => {
  if (event.target === panelLimitDialog) {
    panelLimitDialog.close();
  }
});
addDialog.addEventListener("click", (event) => {
  if (event.target === addDialog) {
    addDialog.close();
  }
});
addDialog.addEventListener("close", resetAddDialog);

addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!selectedLocationData) {
    dialogStatus.classList.add("error");
    dialogStatus.textContent = "Wähle zuerst eine Haltestelle aus den Vorschlägen aus.";
    return;
  }
  if (!createPanel(selectedLocationData)) {
    addDialog.close();
    showPanelLimitDialog();
    return;
  }
  addDialog.close();
});

locationSearch.addEventListener("input", updateLocationOptions);
locationSearch.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" && locationMatches.length > 0) {
    event.preventDefault();
    setActiveLocationOption((activeLocationOption + 1) % locationMatches.length);
  } else if (event.key === "ArrowUp" && locationMatches.length > 0) {
    event.preventDefault();
    setActiveLocationOption(
      activeLocationOption <= 0
        ? locationMatches.length - 1
        : activeLocationOption - 1,
    );
  } else if (event.key === "Enter" && activeLocationOption >= 0) {
    event.preventDefault();
    chooseLocation(locationMatches[activeLocationOption]);
  }
});
locationSearch.addEventListener("blur", hideLocationOptions);
openSettingsButton.addEventListener("click", () => settingsDialog.showModal());
closeSettingsButton.addEventListener("click", () => settingsDialog.close());
doneSettingsButton.addEventListener("click", () => settingsDialog.close());
settingsDialog.addEventListener("click", (event) => {
  if (event.target === settingsDialog) {
    settingsDialog.close();
  }
});
closeDeleteDialogButton.addEventListener("click", () => deleteDialog.close());
cancelDeleteButton.addEventListener("click", () => deleteDialog.close());
confirmDeleteButton.addEventListener("click", () => {
  if (pendingPanelDeletion) {
    removePanel(pendingPanelDeletion.panel, pendingPanelDeletion.panelId);
  }
  deleteDialog.close();
});
deleteDialog.addEventListener("close", () => {
  pendingPanelDeletion = null;
});
deleteDialog.addEventListener("click", (event) => {
  if (event.target === deleteDialog) {
    deleteDialog.close();
  }
});
closePanelSettingsButton.addEventListener("click", () =>
  panelSettingsDialog.close(),
);
cancelPanelSettingsButton.addEventListener("click", () =>
  panelSettingsDialog.close(),
);
panelSettingsDialog.addEventListener("click", (event) => {
  if (event.target === panelSettingsDialog) {
    panelSettingsDialog.close();
  }
});
panelSettingsDialog.addEventListener("close", () => {
  pendingPanelSettings = null;
  displayNameInput.value = "";
});
panelSettingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!pendingPanelSettings) {
    return;
  }

  const panel = pendingPanelSettings;
  panel.dataset.displayName = displayNameInput.value.trim();
  panel.dataset.travelTimeMinutes = travelTimeInput.value;
  const previousVehicleTypes = getPanelVehicleTypes(panel);
  const vehicleTypes = {};
  for (const [type, input] of Object.entries(panelVehicleTypeInputs)) {
    const dataKey = `show${type[0].toUpperCase()}${type.slice(1)}`;
    panel.dataset[dataKey] = String(input.checked);
    vehicleTypes[type] = input.checked;
  }
  const vehicleTypesChanged = Object.keys(VEHICLE_TYPE_IDS).some(
    (type) => previousVehicleTypes[type] !== vehicleTypes[type],
  );
  updatePanelReachability(panel);
  const displayName = getPanelDisplayName(panel);
  panel.querySelector(".station-heading h3").textContent = displayName;
  panel
    .querySelector(".drag-handle")
    .setAttribute("aria-label", `${displayName} neu anordnen`);
  panel
    .querySelector(".refresh-button")
    .setAttribute("aria-label", `Abfahrten für ${displayName} aktualisieren`);
  panel
    .querySelector(".options-button")
    .setAttribute("aria-label", `Optionen für ${displayName}`);
  savePanelOrder();
  if (vehicleTypesChanged) {
    refreshPanel(panel, { dhid: panel.dataset.dhid, name: panel.dataset.name });
  }
  panelSettingsDialog.close();
});
panelRawDataLink.addEventListener("click", () => {
  if (!pendingPanelSettings) {
    return;
  }
  const vehicleTypes = Object.fromEntries(
    Object.entries(panelVehicleTypeInputs).map(([type, input]) => [
      type,
      input.checked,
    ]),
  );
  panelRawDataLink.href = buildRequestUrl(pendingPanelSettings.dataset.dhid, {
    ...settings,
    vehicleTypes,
  }).href;
});
travelTimeInput.addEventListener("input", updateTravelTimeOutput);
closeDepartureHintsButton.addEventListener("click", () =>
  departureHintsDialog.close(),
);
departureHintsDialog.addEventListener("click", (event) => {
  if (event.target === departureHintsDialog) {
    departureHintsDialog.close();
  }
});
closeDepartureWarningsButton.addEventListener("click", () =>
  departureWarningsDialog.close(),
);
departureWarningsDialog.addEventListener("click", (event) => {
  if (event.target === departureWarningsDialog) {
    departureWarningsDialog.close();
  }
});
queryLimitInput.addEventListener("change", handleQueryLimitChange);
queryLimitInput.addEventListener("input", updateQueryLimitOutput);
showCancelledInput.addEventListener("change", () => {
  settings = { ...settings, showCancelled: showCancelledInput.checked };
  saveSettings();
  refreshAllPanels();
});
apiKeyInput.addEventListener("input", () => {
  settings = { ...settings, apiKey: apiKeyInput.value };
  saveSettings();
  updateApiKeyWarning();
});
async function start() {
  restoreSettings();
  const savedPanels = readSavedPanels();
  if (savedPanels.length > MAX_PANELS) {
    showAppAlert(
      `Es können höchstens ${MAX_PANELS} Abfahrtstafeln angezeigt werden. Die ersten ${MAX_PANELS} gespeicherten Tafeln wurden geladen.`,
    );
  }
  savedPanels
    .slice(0, MAX_PANELS)
    .forEach((station) => createPanel(station, false));

  try {
    setStationStatus(true, "Haltestellendaten werden geladen…");
    stations = await loadStationIndex();
    addButton.disabled = false;
    setStationStatus(false, `${stations.length.toLocaleString("de-DE")} Haltestellen verfügbar`);
  } catch (error) {
    console.error("Haltestellendaten konnten nicht geladen werden:", error);
    setStationStatus(
      false,
      "Haltestellendaten konnten nicht geladen werden. Erzeuge stations.js erneut.",
      true,
    );
  }
}

start();
