# Blog refresh worklist

**Created:** 3 December 2026
**Revised:** 3 December 2026 — reordered around qualified traffic rather than reach
**Owner:** Matthew (editorial). No article copy is written by an agent.
**Scope:** every published blog post in Directus, in editing priority order.
**Data:** Search Console 1 Aug 2025 – 29 Nov 2026 (`pnpm run seo:gsc`,
`pnpm run seo:triage`) and Umami 1 Sep – 3 Dec 2026.

---

## 1. Objective

The blog exists to bring people who want eco, sustainable, ethical and
alternative travel into the directory, and then to an account or the newsletter.

**Reach is not the goal.** A post that adds 300 clicks a month from city-break
shoppers is worth less than a post that adds 30 clicks from people looking for
an animal sanctuary. This document is ordered on that basis, not on impressions.

---

## 2. What the funnel actually says

### Engagement is poor

Umami, 1 September – 3 December 2026:

| Metric | Value |
|---|---|
| Visits | 8,355 |
| Unique visitors | 7,967 |
| Bounce rate | **85.5%** |
| Average visit | **22 seconds** |
| Pages per visit | 1.18 |

People arrive, read one page for twenty seconds and leave. Whatever the blog is
doing, it is not currently creating intent.

### The directory traffic we can see is tiny

Events in the same period:

| Event | Count |
|---|---|
| `project_click` | 19 |
| `stay_click` | 4 |
| `member_signup` | 2 |
| `newsletter_signup` | **not reported** |
| `outbound_click` | 22 |

Of the 19 project clicks, **8 came from on-site search** and only 2 from blog
posts (`oslo-in-winter`, `amazing-less-explored-places`). Of the 4 stay clicks,
1 came from a blog post (`is-lille-worth-visiting`).

**These numbers only count card clicks.** `project_click` and `stay_click` fire
from `ProjectCard`, `CompactListingCard`, `ListingEmbed` and `/search/` — not
from a plain `<a>` inside a post body. That means the 29 project links in
`responsible-travel-uk-15-places` generate no events at all, and neither does any
other in-body link to a listing.

So the honest reading is not "the blog sends no traffic" — it is **"the blog's
contribution is invisible"**. Instrumenting body links (one delegated listener on
`a[href*="/projects/"], a[href*="/stays/"]`) is a prerequisite for judging any of
this work. Until then, only the directory's own performance is measurable, and it
is measurably good.

### The mission demand is real, but the directory is capturing it

Queries containing mission language, 16 months:

| Query family | Queries | Impressions | Clicks | CTR |
|---|---:|---:|---:|---:|
| sanctuary | 352 | 10,766 | 91 | 0.85% |
| animal | 274 | 9,306 | 110 | 1.18% |
| vegan / plant-based | 2,013 | 123,448 | 1,368 | 1.11% |
| carbon | 201 | 13,590 | 9 | 0.07% |
| sustainable | 163 | 4,337 | 2 | 0.05% |
| ethical | 18 | 1,173 | 0 | 0.00% |
| regenerative | 21 | 4,915 | 0 | 0.00% |

The split between directory and blog is stark:

| Page | Mission impressions | Clicks | CTR |
|---|---:|---:|---:|
| `/stays/wildside-exotic-rescue/` | 6,252 | 95 | **1.5%** |
| `/projects/farm-animal-refuge/` | 749 | 6 | 0.8% |
| `/projects/northern-beaches-clean-up-crew/` | 586 | 7 | 1.2% |
| `/stays/kind-animal-sanctuary-chiang-dao/` | 575 | 8 | 1.4% |
| `/blog/carbon-offsetting-apps-for-travel/` | 13,626 | 9 | **0.1%** |
| `/blog/2026-travel-trends-regenerative/` | 6,609 | 0 | 0.0% |

Directory pages convert at 0.8–1.5%. Blog pages on the same subject convert at
0.0–0.1%. The difference is intent: a directory page answers "can I visit this
specific place", which is a decision. A blog post answers "what is carbon
offsetting", which is curiosity.

**Conclusion: the editorial job is not to write more about sustainability in the
abstract. It is to intercept people at the point of deciding where to go or what
to do, name real places, and route them to the listing.**

### The routing is switched off on the posts that need it most

The layout adds a "Places to give back in X" block when a post has
`destinations`. **23 of 71 posts have no destinations**, including most of the
mission-aligned ones:

`carbon-offsetting-apps-for-travel`, `tourism-leakage`,
`alternatives-to-airbnb-holiday-homes-rentals`,
`2026-travel-trends-regenerative`, `eco-friendly-travel-products`, `vegan-hotels`,
`eco-holiday-homes`, `hidden-climate-impact-of-travel`.

The block never renders on any of them. Only `responsible-travel-uk-15-places`
(4 destinations) has a working route. Fixing `destinations` is a one-minute data
change per post and it is the cheapest conversion work available.

---

## 3. Three kinds of traffic

Every post in this document is classified. The classification drives what to do
with it.

| Fit | What it looks like | Example queries | What to do |
|---|---|---|---|
| **Conversion** | Someone deciding where to go or what to do, with ethical intent | `animal sanctuary wye valley`, `vegan hotels`, `ethical tours`, `airbnb alternatives` | Rewrite for decision-stage intent, name real places, link to listings, fill `destinations` |
| **Adjacent** | Aligned values, not yet travel-planning | `vegan restaurants glasgow`, `eco friendly travel products` | Keep the traffic, add a route to stays and a newsletter CTA, do not over-invest |
| **Broad** | General travel research, no ethical intent | `is lille worth visiting`, `things to do in bedford` | Keep alive for reach and links; do the cheap metadata fixes only |

---

## 4. How to work through it

1. Do Tier 1 first. It is small, it is the only tier that changes the funnel,
   and most of it is data entry rather than writing.
2. For every post, set `seo.title` and `seo.meta_description` first. Unless the
   entry says to keep the H1, set `title` to the same wording: the layout uses
   `title` for the H1 and `seo.title` for the `<title>` tag.
3. **Fill `destinations` if it is empty.** This is what makes the listings block
   appear. Without it, the post cannot route anywhere.
4. **Pin `related_projects` / `related_stays`** where this document names
   specific listings. Pins override the automatic match and always render.
5. Add the headings and prose described. Every H2 should answer its own question
   in the first sentence — that is the sentence Google and AI answers lift.
6. Add any missing internal links. 60 of 71 posts already have in-body internal
   links, but most carry only one or two, and the editor stores them as absolute
   `https://giveback.guide/...` URLs.
