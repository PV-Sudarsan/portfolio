# Sudarsan P, portfolio

One page with two views. The 3D view is a film: scrolling flies a camera through a night city of servers, from the entry under the ring, through the years of building, the attack and the shield of December 2025, to the security work, the projects, the perfect score and the return in front of the name. The flat view has the same words with its own design. The button at the top right switches between them.

Visitors start in 3D. The flat view opens by itself on devices that cannot draw 3D, for people who asked their device for less motion, and when 3D takes too long to load. Phones get a lighter version of the 3D.

## Change the words

Everything on the page comes from `content/site.ts`. An empty text is left out on the page.

| What | Where |
| --- | --- |
| Job title | `security.title`. A plain description is shown while it is empty |
| Jobs and dates | `route.stations` |
| Contact | `contact` |
| Links to live projects | `link` on each project. Projects without one show no button |
| The site's address | `url` |

The longer wording for the PDF is in `content/resume.ts`. After changing either file, run `npm run resume`.

## Run it

Needs Node 20 or newer.

```sh
npm install
npm run dev          # http://localhost:3000, for working on it
npm run build        # the finished site, in out/
npm start            # look at the finished site, on this machine only
HOST=192.168.1.10 npm start # the same for others on the network: put this machine's own address here
```

To see how fast the 3D view runs on a device, open the site there with `/?speed` at the end of the address. It plays the film by itself for a short while and then shows the numbers. Visitors never see this page unless they type the address.

| Command | What it does |
| --- | --- |
| `npm run check` | Opens the finished site in a browser with its security headers and tests both views: errors, links, keyboard, contrast, small screens, reduced motion, no JavaScript, loading speed |
| `npm run typecheck`, `npm run lint` | Code checks |
| `npm run resume` | Writes `public/Sudarsan-P-Resume.pdf` |
| `npm run pictures` | Writes the link preview picture and the icons |

`check`, `resume` and `pictures` need the Chromium that Playwright downloads: `npx playwright install chromium`. If it complains about missing system libraries, `npx playwright install-deps chromium` installs them. Without the rights to install anything, unpack the missing libraries under `.preview/syslibs/root/` and the tools will use those.

None of the tools needs a graphics card. If Mesa's libraries are there (packages `libegl-mesa0`, `libegl1` and `libgles2` under `.preview/syslibs/root/`, and `libgl1-mesa-dri` on the system), they draw the 3D view with Mesa, which is three to four times faster than the renderer inside Chromium. `RENDERER=swiftshader` in front of a command asks for the slow one, as a second opinion.

## Put it online

`npm run build` writes plain files to `out/`. Any static host can serve them.

- **Cloudflare Pages or Netlify:** build command `npm run build`, output folder `out`. The security headers in `out/_headers` are picked up by themselves.
- **nginx:** copy `out/` to the server and `deploy/nginx-headers.conf` to `/etc/nginx/snippets/`, then start from `deploy/nginx.conf`.
- **S3 and CloudFront:** upload `out/`, and add the headers from `deploy/nginx-headers.conf` as a response headers policy.

The build rewrites the header files each time, because the content security policy names the one inline script by its fingerprint. Always publish the headers and the pages of the same build together.

The site loads nothing from other companies: no analytics, no trackers, no outside fonts. It sets no cookies. In the browser it remembers which view was chosen and, until the tab is closed, that the entry has been shown and where in the film the visitor was.

## How it is put together

```
content/site.ts            every word and link
app/globals.css            colours, type, header, curtain, open project
app/flat.css               the flat view
app/film.css               how the words sit over the 3D view
app/paper.css              the page on paper, the same for both views
components/sections/       the page itself, shared by both views
components/flat/           drawings that only the flat view shows
components/hud/            header, scroll tracking, curtain, project panel
components/world/          the 3D film
  Director.tsx             turns the scroll position into camera, light and timed moments
  shots/                   one camera position per stop, and the way into it
  scenes/                  one file per scene
  title.ts                 where camera, name and photo stand in the first and the last picture
  Pace.tsx                 draws less when a machine is too slow
lib/stops.ts               the order of the stops
lib/entry.ts               the beats of the entry, the score and the ending
lib/synth.ts, lib/audio.ts the sound, made in code. Off until someone turns it on
```

A stop is an element with `data-stop`. When it is centred on screen, the camera is exactly at the shot with the same number.

To look at a change without building the site:

```sh
tools/page.sh --view flat --at top,security --size 1440x900,390x664   # the page, in either view
tools/shot.sh --t 0,5,11 --mode full                                  # frames of the film
```

In `page.sh`, `--at` takes section names, distances in pixels, or `stop0` to `stop23` for the stops of the film. Add `--contrast` to measure every line of text against what is really behind it.

Pictures land in `.preview/`.

Other tools, for when something changes:

```sh
tools/check.sh flat phone          # only some parts of the check: files flat phone calm plain film speed
node tools/habits.mjs              # what people do besides scrolling: full screen, reload, Back, keys, menu, printing, large letters
node tools/sweep.mjs               # runs the film's logic up and down and lists everything that jumps from one frame to the next
node tools/broken.mjs              # after changing a shader: finds pixels that turn a real graphics card's screen white
node tools/flashes.mjs             # counts flashes in the big moments. More than three in a second can harm people
node tools/listen.mjs              # draws every sound and measures how loud it is
node tools/outline.mjs             # after changing the photo: finds its outline, for the light from behind
```

## Credits

Letters: [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Anek Latin](https://github.com/EkType/Anek), both under the SIL Open Font License (`app/fonts/OFL.txt`). Everything else you see and hear is drawn or generated by the code in this folder. The photo is Sudarsan's own.
