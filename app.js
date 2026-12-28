const API_URL = "https://webapi.vvo-online.de/dm";
const STOP_ID = "33000063"; // Dresden Mosenstraße
const REFRESH_INTERVAL_MS = 30000;
const DEPARTURE_LIMIT = 20;
const PLATFORM_FILTER = "1"; // "" oder null für alle Steige
const FETCH_LIMIT = PLATFORM_FILTER ? 80 : DEPARTURE_LIMIT;

const activeModes = new Set(["Tram", "Bus"]);

const clockEl = document.getElementById("clock");
const lastUpdatedEl = document.getElementById("last-updated");
const tbodyEl = document.getElementById("departures-body");
const errorBannerEl = document.getElementById("error-banner");
const refreshBtn = document.getElementById("refresh-btn");
const filterButtons = document.querySelectorAll(".filter-btn");

/**
 * Parst das VVO-Datumsformat wie "/Date(1735300000000+0100)/" in ein Date-Objekt.
 */
function parseVvoDate(dateStr) {
  if (!dateStr) return null;
  const match = dateStr.match(/\/Date\((\d+)([+-]\d{4})?\)\//);
  return match ? new Date(Number(match[1])) : null;
}

function formatTime(date) {
  if (!date) return "--:--";
  return date.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function updateClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getBadgeClass(mot) {
  if (mot === "CityBus" || mot === "PlusBus" || mot === "RegionalBus") return "bus";
  if (mot === "SuburbanRailway" || mot === "Train") return "sbahn";
  return "";
}

function showError(message) {
  errorBannerEl.textContent = message;
  errorBannerEl.classList.remove("hidden");
}

function clearError() {
  errorBannerEl.textContent = "";
  errorBannerEl.classList.add("hidden");
}

function renderDepartures(departures) {
  if (!departures || departures.length === 0) {
    tbodyEl.innerHTML = `
      <tr>
        <td colspan="6" class="loading-cell">Keine aktuellen Abfahrten gefunden.</td>
      </tr>
    `;
    return;
  }

  if (departures.length > 9) departures.length = 9;

  const now = Date.now();
  const rowsHtml = departures
    .map((dep) => {
      const scheduled = parseVvoDate(dep.ScheduledTime);
      const real = parseVvoDate(dep.RealTime) || scheduled;
      const isCancelled = dep.State === "Cancelled";

      const diffMinutes = real ? Math.round((real.getTime() - now) / 60000) : null;
      const inMinText = isCancelled
        ? "–"
        : diffMinutes === null
        ? "--"
        : diffMinutes <= 0
        ? "sofort"
        : diffMinutes;

      const delayMinutes =
        scheduled && real
          ? Math.round((real.getTime() - scheduled.getTime()) / 60000)
          : 0;

      let statusHtml = `<span class="status-pill status-ontime">Pünktlich</span>`;
      if (isCancelled) {
        statusHtml = `<span class="status-pill status-cancelled">Fällt aus</span>`;
      } else if (delayMinutes > 0) {
        statusHtml = `<span class="status-pill status-delayed">+${delayMinutes} min</span>`;
      } else if (delayMinutes < 0) {
        statusHtml = `<span class="status-pill status-ontime">${delayMinutes} min</span>`;
      }

      const timeHtml =
        delayMinutes !== 0 && !isCancelled
          ? `<span class="time-real">${formatTime(real)}</span><span class="time-sched">${formatTime(scheduled)}</span>`
          : `<span class="time-real">${formatTime(real)}</span>`;

      const platform = dep.Platform?.Name ? dep.Platform.Name : "–";
      const badgeClass = getBadgeClass(dep.Mot);

      const coming_soon = diffMinutes <= 5;
      return `
        <tr class="${isCancelled ? "cancelled" : ""}">
          <td class="col-line">
            <span class="${coming_soon && !isCancelled ? "status-dot-on" : "status-dot-off"}" aria-label="Live"></span>
            <span class="line-badge ${badgeClass}">${dep.LineName}</span>
          </td>
          <td class="col-dir">${dep.Direction}</td>
          <!-- <td class="col-platform">${platform}</td> -->
          <td class="col-time">${timeHtml}</td>
          <td class="col-in">${inMinText}</td>
          <td class="col-status">${statusHtml}</td>
        </tr>
      `;
    })
    .join("");

  tbodyEl.innerHTML = rowsHtml;
}

function filterByPlatform(departures, platformName) {
  if (!platformName) return departures;
  const target = String(platformName).trim().toLowerCase();

  return departures.filter((dep) => {
    const name = dep.Platform?.Name ? String(dep.Platform.Name).trim().toLowerCase() : "";
    return name === target;
  });
}

async function fetchDepartures() {
  if (activeModes.size === 0) {
    renderDepartures([]);
    return;
  }

  try {
    clearError();
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stopid: STOP_ID,
        limit: DEPARTURE_LIMIT,
        isarrival: false,
        shorttermchanges: true,
        mot: Array.from(activeModes),
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP-Fehler ${response.status}`);
    }

    const data = await response.json();
    if (data.Status?.Code && data.Status.Code !== "Ok") {
      throw new Error(data.Status.Message || "API-Fehler");
    }

    const filtered = filterByPlatform(data.Departures || [], PLATFORM_FILTER).slice(
        0,
        DEPARTURE_LIMIT
        );
    renderDepartures(filtered);
    lastUpdatedEl.textContent = `Stand: ${formatTime(new Date())} Uhr`;
  } catch (err) {
    showError(`Fehler beim Laden der Abfahrten: ${err.message}`);
    lastUpdatedEl.textContent = "Aktualisierung fehlgeschlagen";
  }
}


// Start
updateClock();
setInterval(updateClock, 1000);
fetchDepartures();
setInterval(fetchDepartures, REFRESH_INTERVAL_MS);