7. Do not touch `published_at`. Only bump `updated_at` on a real change.
8. Re-run `pnpm run seo:triage` after four to six weeks and compare
   `recent_ctr` and `recent_position`.

Alt text is out of scope: it is handled separately, and `pnpm run seo:alts`
tracks the remaining 454 images.

---

# Tier 1 — conversion content

Six posts. These are the only blog pages that can change the funnel, because
they are about the things the directory contains. Five of the six have no
`destinations`, so the automatic listings block never renders on them. The sixth
has four destinations and already links out to 29 project pages — it is the model
the other five should follow.

## 1. 15 Places for Responsible Travel in the UK — `responsible-travel-uk-15-places`

**Situation.** 6,462 impressions and 30 clicks over 16 months (position 14.7),
improving: 1,751 impressions and 9 clicks in the last 90 days at position 12.8.
It is the best-built post on the site — **29 in-body links** to the projects,
stays and cafés it names, which is the model the other five Tier 1 posts should
follow. Its only weakness is that almost nobody reaches it, and the outbound
links are not instrumented (see §2).

**Why the current title misfires.** Three things, and the first is factual:

1. It excludes tours in a parenthetical, but the post includes two of them —
   Unseen Tours (walks led by vulnerably housed Londoners) and Uncomfortable
   Oxford (guided tours) — plus Migrateful, a cooking-class social enterprise.
   The title is wrong about its own contents, and so is the current description's
   "Skip the expensive tours."
2. It ranks position 49 for `ethical tours` (615 impressions), the biggest query
   in the set. **The phrase it excludes is the phrase people search.**
3. The parenthetical costs 15 characters and reads defensively. It is doing no
   work.

**What the data says to target.** This family is small — 231 queries and 9,481
impressions across the whole site in 16 months. Do not overreach.

| Query | Impressions | Position |
|---|---:|---:|
| `ethical tours` | 615 | 49.0 |
| `responsible travel uk` | 533 | 10.1 |
| `sustainable travel uk` | 204 | 20.2 |
| `responsible travel alternatives` | 145 | 8.7 |
| `responsible tourism in uk` | 79 | 3.5 |
| `responsible travel tours` | 67 | 20.0 |

`responsible travel uk` is the one winnable head term: position 10.1 is the
bottom of page one, so a modest relevance gain moves it. `ethical tours` is
bigger but sits at position 49 and is booking intent — **do not chase it.**
`sustainable travel uk` (20.2) is the secondary phrase worth having somewhere in
the copy.

**About a quarter of the impressions are AI prompts.** 50 of this post's 161
recorded queries are assistant-style ("…?. my location is united kingdom."),
carrying 848 impressions at a median position of 9.5 and zero clicks. They inflate
the impression count and make CTR look catastrophic. Judge the title on the 111
human queries.

**Fields to paste**

- `seo.title` **(54):** Responsible Travel in the UK: 15 Places That Give Back
- `seo.meta_description` **(154):** Fifteen places in the UK where your money
  stays local: animal sanctuaries, community cafés, rewilding projects and
  social-enterprise tours. Most are free.
- Change the H1 to match. The current one is the thing you dislike, and the H1
  is also the hero image's alt text.

**Alternative title**, if the one above feels too shaped: `15 Places in the UK
Where Your Money Stays Local` (48). It is more distinctive and ties directly to
the tourism-leakage argument, but gives up the `responsible travel uk` phrase and
so gives up the only head term you can realistically win.

**Headings to add**

- `Ethical places to visit in the UK at a glance` + a table: place, region, type,
  cost, whether booking is needed.
- `Animal sanctuaries you can visit in the UK`
- `Community projects, cafés and social enterprises`
- `Ethical tours and experiences in the UK` — this is the section that earns the
  tours language honestly, and it can sit alongside the title rather than
  contradicting it.
- `How we choose the places on this list` — the verification criteria. This is
  the E-E-A-T signal that justifies the whole directory.

**Conversion work (do this first, before any rewriting)**

- Fix the one broken link: `monkey-sanctuary-looe` now lives at
  `/projects/the-monkey-and-the-elephant/` and currently 404s.
- Pin the strongest three as `related_projects` so the automatic block cannot
  drift.
- Add a short line after the list pointing at the directory as a whole, since
  this post is the best demonstration of what the directory contains.

## 2. Carbon Footprint and Offsetting Apps — `carbon-offsetting-apps-for-travel`

**Situation.** 4,533 impressions in 90 days, position 8.3, CTR 0.53%, up 33%.
The largest mission-aligned audience in the blog, and 13,626 impressions across
mission queries with 9 clicks. The page sells "offsetting" but the demand is
"footprint" (`personal carbon footprint app`, 1,856 impressions at position
25.4; `carbon footprint app`, 1,574 at 23.6).

**Fields to paste**

- `seo.title` **(43):** 5 Best Carbon Footprint and Offsetting Apps
- `seo.meta_description` **(138):** Treeapp, Klima and Ecosia compared: which
  carbon footprint and offsetting apps actually work for travel, what they cost
  and what to avoid.

**Headings to add**

- `Carbon footprint apps vs carbon offsetting apps: what's the difference?`
- `Best carbon footprint tracker apps` — group the trackers separately. Three of
  the five apps you review are trackers, not offsetting schemes.
- `How to choose a carbon offsetting app that isn't greenwash`
- `What to do after you offset` — this is the conversion section. Link to
  low-carbon stays and rail-reachable trips in the directory.

**Conversion work.** Set `destinations`. Then pin two or three low-carbon stays
as `related_stays`.

## 3. Alternatives to Airbnb — `alternatives-to-airbnb-holiday-homes-rentals`

**Situation.** 2,767 impressions, 3 clicks, position 15.1, CTR 0.11%. Only 609
words. Ranks position 41 for `airbnb alternatives` and 47 for
`airbnb alternative uk`, but position 1.7 for `home and away holidays
alternatives` and 6.0 for `holidayhomes.com alternatives`.

**The pattern worth noticing.** The best-performing queries are **"alternatives
to [named platform]"** — people who have already decided to leave a mainstream
booking site. That is exactly the audience the directory wants.

**Fields to paste**

- `seo.title` **(42):** 6 Alternatives to Airbnb for Holiday Homes
- `seo.meta_description` **(127):** Plum Guide, Host Unusual and other Airbnb
  alternatives compared: what each is good for, what it costs and when it beats
  Airbnb.

**Headings to add**

