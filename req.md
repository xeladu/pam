# Departure Monitor

This is a JS-powered progressive web app to show timetables of locations for public transport.

# Design

- Responsive website
- Modern design
- Uses loading spinners, animations, effects to feel vibrant

# User flow

On the website, the user sees all entered locations with their timetables arranged in panels inside a grid that uses the entire screen width and scrolls only vertically. 
To create a new panel, there is a button that opens a popup to enter a location. It uses autocompletion to propose valid names based on zhv.csv (name column). When the user
selects an entry and confirms, a new panel is added to the grid and the timetable is shown. Suggestions show both the name and DHID so locations with duplicate names can be distinguished. Suggestions are ordered by name.
There is a refresh button/option per panel to query the latest results
Each panel can be refreshed no more than once every 10 seconds; its refresh button remains disabled during that interval.
Panels can also be deleted by the user.
Panels can be reordered by drag and drop.
Panels can be collapsed and expanded.

# Timetable query

- base url for requests is https://efa-bw.de/nvbw/XML_DM_REQUEST?common_macro=dm&type_dm=any&name_dm={dhid}&itdDate={date}&itdTime={time}&mode=direct&useRealtime=1&outputFormat=rapidJSON&limit={limit}&excludedMeans=checkbox{exclusions}
- replace {dhid} with the corresponding dhid from the user-entered location that matches the name entry in zhv.csv
- replace {time} with HHmm of current date
- replace {date} with YYMMdd of current date
- replace {limit} with the global query limit, from 5 to 30 (default 10)
- display the following stop events details
  - transportation name, origin, and destination
  - if hints are present, show the first hint's content with a warning icon below the origin and destination
  - a mode icon for bus, train, S-Bahn, U-Bahn, Stadtbahn, or tram at the start of the row; hovering shows the product label
  - departure time planned (HH:mm format)
  - departure time estimated (HH:mm format) below the planned time; show its difference from the planned time with + for delays or - for earlier departures (differences below 1 minute are on time), and omit both if not included
  - if a departure is cancelled, use strike through 
- {exclusions} contains vehicle types to be excluded from the search. It is denoted by `&exclMOT_<ID>`. The following table explains all IDs

| ID | Name |
| --- | --- |
|0| Zug|
|1| S-Bahn|
|2| U-Bahn|
|3| Stadtbahn|
|4| Straßenbahn|
|5| Stadtbus|
|6| Regionalbus|
|7| Schnellbus|
|8| Seil-/Zahnradbahn|
|10| AST/Rufbus|
|11| Schwebebahn|
|12| Flugzeug|
|13| Regionalzug (z.B. IRE, RE und RB)|
|14| Nationaler Zug (z.B. IR und D)|
|15| Internationale Zug (z.B. IC und EC)|
|16| Hochgeschwindigkeitszüge (z.B. ICE)|
|17| Schienenersatzverkehr|
|18| Schuttlezug|
|19| Bürgerbus|

- The user can filter in the UI. It will be translated as follows

| Selection option | Corresponding IDs |
| Trains | 0, 13, 14, 15, 16, 17, 18 |
| S-Bahn | 1 |
| Stadtbahn | 2, 3, 4, 8, 11 | 
| Bus | 5, 6, 7, 10, 19 |

- ID 12 should always be excluded

# Technical requirements

- The website should run with browser JavaScript only; it must not require Node.js or a local server at runtime.
- The website should work when `index.html` is opened directly.
- Generate a companion `stations.js` data file from `zhv.csv`. It contains the station DHID and name pairs and is loaded by the page; the page must not ask the user to select the CSV.
- Show the website shell and a loading indicator while station data is loading; enable autocomplete when the data is ready.
- If `zhv.csv` changes, regenerate `stations.js`.
- Remember each entered location's name, DHID, and panel order, and restore them when reopened. Query timetables again instead of showing stale values.
- Persist global departure settings in browser storage and restore them when reopened.
- Location autocomplete requires at least 3 characters before it kicks in.
- Each timetable shows at most the configured query limit of upcoming departures.
- A Settings button in the top-right opens a dialog with global options: query limit from 5 to 30 (default 10) and whether cancelled departures are shown (default true). Changes refresh all open panels; cancelled departures are filtered from display when disabled.

# Browser/API constraint

- The timetable request is made directly from browser JavaScript. Verify that `efa-bw.de` permits cross-origin requests (CORS). If it does not, a browser-only page cannot call the API directly; resolve this before implementation rather than silently adding a server or proxy.

