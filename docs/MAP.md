# Map

The **Map** plugin shows the rows of a database as pins on a map (OpenStreetMap), from their coordinates. Keep a list
of places you'd like to visit, in France and elsewhere, and when you travel, see at a glance what is worth a detour
near you or near the town you're going to.

The places are rows of an ordinary Whispmind database: filter, sort, group or export them like any other database,
write notes and paste photos in each place's page, and share them like any other page.

## Turning it on

An administrator turns on **Map** in **Administration › Plugins**. There is nothing else to set up: by default the map
uses OpenStreetMap's tiles and its Nominatim server to search addresses, both free for light use.

## The block

In a page, type `/map` (or `/carte`, `/karte`, `/mapa`, `/mappa`), then:

- **Create a "Places to visit" database here**: a database is added under the page, with a **Status** (To see / Seen),
  a **Place** (the coordinates), an **Address** and a **Country** for each place, and the usual **Tags** to sort
  places by kind (museum, nature, restaurant…);
- or **show a database that already has coordinates**: a column of the **Place** type, two number columns named
  **Latitude** and **Longitude** (or *Breitengrad* and *Längengrad*, *Enlem* and *Boylam*…), or a text column
  holding `48.85837, 2.29448` whose name says so. That is a name with the word *Coordinates*, *Geolocation* or *GPS* in it,
  or one that is just *Position*, *Location* or *Place* (*My location* and *Location link* are fine, *Job position* is not
  meant); the same goes for French, German (*Koordinaten*, *Standort*), Spanish, Italian, Turkish and Arabic names. Several of
  them can live side by side. A row is placed from the first one filled; coordinates among other words in a text count last. A place added
  from the map goes in the Place column if there is one, else in a text column named *Coordinates* or the like, else in
  *Latitude* and *Longitude*, and only without those in a text column named *Location* or *Place*. A pin that is moved is
  written in the Place column, or else where its coordinates were read from: a *Location* that says in words where a place
  is, beside its latitude and longitude, stays as it is.

The block then shows:

- **the map**, a pin per place, coloured by its status (the colours of the **Status** choices). A click on a pin shows
  its name, address, status, a link to its page, **Directions** (opens Google Maps, or its app on a phone) and
  **Move the pin**;
- **the search**: places of the list appear while you type. An address, a town or a monument is searched once you press
  **Enter** or **Search the address**, not before: what you type is only sent then. A found address moves the map there
  and offers to add it to the list. Coordinates and Google Maps or OpenStreetMap links can be pasted too, and are read at
  once in the browser. A link that holds no coordinates, such as a short one (`maps.app.goo.gl`), is not searched: open it,
  and paste the long address that the browser then shows;
- **Near me**: the map goes to where you are, and the list below shows what is around you (the browser asks first;
  Whispmind must be opened over **https**). Press it again to end it: the marker goes, the map stays where it is, and the
  list follows the map again;
- **Add a place**: click on the map where the place is (or right-click, or press long on a phone, without the
  button). Whispmind looks up what is there to name it; change the name if needed, pick the status, then
  **Add to the list**. The pin can be dragged to adjust it first. If the address can't be looked up, the card says why:
  **Try again**, or add the place without it;
- **the nearest places**, to your position once located, otherwise to the middle of the map, within 5 to 300 km or
  anywhere. To see what is near a town you're going to, search the town: the list follows the map;
- the chips **All / To see / Seen** to show only some statuses, **⤢** to show every place, and **⛶** for full screen;
- **Shows**: all places of the database, or the rows of one of its views, with that view's filters. So a page about one
  trip can show the places of that trip out of one long list. Whoever may edit the page chooses it under the map; everybody
  else reads the view's name there. A filter for *me* means the person looking. When the view is deleted, the map shows all
  places again and says so. A place added on the map that the view leaves out is added to the database, and a line says that
  it isn't shown here.

People who can only read the database see the map and the places, but can't add or move them.

A connected assistant can set all of this up as well: a column for places, the rows with their coordinates, and the map on a
page. See [Maps](MCP.md#maps) among its tools.

## The "Place" column

**Place** is a column type of its own: its cells keep coordinates as text (`48.85837, 2.29448`), which reads well
in a CSV export and in filters. Click a cell to search an address (with **Enter** or **Search the address**, as above),
use your position, or type or paste coordinates (a Google Maps link works). In a read-only cell, the coordinates open
the place on OpenStreetMap.

## Settings

| Setting | Use |
|---|---|
| **Map tiles** | Address of the map's images, with `{z}`, `{x}` and `{y}`. By default `https://tile.openstreetmap.org/{z}/{x}/{y}.png`. Any other provider (with your key in the address if it needs one) works the same way. |
| **Map credit** | The credit shown in a corner of the map, which most providers require. Empty: OpenStreetMap's. |
| **Address search (Nominatim)** | A Nominatim server, by default `https://nominatim.openstreetmap.org`. Whispmind calls it from the server, at most once a second (its rule), and remembers the answers for a day. When many people search at the same moment and the wait would be longer than five seconds, the search says so and can be tried again; each person can have two searches waiting. |
| **Contact email for the address search** | Optional: sent with each search, as Nominatim's rules ask heavy users, so they can reach you. |

If your server can't reach the Internet, the search won't work, but the map does as long as the browser reaches the
tiles.

## What others learn

- **The provider of the tiles** (OpenStreetMap by default): the browser loads them straight from there. So it learns the
  IP address of whoever looks at the map, the address of your Whispmind (not of the page) and the area shown. After
  **Near me** that is the area around the person. To keep this to yourself, set **Map tiles** to a server of your own.
- **The Nominatim server**: the text of an address search, or the point clicked to add a place, together with the
  language and the contact email, if set. The request comes from your server, so it doesn't learn whose it is.
- **Google Maps**: only when somebody opens **Directions**; the place they want to go to.

A view only chooses what this map shows. It hides nothing: whoever can open the database sees all its rows there.

**Near me** itself sends your position nowhere. It is saved only where you ask for it: when you add a place there, or
with **Use my position** in a cell. The browser keeps no copy of the addresses searched, neither for offline use nor in its
cache.

The map is drawn with [Leaflet](https://leafletjs.com) (BSD 2-Clause license), shipped with the plugin.