- `Airbnb alternatives compared` + table: fees, countries covered, best for.
- `Alternatives to Airbnb if you want your money to stay local` — the ethical
  angle, linking to community homestays and social-enterprise stays.
- `Is there a vegan or eco-friendly alternative to Airbnb?`

**Conversion work.** Set `destinations` (or pin stays directly — this post is
not place-specific, so pins are better). Link to the community homestay listings.

## 4. Vegan Hotels and Hostels — `vegan-hotels`

**Situation.** 354 impressions, 1 click, position 9.9, CTR 0.28%, down 75%.
Title is **68 characters**, description **246**, and only 829 words. It ranks
position 19 for `vegan rooms` (968 impressions) and 13.5 for `what is a vegan
hotel`.

This is the most directly convertible post on the site: someone searching for a
vegan hotel is one click from a booking.

**Fields to paste**

- `seo.title` **(36):** How to Find Vegan Hotels and Hostels
- `seo.meta_description` **(138):** Where to find vegan-friendly hotels, hostels
  and homestays, what the certification actually means, and the platforms worth
  checking first.

**Headings to add**

- `What is a vegan hotel?` — direct definition first. 241 impressions at 13.5.
- `Vegan hotel booking platforms compared` + table.
- `Vegan and vegan-friendly stays you can book through Give Back Guide` — link
  to every vegan stay in the directory.

**Conversion work.** Set `destinations` or pin the vegan stays
(`the-base-vegan-retreat` and any others).

## 5. Eco Holiday Homes — `eco-holiday-homes`

**Situation.** Only 71 impressions in 90 days and 587 words. This is close to
dead, but it is the right subject and it takes an hour.

- `seo.title` **(43):** How to Find Unforgettable Eco Holiday Homes
- Add `What makes a holiday home genuinely eco-friendly?` with the criteria
  (renewable energy, water, local sourcing) and a `Green stays you can book`
  section linking to listings.
- Set `destinations` or pin stays.

If you would rather not spend the hour, park it. It will not lose anything.

## 6. Tourism Leakage — `tourism-leakage`

**Situation.** 4,415 impressions, 49 clicks, 1.11%, up from almost nothing. It is
an opinion piece performing better than expected, and it is the clearest
statement of why the directory exists.

- Keep the title. It is distinctive and it is not competing for a keyword.
- Add `What can travellers do about tourism leakage?` — a short, practical
  section linking to community-owned projects and homestays.
- Add `How to tell if your money stays local` — three checks.
- Set `destinations` (or pin community projects).

---

# Tier 2 — adjacent content

Aligned audiences, but not yet travel-planning. These are the biggest traffic
pool on the site (vegan queries alone: 123,448 impressions, 1,368 clicks). Keep
the traffic; add a route to the directory and a newsletter CTA; do not rewrite
from scratch.

## 7. Vegan & Vegetarian Restaurants in Liverpool — `best-vegan-restaurants-in-liverpool`

13,046 impressions, 187 clicks, position 8.5, CTR 1.43%, down 40%. One internal
link. "Vegetarian" appears nowhere in the title, yet
`vegetarian restaurant liverpool` converts at 1.7% and
`vegetarian restaurants liverpool` at 3.3%.

- `seo.title` **(59):** Tried & Tested: Vegan & Vegetarian Restaurants in Liverpool
- `seo.meta_description` **(133):** Eight tried and tested vegan and vegetarian
  restaurants in Liverpool, from Bundobust and Mowgli to Biffs burgers, with what
  to order.
- Headings: `The best vegan and vegetarian restaurants in Liverpool at a glance`
  + table; `Best vegetarian restaurants in Liverpool`; `Where to eat vegan in
  Liverpool city centre`; `Liverpool vegan FAQ`.
- **Conversion:** add `Vegan-friendly places to stay in Liverpool` linking to
  nearby stays. Pin one stay.
- Ignore `where to eat vegan` (3,268 impressions, zero clicks): no location, not
  winnable.

## 8. Vegan Glasgow — `vegan-glasgow-scotland`

11,889 impressions, 88 clicks, position 10.6, CTR 0.74%.

- `seo.title` **(47):** Vegan Glasgow: Best Restaurants, Cafés and Bars
- `seo.meta_description` **(134):** Where to eat plant-based in Glasgow: Malaysian
  curry at Suissi, French pastries at TheDorkyFrench and pub classics at The 78
  and Mono.
- Headings: `Best vegan restaurants in Glasgow at a glance` + table; `Vegan
  restaurants in Glasgow city centre`; `Vegan Glasgow FAQ`.
- **Fix a trust problem:** the intro claims "over 15 fully plant-based eateries"
  but reviews five. Either add the rest or change the claim. That is why the
  title above carries no number.
- **Conversion:** add `Vegan-friendly stays in Glasgow` and a newsletter line.

## 9. Vegan Oslo — `oslo-norway-vegan-guide`

6,975 impressions, 1.81% CTR at position 12 — converts above the curve, so there
is no CTR gap. Pure metadata hygiene: title 77 characters, description 255.

- `seo.title` **(40):** Vegan Oslo: 9 Best Cafés and Restaurants
- `seo.meta_description` **(125):** A vegan guide to Oslo: nine plant-based cafés
  and restaurants, what to order, and how to eat well without spending a fortune.
- Headings: `Where to eat vegan in Oslo`; `Vegan Oslo FAQ`.
- Link to `oslo-in-winter` and to any Norwegian stays.

## 10. Vegan Inverness — `vegan-cafes-restaurants-inverness` — leave the copy alone

3,020 impressions, 155 clicks, **5.13% CTR at position 6.9** — the best
conversion rate on the site. Do not touch the title or description, even though
the description is 287 characters. Add internal links and a stays CTA only.

## 11. Vegan Dundee — `vegan-cafes-restaurants-dundee-scotland` — leave the copy alone

1,752 impressions, 45 clicks, 2.57% CTR at position 9.1 on 561 words. Short and
effective. Add internal links only.

## 12. Eco-Friendly Travel Products — `eco-friendly-travel-products`

1,210 impressions, position 13.5, CTR 0.50%, down 50%. 3,825 words, description
233 characters. Several queries are machine-generated and will never convert;
ignore them.

- `seo.title` **(36):** 27 Best Eco-Friendly Travel Products
- `seo.meta_description` **(131):** Practical, tested eco-friendly travel gear:
  refillable bottles, solid toiletries, reef-safe sun cream and what is not worth
  buying.
