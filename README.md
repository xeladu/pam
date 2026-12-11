# PAM: Persönlicher Abfahrtsmonitor

PAM is a browser-based departure monitor for public transport stops. It retrieves live timetable data from the Baden-Wuerttemberg EFA endpoint and displays departures in configurable panels.

## Features

- Search stops by name with autocomplete; suggestions include the stop DHID to distinguish duplicate names.
- Display planned and estimated departure times, delays, route details, service notices, and cancellations.
- Add up to five stop panels, then reorder, collapse, refresh, or remove them.
- Configure the number of upcoming departures (5-30) and whether cancelled departures are shown.
- Filter services by train, S-Bahn, Stadtbahn, and bus categories.
- Retain panels and settings in browser storage between visits.
- Install as a progressive web app when served from a supported web origin.

## Limitations

- Real-time information is only available in the Baden-Württemberg region
- Only German stations are available

## Run

Open `index.html` in a modern browser. No build step, Node.js, or server is required at runtime. The app shell and stop index load locally; live departures require an internet connection and browser access to `efa-bw.de`.

For service-worker and installable PWA support, serve the static files from `localhost` or an HTTPS origin. Browsers do not enable service workers for pages opened with `file://`.

## Data and files

| File | Purpose |
| --- | --- |
| `index.html` | Application markup, styles, and settings dialogs |
| `app.js` | Autocomplete, panel behavior, settings persistence, and timetable requests |
| `stations.js` | Browser-loadable stop index as `window.STATION_DATA` pairs of DHID and name |
| `zhv.csv` | Source stop data used to maintain the station index |
| `service-worker.js` | Caches the application shell for supported offline/PWA use |
| `manifest.webmanifest` | PWA name, display mode, theme, and icon metadata |
| `icon.svg` | Application icon |

When stop data changes, update `stations.js` to match `zhv.csv`; the page loads `stations.js` directly and does not parse the CSV at runtime.

## Settings and privacy

Panel selections, panel order, display preferences, and the API-key field are stored in this browser's `localStorage`. This data is not synchronized to an account. The API key is stored as plain browser storage, not encrypted. The current timetable requests do not send the stored key in a request header.

Timetable data is requested directly from [EFA-BW](https://efa-bw.de). Browser access depends on the endpoint allowing cross-origin requests (CORS).