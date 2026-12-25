# Sturdies Bay Bakery website

A static site (plain HTML, CSS and a little JavaScript, no build step) for
Sturdies Bay Bakery on Galiano Island, BC.

| File | What it is |
|---|---|
| `index.html` | The page: chart hero, coffee, menu, mural, the ferry crossing, visit details |
| `styles.css` | All styling |
| `config.js` | **Hours, Instagram and Facebook. Edit this to update the site.** |
| `flow.js` | Makes it one continuous journey: tells `styles.css` how far through each scene you are, so scenes melt into each other, and turns the menu light or dark to suit |
| `reel.js` | The coffee scene: plays the pictures in `images/reel/` as you scroll and fills in the motion between them |
| `images/reel/` | One folder per scene (`-tall` for phones held upright): numbered pictures, `motion.webp` (how things move from one picture to the next) and `info.json`. `front/` holds the coffee cup as its own layer |
| `images/menu/` | The three menu photos, each in two sizes |
| `tools/reel/` | How those scenes were made: Blender models, surfaces cut from photos (`textures.py`), beans dropped with physics (`settle.py`), camera moves (`plan.py`), exact motion (`where.py`) and packing (`pack.py`). Not needed to run the site |
| `crossing.js` | The ferry crossing: moves through the views in `images/ferry/` as you scroll, builds the in-between views on the graphics chip, draws the ferry and its wake live in 3D, and places the labels |
| `images/ferry/` | The flight itself: `wide-sea/` for computers, `tall-sea/` for phones (every second frame, without the ferry), `flight.json` for camera and ferry positions, `terrain.bin` for land heights, `ferry.bin` for the 3D ferry. `wide/` and `tall/` have the ferry in the picture, for browsers that can't draw 3D |
| `tools/crossing/` | How the frames were made (Blender, satellite photo, terrain). Not needed to run the site |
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

The three lists (Breakfast, Coffee, Baking) are plain lines in `index.html`: look for
`menu-group` and copy, change or delete an `<li>`. Coffee has eight lines, which is about as
many as fit on a small phone.

## Pictures

The coffee scene and ferry flight are 3D renders. The latte and beans wear surfaces cut from free
Unsplash photos (listed in `tools/reel/textures.py`).

The orca in `images/orca/` is a real photo from Johnstone Strait, BC, by Winky (Wikimedia Commons, CC BY 2.0, so the credit on the page has to
stay). `tools/orca-layers.py` cut it into layers (the bay with the whale and two boats painted out, the whale, its splash) so the whale can
surface as you scroll. It is not a J pod whale.

The menu photos are stock photos from Unsplash, not the bakery's own food: breakfast 1539252554453-80ab65ce3586,
coffee 1510972527921-ce03766a1cf1, baking 1509365465985-25d11c17e812 (`https://images.unsplash.com/photo-<id>`).
To use real ones, save each as an upright webp 1500 and 840 pixels wide under a new name in `images/menu/` and
change the names in `index.html`.

Pictures are cached for a week, so put replacements under a new name or folder.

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
- Photos of the bakery and its own sandwiches, coffee and baking, to replace the stock ones on the menu
- Lunch items to list on the menu, and prices if wanted
- Confirm phone (250) 539-0094 and address 44 Madrona Drive