- Headings: `What to look for in eco-friendly travel gear`; a comparison table.
- **Conversion:** add `Where to stay while you use it` linking to eco stays.

## 13. Hidden Climate Impact of Travel — `hidden-climate-impact-of-travel`

63 impressions, 3 clicks, 4.76% CTR. Tiny but on-mission and it converts.
Set `destinations`, add one link to low-carbon stays, and leave it at that.

## 14. Regenerative Travel Trend Report — `2026-travel-trends-regenerative`

1,380 impressions, 12 clicks, position 7.5. Most impressions come from
machine-generated strings (`... recency:3`) that are excluded from scoring.
Treat it as a credibility and link-earning piece, not a search asset. Set
`destinations`, add one link to the directory, and do not rewrite it.

---

# Tier 3 — broad traffic

Real volume, low ethical intent, 85% bounce. Do the cheap work — title,
description, one table, internal links — but do not invest days here. These posts
earn reach and links; they will not fill the directory.

## 15. Is Lille Worth Visiting? — `is-lille-worth-visiting`

13,218 impressions, 296 clicks, position 4.7, CTR 2.24%. The biggest single
earner and the only blog post to produce a stay click. Worth the metadata fix
because it is cheap, not because the audience will sign up.

- `seo.title` **(47):** Is Lille, France Worth Visiting? 12 Reasons Why
  (brings in `lille france`, 9,104 impressions at 6.1, 119 clicks)
- `seo.meta_description` **(140):** Two hours from London by Eurostar, Lille has
  Flemish squares, the Wazemmes market and Europe's first dog café. Here's what
  it's really like.
- Keep the H1. The existing one earns 3.1% CTR for `is lille worth visiting`.
- The `Is Lille worth visiting?` H2 is followed by "In this post, you'll
  discover 12 things" — replace with a three-sentence verdict.
- Add: `How to get to Lille from London, Brussels and Paris`,
  `How many days do you need in Lille?`, `Is Lille expensive?`,
  `When is the best time to visit Lille?`, `Lille FAQ`.
- **Conversion:** move the listings block up for this post. It has one
  destination and one stay click, so the route works when people reach it.

## 16. Oslo in Winter — `oslo-in-winter`

14,557 impressions, 89 clicks, position 8.9, **up 345%**, in season now. Broad
intent, but one of its two project clicks came from this post — so it does route.

- `seo.title` **(53):** Oslo in Winter: 9 Things to Do (December to February)
- `seo.meta_description` **(132):** What Oslo is really like in December, January
  and February: temperatures, daylight, nine things to do and how to dress for
  the cold.
- Add `Oslo in December, January and February: what to expect` + a month table
  (high, low, daylight, snow, crowds, price) — 7,429 impressions across those
  three queries.
- Add `What to pack for Oslo in winter`, `Does it snow in Oslo?`, `Oslo winter FAQ`.
- **Conversion:** link to `oslo-norway-vegan-guide` and to Norwegian stays.

## 17. Brno — `brno`

115,460 impressions, 65 clicks. Do not chase `brno` (194,976 impressions,
position 11.6, 13 clicks — navigational). The value is in the question forms:
`is brno worth visiting` (3,318 at 9.6), `what is brno famous for` (688 at 5.1,
2.5%), `what is brno known for` (530 at 5.8).

- Keep the title and description.
- Add `What is Brno famous for?`, `Is Brno worth visiting?`,
  `How many days do you need in Brno?`, `Brno or Prague: which should you visit?`
- Add two sentences of direct answer above the existing anecdote.

## 18. Budapest: 13 Things to Know — `budapest-13-things-know-go`

Position 5.5 with 0.58% CTR. A position-5 result should convert at 4–6%. Cheapest
win on the list.

- `seo.meta_description` **(123):** Metro tickets, taxi scams, tipping and the
  jaywalking rule: 13 practical Budapest tips for a smoother, cheaper first visit.
- Add `Is jaywalking illegal in Budapest?` — 1,562 impressions across the
  Hungarian and Budapest forms, where you already rank 4.8–5.0 and get six clicks.
- Add `Is Budapest safe?` and `How much should you tip in Budapest?`.
- Converting three of the thirteen numbered points to question headings costs
  nothing and keeps the list.

## 19. Como to Lugano — `lugano-day-trip`

5,011 impressions, 28 clicks, position 9.8, CTR 0.56%, down 30%.

- `seo.title` **(54):** Como to Lugano by Train: Day Trip Times, Cost and Tips
- Keep the description (146).
- Add `Como to Lugano by train: times, tickets and cost` + table,
  `How long does the day trip take?`, `Is it worth it?`, `Lugano day trip FAQ`.

## 20. Bedford — `bedford`

5,640 impressions, 41 clicks, position 15.0, CTR 0.73%, down 41%. The title never
contains "things to do", the biggest winnable query (2,468 impressions at 21.6).

- `seo.title` **(55):** Things to Do in Bedford, England (Day Trip from London)
- Keep the description (143).
- Add `Things to do in Bedford town centre` (948 impressions at 17.6).

## 21. Argegno — `argegno`

2,686 impressions, position 11.1, CTR 1.12%, down 55%. Title 63, description 259.

- `seo.title` **(38):** Argegno, Lake Como: 7 Reasons to Visit
- `seo.meta_description` **(143):** Argegno is the quiet alternative to Bellagio
  and Varenna: the Pigra cable car, lakeside cafés, free swimming in Lake Como
  and how to get there.
- Add `Is Argegno worth visiting?` (`is argegno worth visiting` ranks 2.4 with
  5.2% CTR — the shape that works), `How to get to Argegno from Como`,
  `Argegno FAQ`.

## 22. The Iron Men of Crosby Beach — `iron-men-crosby-beach-liverpool`

459 words, one internal link. Low recent volume (964 impressions) but seasonal
and it returns in spring.

- `seo.title` **(48):** Crosby Beach Iron Men: Postcode, Trains and Tips
- `seo.meta_description` **(142):** How to see Another Place at Crosby Beach: the
  postcode for sat nav, trains from Liverpool, parking, tide times and the
  monthly beach clean-up.
- Add `Crosby Beach postcode and how to get there` (3,028 impressions for
  `crosby beach postcode`), `Is Crosby Beach safe to swim?`, and a short
  paragraph distinguishing Another Place from the Formby statues
  (`formby beach statues`, position 2.8).
- The beach clean-up is a directory-shaped activity: link to
  `northern-beaches-clean-up-crew`.

## 23. North Cyprus: Things to Do — `north-cyprus`

