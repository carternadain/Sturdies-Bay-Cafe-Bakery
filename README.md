# Sturdies Bay Bakery website

A static site (plain HTML, CSS and a little JavaScript, no build step) for
Sturdies Bay Bakery on Galiano Island, BC.

| File | What it is |
|---|---|
| `index.html` | The page: chart header, coffee, breakfast, baking, mural, the ferry crossing, visit details |
| `styles.css` | All styling |
| `config.js` | **Hours, Instagram and Facebook. Edit this to update the site.** |
| `chart.js` | Draws everything below the header as one sea chart: the water behind the page, the food and drink as islands, the whales, the ferry and its line, and the two maps. The water drifts slowly (`DRIFT` sets how fast) and is redrawn one small tile at a time, so scrolling stays smooth |
| `islands.js` | Land heights around Active Pass and the ferry's route, used by the two maps |
| `404.html` | Page shown for broken links (Vercel serves it automatically) |
| `og-image.png` | Image shown when the link is shared in texts and social apps |
| `favicon.svg`, `apple-touch-icon.png` | Browser tab and phone home-screen icons |
| `vercel.json` | Clean URLs and image caching on Vercel |

## Updating hours and social links

Open `config.js` and fill in `hours` (there's an example in the file),
`instagram` and `facebook`. Social links stay hidden until they're filled in.
Once hours are set, the site:

- shows an **Open now · until 3pm** / **Closed · opens 7am** badge in the menu bar,
  using island time (America/Vancouver)
- lists the hours in the Visit section, grouping days with the same times

## Editing the menu

The three lists (Coffee, Breakfast, Baking) are plain lines in `index.html`: copy, change or
delete an `<li>`. The page makes room by itself.

## The drawings

There are no pictures to download: `chart.js` draws everything in the browser. The food and drink are in the list
called `ISLES`, each with its shapes, colours and labels. They are guesses at what the bakery serves (the
sandwich has egg, cheese, tomato and lettuce), so correct them there.

The maps use real terrain, with the coastline taken from a Copernicus Sentinel-2 satellite picture (August 2025); the
credit in the footer has to stay. The scripts that fetched the data are in the git history
(`git show 4573618:tools/crossing/get.py`), along with the earlier photo and 3D versions of the site.

## Preview locally

```bash
python3 -m http.server 8080
```

## Deploy on Vercel

1. Import this GitHub repo at <https://vercel.com/new>.
2. Framework preset: **Other**. Leave the build command and root directory as they are.
3. Deploy.

The site lives at <https://sturdies-bakery.vercel.app>. If it moves to its own
domain, replace that address everywhere in `index.html` so link previews and
search results point to the right place.

## Still needed from the owners

- Real opening hours (goes in `config.js`)
- Instagram handle and Facebook page (go in `config.js`)
- A photo of the J pod mural, and confirmation it's OK to credit Tasli Shaw by name
- What goes in the breakfast sandwich and what baking is usually in, so the drawings match
- Lunch items to list on the menu, and prices if wanted
- Confirm phone (250) 539-0094 and address 44 Madrona Drive
