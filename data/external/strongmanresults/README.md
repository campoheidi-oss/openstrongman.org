# Strongman Results data (CC BY 4.0)

**These files are not CC0.** Unlike the rest of `data/`, they are licensed under
[Creative Commons Attribution 4.0 (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)
by their publisher. Anyone reusing them, including OpenStrongman's own charts
and displays, must give this credit:

> Data from [Strongman Results](https://strongmanresults.com), used under
> [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original scoring
> source: [Iron Podium](https://ironpodium.com).

## What's here

| File | Contents |
| --- | --- |
| `placements.csv` | One row per athlete per division: competition, date, sanction, division, weight class, place, points |
| `results-YYYY.csv` | One row per athlete per event: raw score as published, parsed value, unit, event type, points, plus the publisher's quality-check columns (`value_lb`, `board`, `status`) |
| `SOURCE.json` | Download date, checksums of the original files, and how many rows were removed and why |

Column meanings are documented on the source's [open data page](https://strongmanresults.com/data/).

## Changes from the published files

Kept rows are copied exactly as published. Rows were only removed, never edited:

- **Children's divisions** (division names containing "Kids" or "Junior Titans"). Teen divisions are kept.
- **Rows with an email address in any field**, which happens when an email was typed into the athlete name field at the source.

Counts for each file are in `SOURCE.json`.

## Updating

Download the nine CSVs from <https://strongmanresults.com/data/> into a folder, then run:

```
node scripts/import-strongmanresults.js <that-folder>
```

These files are **not** listed in `manifest.json`. They are too large for the
site to load in the browser. Site displays should use small summary files
built from them.