Title is **73 characters**. Still ranks for the things-to-do cluster
(`things to do in northern cyprus`, 2,027 impressions at 7.4) but overall
visibility fell 72%.

- `seo.title` **(37):** North Cyprus: 15 Things to See and Do
- Add `Is North Cyprus safe?` and `What is the Turkish side of Cyprus like?`
  (`cyprus turkish side`, 2,284 impressions at 9.5).
- Do not change the political framing; it just costs 36 characters in the title.

## 24. Lake Como Itinerary — `lake-como-itinerary-italy`

Title says "7 Day Trip", which reads as a contradiction. Position 15.2, CTR
1.27%, down 40%.

- `seo.title` **(37):** Lake Como: 7-Day Itinerary from Milan
- Add `Lake Como in 7 days: the route` + day-by-day table, and
  `Lake Como or Lake Garda?`.
- Use this as the cluster hub: link to `argegno`, `lugano-day-trip`, `bergamo`.

## 25. Hitchin — `hitchin`

Position 17.9, CTR 0.63%, up 100%. Description 226 characters.

- `seo.meta_description` **(123):** Historic lanes, free museums and the lavender
  fields: a day out in Hitchin, Hertfordshire, 30 minutes from London by train.
- Add `Things to do in Hitchin in a day` and `How to get to Hitchin from London`.
- Link to `hitchin-lavender`.

## 26. St Albans — `things-to-do-in-st-albans`

Position 17.1, CTR 0.92%, up 83%. Description 281 characters.

- `seo.meta_description` **(126):** Roman ruins, a medieval clock tower and the
  Waffle House: eight things to do in St Albans, England, on a day trip from
  London.
- Add `Is St Albans worth visiting?` (526 impressions at 22.2 — no heading
  exists today).
- Link to `day-trips-from-london` and `hitchin`.

## 27. North Cyprus: What to Know — `north-cyprus-things-to-know`

98,958 impressions over 16 months but 2,132 in the last 90 — collapsed. Do not
rewrite yet; the content is sound and this looks like a ranking change, not a
content problem. Monitor one more quarter. If it recovers, add question headings
(`Do you need a car in North Cyprus?`, `Can you cross the border?`,
`Is North Cyprus expensive?`).

## 28. Day Trips from London — `day-trips-from-london`

684 impressions, 7 clicks, 1.02%, position 28.2. Title 73 characters.
Change to **`Day Trips from London: 5 Places North of the Capital` (52)** and add
a comparison table. It has five destinations, so the listings block already works.

---

# Tier 4 — metadata sweep

Real impressions, too little opportunity to justify rewriting. Fix the field, add
two internal links if convenient, move on.

| Post | Issue | Fix |
|---|---|---|
| `malta-in-winter` | Title 59, desc 273; seasonal | Desc to 155. Revisit in October |
| `hitchin-lavender` | Desc 247; seasonal | Desc to 155. Leave until spring |
| `things-to-do-in-cascais` | Desc 256 | Desc to 155 |
| `ljubljana` | Desc 259, position 31.4 | Desc to 155 |
| `poznan` | Desc 267 | Desc to 155 |
| `free-things-to-do-in-singapore` | Desc 297 | Desc to 155 |
| `things-to-do-in-bratislava` | Desc 267 | Desc to 155 |
| `things-to-do-in-zadar-croatia` | Desc 270 | Desc to 155 |
| `things-to-do-in-zagreb-croatia` | Desc 267 | Desc to 155 |
| `visit-aarhus-things-to-do` | Desc 315 | Desc to 155 |
| `best-things-to-do-in-hertfordshire` | Desc 202, position 28.4 | Desc to 155 |
| `quirky-things-to-do-in-berlin-germany` | Title 62, desc 253, position 46 | Title: `7 Quirky Things to Do in Berlin` (30) |
| `things-to-do-in-funchal` | Desc 258 | Desc to 155 |
| `things-to-do-in-delhi-india-one-day` | Desc 255 | Desc to 155 |
| `things-to-do-amritsar-india` | Desc 285 | Desc to 155 |
| `north-india-1-month-itinerary` | Desc 262 | Desc to 155 |
| `10-day-morocco-itinerary` | Desc 265 | Desc to 155 |
| `authentic-morocco-tours-experiences` | Desc 174 | Desc to 155 |
| `amazing-less-explored-places` | Desc 304 | Desc to 155. It has 12 destinations, so it routes well |
| `oktoberfest` | Desc 178; seasonal | Desc to 155. Revisit in August |
| `overcome-your-fear-of-flying` | Desc 226, position 39.4 | Desc to 155. Off-mission; low priority |
| `travel-book-club` | Desc 253 | Desc to 155 |
| `winter-hiking-jungfrau-region` | Fine | No change |

---

# Leave alone

| Post | Why |
|---|---|
| `vegan-cafes-restaurants-inverness` | 5.13% CTR at 6.9 — best on the site. Add links only |
| `vegan-cafes-restaurants-dundee-scotland` | 2.57% CTR at 9.1 on 561 words |
| `sledging-jungfrau-region` | 1.52% CTR, small volume, perfect 31-character title |
| `is-lille-worth-visiting` (H1 only) | The H1 earns 3.1% on its main query; change the SERP title, not the H1 |

---

# Parked — acknowledge, do not optimise

17 posts with no search demand. Not failures: site news, mission statements and
duplicates that were never meant to rank.

**Brand and news (8):** `300-projects`, `our-new-website`, `updates-in-july-2025`,
`introducing-giveback`, `introducing-stays`, `introducing-impact-areas`,
`introducing-indigenous-endonym-names`,
`giveback-founders-on-sustainable-travel-podcast`.

Four are already `Crawled - currently not indexed`, which is correct. Option:
mark them `noindex, follow` so they remain readable but stop consuming crawl
budget. Do not delete them.

**Mission and opinion (4):** `changing-travel-for-the-better`,
`these-travel-companies-have-declared-a-climate-emergency`,
`become-kinder-conscious-traveller`, `travel-is-blighted-with-urgent-problems`.

These earn trust and links, not rankings. Leave them indexed; do not spend
editing time on them. `hidden-climate-impact-of-travel` is on the same theme but
converts at 4.76%, so it sits in Tier 2.

**Duplicates and dead ends (5):** `budapest`, `budapest-in-winter`,
`things-to-do-in-dundee-scotland`, `prague-off-the-beaten-path`,
`long-term-travel-realities-...`.

