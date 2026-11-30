# French School Holidays

[![CI](https://github.com/cedric07/homey-frenchholidays/actions/workflows/ci.yml/badge.svg)](https://github.com/cedric07/homey-frenchholidays/actions/workflows/ci.yml)

Homey Pro app that automates your home around **French school holidays** (Zone A / B / C, Corsica, overseas) and **regional public holidays**, using the official government calendars.

Use it to switch heating schedules, wake-up alarms, school-run routines or lighting scenes depending on whether today (or tomorrow) is a school day.

## Features

- School holidays for every academic zone: Zone A, B, C, Corsica, Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Nouvelle-Calédonie, Polynésie française
- Public holidays per region, including Alsace-Moselle and overseas territories
- Zone and region suggested from Homey's location (always double-check: the zone depends on the school academy)
- Offline-friendly cache, refreshed every night around **00:05 Paris time**
- **Today** dashboard widget
- UI in French and English. Calendar labels stay in official French by default, with an optional English translation

## Flow cards

**When…** (triggers)

| Card | Tokens |
|------|--------|
| It is a public holiday today | `public_holiday_label` |
| Tomorrow is a public holiday | `public_holiday_label` |
| School vacation starts today | `school_holiday_label`, `days_until_school_holiday_end` |
| School vacation starts in … days | `school_holiday_label`, `days_until_school_holiday` |
| School vacation ends today | `school_holiday_label`, `days_until_school_holiday` |
| School vacation ends in … days | `school_holiday_label`, `days_until_school_holiday_end` |

**And…** (conditions)

| Card | Arguments |
|------|-----------|
| It is a public holiday… | today / tomorrow / yesterday |
| It is school vacation… | today / tomorrow / yesterday |
| It is school vacation type… | today / tomorrow / yesterday + Toussaint, Noël, Hiver, Printemps, Été |
| Next public holiday is within… | days |
| Next school vacation starts within… | days |
| School vacation ends within… | days |

Triggers fire at most once per day. After a Homey restart, the triggers for states that are already active today fire again (once).

## Setup

1. Install the app on your Homey Pro (`>= 12.4.0`)
2. Open **Settings** and choose your **school zone** and **public holiday region**, or click **Suggest from Homey location**
3. Click **Force sync** after changing the zone or region to re-download calendars right away
4. Add the **Today** widget to your dashboard (optional)
5. Build Flows with the cards above

Defaults: **Zone A** and **Metropolitan France**.

## Data sources

| Data | Source | Cache |
|------|--------|-------|
| School holidays | [data.education.gouv.fr](https://data.education.gouv.fr/explore/dataset/fr-en-calendrier-scolaire/) (API), with the official ICS files as fallback | 90 days |
| Public holidays | [calendrier.api.gouv.fr](https://calendrier.api.gouv.fr/jours-feries/) | 180 days |
| Zone suggestion | [geo.api.gouv.fr](https://geo.api.gouv.fr/) (reverse geocoding of Homey's location) | — |

If a source is unreachable, the app keeps using the last cached calendar.

## Privacy

The app only downloads public calendars. The one exception is **Suggest from Homey location**: when you click it, Homey's coordinates are sent to geo.api.gouv.fr to find your department. Nothing is sent otherwise, and the app has no account, analytics or tracking.

## Development

```bash
npm install
npm run lint
npm test
homey app run --remote   # live logs on Homey Pro
```

The logic lives in `lib/`, Flow cards are defined in `.homeycompose/`. Every pull request runs lint, tests and Homey app validation in CI.

## Support

- Issues: [GitHub](https://github.com/cedric07/homey-frenchholidays/issues)
- Discussion: [Homey Community](https://community.homey.app/t/159691)

## License

[GPL-3.0](LICENSE)
