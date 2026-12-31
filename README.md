# williamnash.github.io

Personal site, built by GitHub Pages from `master` with Jekyll. No theme gem: the layout lives in `_layouts/`, `_includes/` and `public/css/site.css`.

- Pages: `index.html` (home), `professional.md` (Work), `writing.md`, `personal.md`
- Layout: a slim top bar (`_includes/topbar.html`), then two columns shared by every page: titles and dates on the left, detail on the right. Contact links are in the footer (`_includes/contact.html`). Colours and widths are tokens at the top of `public/css/site.css`
- Side projects on Home: rows in `index.html`. `images/mandelflow.jpg` was drawn by the explorer at 64 samples per pixel (centre -0.743643887037151 + 0.131825904205330i, width 6e-5)
- Mandelbrot explorer: `mandelbrot.html` and `public/js/mandelbrot.js`, adapted from `explore.html` in the mandelflow repo without its unfinished deep-zoom mode
- Photo at the top of Home: `images/home.jpg`, 2400 px wide, plus the phone copy `images/small/home.jpg` made by `_tools/photos.py`. If you change it, update the alt text and size in `index.html` and rerun `_tools/og.py`
- Experience uses `<ul class="rows">`: each `<li class="row">` holds a `<div class="role">` (dates, title, organisation) and then the detail. kramdown definition lists line up with the same two columns
- Posts: `_posts/`; `image:` in a post's front matter is its photo on the Writing page. The permalink in `_config.yml` keeps the original `/posts/YYYY-M-D-slug/` URLs
- Resume: the link always points at `assets/wnash-resume.pdf`. After changing the resume, run `python3 _tools/resume.py` to rebuild it from the resume repo, read the changes it prints, and commit
- Contact links, and whether a Resume link shows, are set under `author` and `resume` in `_config.yml`
- Link-preview image: `images/og.jpg` (1200×630), made by `python3 _tools/og.py` with headless Chrome from the site's own colours and Home photo. Regenerate it if the name, title, colours or domain change
- Photos: keep them at most 2000 px on the long edge (`sips -Z 2000 -s formatOptions 80 photo.jpg`), with lowercase extensions, since Pages is case-sensitive. The gallery and Writing cards load small copies from `images/small/`, made by `_tools/photos.py`, which also strips camera metadata; mark portrait photos `:tall` in the list in `personal.md`

Preview locally: `jekyll serve` (Jekyll 3.x; GitHub Pages runs 3.10), then open http://localhost:4000.

Layout originally adapted from [Hyde](https://github.com/poole/hyde) by Mark Otto (MIT, see `LICENSE.md`).