- `budapest` (443 impressions, 0 clicks) duplicates the entity covered by
  `budapest-13-things-know-go`. Three Budapest posts compete for one city. Keep
  the tips post as the hub; merge the others later.
- `things-to-do-in-dundee-scotland` carries "in 2023" in the title and 1 click in
  16 months. The vegan Dundee post is the one that works.

---

# Investigate before editing

## `morocco-travel-guide`

11,738 impressions in 90 days and **one click**. It looks like the third-biggest
opportunity on the site. It is not: 10,709 of those impressions landed in
November 2026 alone, peaking at 1,592 on one day. Before November the query did
4–21 impressions a month, and it is already down 91%.

**Action:** wait four weeks. If `morocco travel tips` holds above 1,000
impressions a month, change the title to
`Morocco Travel Tips: 24 Things to Know Before You Go` (52). Until then, leave it.

## `bergamo`

23,115 impressions over 16 months, 513 in the last 90 — down 67%. Same pattern as
North Cyprus. The content is fine: it ranks 6.2 for `is bergamo worth visiting`.
Bergamo and Milan city breaks peak in spring and autumn, so some of this is
seasonal.

**Action:** leave until March. If it has not recovered, rebuild around the Milan
day-trip angle rather than rewriting metadata.

---

# Consolidation

| Topic | Posts | Recommendation |
|---|---|---|
| Budapest | `budapest`, `budapest-13-things-know-go`, `budapest-in-winter` | Keep the tips post as hub. The other two are dormant |
| North Cyprus | `north-cyprus`, `north-cyprus-things-to-know` | Different intents. Keep both, differentiate headings |
| Lake Como | `argegno`, `lake-como-itinerary-italy`, `lugano-day-trip`, `bergamo` | Keep. Cross-link around the itinerary |
| Morocco | `morocco-travel-guide`, `10-day-morocco-itinerary`, `authentic-morocco-tours-experiences` | Different intents. Keep; cross-link |
| Dundee | `things-to-do-in-dundee-scotland`, `vegan-cafes-restaurants-dundee-scotland` | Vegan post is primary |
| Hitchin | `hitchin`, `hitchin-lavender` | Keep. Seasonal link between them |

---

# Template and measurement changes

These are code changes, not editorial ones, and two of them will do more for
conversion than any single rewrite.

**1. Make the about callout place-aware.** `AboutCallout.astro` is injected
before the first H2 (good placement) but its button points at `/`. For a post
with `destinations`, it should point at `/projects/<country>/` or
`/stays/<country>/` with copy naming the place ("Places to give back in
Portugal"). This is the highest-leverage change on the site.

**2. Move the listings block up on conversion posts.** It currently sits below
the article. With an 85.5% bounce rate and 22 seconds on page, most visitors
never see it. An inline block after the first H2, for posts with pinned
listings, would put it in front of people.

**3. Fix the newsletter measurement.** `NewsletterForm.astro` calls
`trackEvent("newsletter_signup", { source })`, but no `newsletter_signup` events
appear in the Umami event breakdown for the period. Either there were no signups
or the event is not arriving. Until this is fixed, newsletter conversion cannot
be optimised, and it is one of the two conversions that matter.

**4. Simplify the event set.** There are seven event names and two receive
almost all the traffic (`ad-impression`, 792). `project_click`, `stay_click`,
`member_signup` and `newsletter_signup` are the only ones that describe the
funnel. Consider a single `listing_click` with a `kind` property so the data is
comparable.

**5. Instrument in-body listing links.** Add one delegated listener that fires
`listing_click` when an `<a>` inside a post body points at `/projects/` or
`/stays/`. Without it, the best-built post on the site (`responsible-travel-uk`,
29 project links) reports zero and every comparison in this document is
one-sided.

---

# Data fixes found while auditing

The two broken links are one-line edits and are live now.

**Broken internal links.** Across all 71 posts there are 53 unique internal links
and 2 of them 404. `pnpm run seo:body-links` re-runs this check and writes
`.cache/seo/body-links.csv`.

| From | Broken URL | Should be |
|---|---|---|
| `10-day-morocco-itinerary` | `/morocco-travel-guide/` | `/blog/morocco-travel-guide/` |
| `responsible-travel-uk-15-places` | `/projects/monkey-sanctuary-looe/` | `/projects/the-monkey-and-the-elephant/` |

**Posts with no in-body internal links (11):**
`is-lille-worth-visiting`, `budapest-13-things-know-go`,
`eco-friendly-travel-products`, `amazing-less-explored-places`,
`malta-in-winter`, `things-to-do-in-funchal`, `sledging-jungfrau-region`,
`changing-travel-for-the-better`, `introducing-indigenous-endonym-names`,
`updates-in-july-2025`, `winter-hiking-jungfrau-region`.

The other 60 posts carry 124 links between them, so most have one or two. The
average is distorted by `responsible-travel-uk-15-places`, which has 29.

---

# Cross-cutting rules

**Titles.** Under 58 characters. Put the exact query words in, then a concrete
number or specific. Never append the brand.

**Descriptions.** 140–155 characters. One concrete detail: a price, a time, a
temperature, a dish, an operator. No "Discover…" or "Explore…" openings. The same
text appears under the H1, so it must read well to a human.

**Headings.** Every H2 answers a question, and its first sentence gives the
answer. That is what gets lifted into featured snippets and AI answers, and why
`what is brno famous for` converts 20× better than `brno`.

**One table per post.** The blog has zero tables across 71 posts. Costs,
temperatures, journey times, restaurant shortlists — tables and lists are what
answer engines extract.

**Internal links.** 60 of 71 posts already link internally, but usually only
once or twice. Aim for three per post, pointing at the cluster hub and at least
one listing, and check they resolve — the editor stores them as absolute URLs, so
stale slugs survive silently.

**Ignore navigational impressions.** `brno`, `bedford`, `argegno`, `bergamo`,
`malta` and similar bare place names inflate impressions and depress CTR. Judge
a post on its question queries and its directory clicks.

---

# Appendix — all 71 posts

Ordered by the priority used in this document. `Fit` is the traffic
classification from section 3. `T` and `D` are title and description character
counts (limits 58 and 155). A position of `0.0` means no impressions in the
window. Tick the first column as you go.

| Done | # | Post | Decision | Fit | 90d impr | Clicks | CTR | Pos | Trend | T | D | Links |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ☐ | 1 | `responsible-travel-uk-15-places` | Tier 1 | Conversion | 1,751 | 9 | 0.51% | 12.8 | +29% | 62 | 159 | 29 |
| ☐ | 2 | `carbon-offsetting-apps-for-travel` | Tier 1 | Conversion | 4,533 | 24 | 0.53% | 8.3 | +33% | 40 | 146 | 1 |
| ☐ | 3 | `alternatives-to-airbnb-holiday-homes-rentals` | Tier 1 | Conversion | 2,767 | 3 | 0.11% | 15.1 | -25% | 60 | 249 | 1 |
| ☐ | 4 | `vegan-hotels` | Tier 1 | Conversion | 354 | 1 | 0.28% | 9.9 | -75% | 68 | 246 | 1 |
| ☐ | 5 | `eco-holiday-homes` | Tier 1 | Conversion | 71 | 0 | 0.00% | 12.9 | 0% | 43 | 250 | 1 |
| ☐ | 6 | `tourism-leakage` | Tier 1 | Conversion | 4,415 | 49 | 1.11% | 7.1 | +1125% | 59 | 155 | 2 |
| ☐ | 7 | `best-vegan-restaurants-in-liverpool` | Tier 2 | Adjacent | 13,046 | 187 | 1.43% | 8.5 | -40% | 54 | 195 | 1 |
| ☐ | 8 | `vegan-glasgow-scotland` | Tier 2 | Adjacent | 11,889 | 88 | 0.74% | 10.6 | +5% | 39 | 149 | 2 |
| ☐ | 9 | `oslo-norway-vegan-guide` | Tier 2 | Adjacent | 6,975 | 126 | 1.81% | 12.0 | -39% | 77 | 255 | 1 |
| ☐ | 10 | `vegan-cafes-restaurants-inverness` | Tier 2 — links only | Adjacent | 3,020 | 155 | 5.13% | 6.9 | -47% | 65 | 287 | 1 |
| ☐ | 11 | `vegan-cafes-restaurants-dundee-scotland` | Tier 2 — links only | Adjacent | 1,752 | 45 | 2.57% | 9.1 | -27% | 49 | 313 | 1 |
| ☐ | 12 | `eco-friendly-travel-products` | Tier 2 | Adjacent | 1,210 | 6 | 0.50% | 13.5 | -50% | 54 | 233 | 0 |
| ☐ | 13 | `hidden-climate-impact-of-travel` | Tier 2 | Conversion | 63 | 3 | 4.76% | 8.7 | +100% | 66 | 145 | 5 |
| ☐ | 14 | `2026-travel-trends-regenerative` | Tier 2 | Conversion | 1,380 | 12 | 0.87% | 7.5 | +140% | 42 | 143 | 8 |
| ☐ | 15 | `is-lille-worth-visiting` | Tier 3 | Broad | 13,218 | 296 | 2.24% | 4.7 | -35% | 51 | 253 | 0 |
| ☐ | 16 | `oslo-in-winter` | Tier 3 | Broad | 14,557 | 89 | 0.61% | 8.9 | +345% | 42 | 141 | 1 |
| ☐ | 17 | `brno` | Tier 3 | Broad | 115,460 | 65 | 0.06% | 11.8 | +25% | 40 | 152 | 3 |
| ☐ | 18 | `budapest-13-things-know-go` | Tier 3 | Broad | 2,054 | 12 | 0.58% | 5.5 | +71% | 41 | 140 | 0 |
| ☐ | 19 | `lugano-day-trip` | Tier 3 | Broad | 5,011 | 28 | 0.56% | 9.8 | -30% | 39 | 146 | 2 |
| ☐ | 20 | `bedford` | Tier 3 | Broad | 5,640 | 41 | 0.73% | 15.0 | -41% | 37 | 143 | 3 |
| ☐ | 21 | `argegno` | Tier 3 | Broad | 2,686 | 30 | 1.12% | 11.1 | -55% | 63 | 259 | 1 |
| ☐ | 22 | `iron-men-crosby-beach-liverpool` | Tier 3 | Broad | 964 | 1 | 0.10% | 9.8 | -83% | 39 | 145 | 1 |
| ☐ | 23 | `north-cyprus` | Tier 3 | Broad | 771 | 8 | 1.04% | 19.1 | -72% | 73 | 177 | 3 |
| ☐ | 24 | `lake-como-itinerary-italy` | Tier 3 | Broad | 1,656 | 21 | 1.27% | 15.2 | -40% | 56 | 273 | 1 |
| ☐ | 25 | `hitchin` | Tier 3 | Broad | 1,594 | 10 | 0.63% | 17.9 | +100% | 44 | 226 | 1 |
| ☐ | 26 | `things-to-do-in-st-albans` | Tier 3 | Broad | 1,190 | 11 | 0.92% | 17.1 | +83% | 54 | 281 | 1 |
| ☐ | 27 | `north-cyprus-things-to-know` | Tier 3 | Broad | 2,132 | 15 | 0.70% | 21.8 | -6% | 40 | 151 | 1 |
| ☐ | 28 | `day-trips-from-london` | Tier 3 | Broad | 684 | 7 | 1.02% | 28.2 | 0% | 73 | 268 | 1 |
| ☐ | 29 | `malta-in-winter` | Tier 4 — metadata | Broad | 1,024 | 9 | 0.88% | 19.0 | +200% | 59 | 273 | 0 |
| ☐ | 30 | `hitchin-lavender` | Tier 4 — metadata | Broad | 287 | 1 | 0.35% | 25.3 | -83% | 52 | 247 | 1 |
| ☐ | 31 | `things-to-do-in-cascais` | Tier 4 — metadata | Broad | 485 | 3 | 0.62% | 31.2 | -50% | 58 | 256 | 1 |
| ☐ | 32 | `ljubljana` | Tier 4 — metadata | Broad | 365 | 1 | 0.27% | 31.4 | +100% | 60 | 259 | 1 |
| ☐ | 33 | `poznan` | Tier 4 — metadata | Broad | 893 | 4 | 0.45% | 32.9 | +300% | 56 | 267 | 1 |
| ☐ | 34 | `free-things-to-do-in-singapore` | Tier 4 — metadata | Broad | 1,162 | 3 | 0.26% | 31.0 | 0% | 45 | 297 | 1 |
| ☐ | 35 | `things-to-do-in-bratislava` | Tier 4 — metadata | Broad | 1,824 | 2 | 0.11% | 41.6 | 0% | 47 | 267 | 1 |
| ☐ | 36 | `things-to-do-in-zadar-croatia` | Tier 4 — metadata | Broad | 76 | 0 | 0.00% | 15.5 | -100% | 44 | 270 | 1 |
| ☐ | 37 | `things-to-do-in-zagreb-croatia` | Tier 4 — metadata | Broad | 159 | 1 | 0.63% | 8.9 | -50% | 46 | 267 | 1 |
| ☐ | 38 | `visit-aarhus-things-to-do` | Tier 4 — metadata | Broad | 1,369 | 0 | 0.00% | 21.7 | -100% | 51 | 315 | 1 |
| ☐ | 39 | `best-things-to-do-in-hertfordshire` | Tier 4 — metadata | Broad | 1,752 | 2 | 0.11% | 28.4 | -50% | 53 | 202 | 2 |
| ☐ | 40 | `quirky-things-to-do-in-berlin-germany` | Tier 4 — metadata | Broad | 544 | 5 | 0.92% | 46.3 | +25% | 62 | 253 | 1 |
| ☐ | 41 | `things-to-do-in-funchal` | Tier 4 — metadata | Broad | 456 | 4 | 0.88% | 14.8 | -43% | 45 | 258 | 0 |
| ☐ | 42 | `things-to-do-in-delhi-india-one-day` | Tier 4 — metadata | Broad | 738 | 6 | 0.81% | 14.3 | 0% | 41 | 255 | 1 |
| ☐ | 43 | `things-to-do-amritsar-india` | Tier 4 — metadata | Broad | 328 | 0 | 0.00% | 24.6 | 0% | 51 | 285 | 1 |
| ☐ | 44 | `north-india-1-month-itinerary` | Tier 4 — metadata | Broad | 520 | 5 | 0.96% | 12.8 | +67% | 58 | 262 | 1 |
| ☐ | 45 | `10-day-morocco-itinerary` | Tier 4 — metadata | Broad | 647 | 8 | 1.24% | 9.4 | +14% | 60 | 265 | 3 |
| ☐ | 46 | `authentic-morocco-tours-experiences` | Tier 4 — metadata | Broad | 209 | 1 | 0.48% | 16.9 | 0% | 56 | 174 | 1 |
| ☐ | 47 | `amazing-less-explored-places` | Tier 4 — metadata | Adjacent | 808 | 3 | 0.37% | 10.7 | +200% | 48 | 304 | 0 |
| ☐ | 48 | `oktoberfest` | Tier 4 — metadata | Broad | 329 | 2 | 0.61% | 18.7 | 0% | 54 | 178 | 2 |
| ☐ | 49 | `overcome-your-fear-of-flying` | Tier 4 — metadata | Broad | 856 | 1 | 0.12% | 39.4 | -50% | 54 | 226 | 1 |
| ☐ | 50 | `travel-book-club` | Tier 4 — metadata | Broad | 140 | 6 | 4.29% | 10.6 | +500% | 61 | 253 | 1 |
| ☐ | 51 | `winter-hiking-jungfrau-region` | Tier 4 — metadata | Broad | 258 | 5 | 1.94% | 12.3 | +150% | 36 | 148 | 0 |
| ☐ | 52 | `sledging-jungfrau-region` | Leave alone | Broad | 460 | 7 | 1.52% | 11.4 | +17% | 31 | 145 | 0 |
| ☐ | 53 | `300-projects` | Park | — | 1 | 0 | 0.00% | 8.0 | 0% | 45 | 183 | 3 |
| ☐ | 54 | `our-new-website` | Park | — | 2 | 0 | 0.00% | 9.0 | 0% | 54 | 183 | 1 |
| ☐ | 55 | `updates-in-july-2025` | Park | — | 3 | 0 | 0.00% | 7.3 | 0% | 63 | 168 | 0 |
| ☐ | 56 | `introducing-giveback` | Park | — | 11 | 0 | 0.00% | 5.0 | -100% | 65 | 232 | 3 |
| ☐ | 57 | `introducing-stays` | Park | — | 34 | 1 | 2.94% | 5.5 | +100% | 67 | 200 | 4 |
| ☐ | 58 | `introducing-impact-areas` | Park | — | 380 | 1 | 0.26% | 3.9 | -50% | 72 | 126 | 2 |
| ☐ | 59 | `introducing-indigenous-endonym-names` | Park | — | 93 | 0 | 0.00% | 7.9 | 0% | 59 | 141 | 0 |
| ☐ | 60 | `giveback-founders-on-sustainable-travel-podcast` | Park | — | 5 | 0 | 0.00% | 6.4 | 0% | 60 | 179 | 1 |
| ☐ | 61 | `changing-travel-for-the-better` | Park | Conversion | 0 | 0 | 0.00% | 0.0 | 0% | 48 | 234 | 0 |
| ☐ | 62 | `these-travel-companies-have-declared-a-climate-emergency` | Park | Conversion | 22 | 0 | 0.00% | 6.1 | 0% | 56 | 226 | 1 |
| ☐ | 63 | `become-kinder-conscious-traveller` | Park | Conversion | 0 | 0 | 0.00% | 0.0 | 0% | 60 | 182 | 1 |
| ☐ | 64 | `travel-is-blighted-with-urgent-problems` | Park | Conversion | 788 | 5 | 0.63% | 10.2 | +67% | 64 | 154 | 2 |
| ☐ | 65 | `budapest` | Park | Broad | 27 | 0 | 0.00% | 6.8 | 0% | 39 | 175 | 1 |
| ☐ | 66 | `budapest-in-winter` | Park | Broad | 51 | 0 | 0.00% | 13.8 | 0% | 50 | 289 | 1 |
| ☐ | 67 | `things-to-do-in-dundee-scotland` | Park | Broad | 49 | 0 | 0.00% | 15.5 | 0% | 54 | 285 | 1 |
| ☐ | 68 | `prague-off-the-beaten-path` | Park | Broad | 55 | 0 | 0.00% | 29.3 | -100% | 57 | 249 | 1 |
| ☐ | 69 | `long-term-travel-realities-of-backpacking-and-pro-tips-on-how-to-survive` | Park | Broad | 86 | 2 | 2.33% | 13.1 | +100% | 73 | 267 | 1 |
| ☐ | 70 | `morocco-travel-guide` | Investigate | Conversion | 11,738 | 1 | 0.01% | 9.5 | -91% | 40 | 143 | 3 |
| ☐ | 71 | `bergamo` | Investigate | Broad | 513 | 2 | 0.39% | 16.2 | -67% | 42 | 140 | 2 |

`Links` counts in-body links to this site, including absolute URLs. 11 posts
have none. Two internal links 404 — see the data fixes section.
