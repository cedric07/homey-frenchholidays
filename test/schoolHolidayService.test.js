'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const CacheService = require('../lib/CacheService');
const SchoolHolidayService = require('../lib/SchoolHolidayService');
const {
  createSettings,
  silentLogger,
  withFetch,
  jsonResponse,
  textResponse,
  errorResponse,
} = require('./helpers/fakeSettings');

function createService(settings = createSettings()) {
  const log = silentLogger();
  const error = silentLogger();
  const cache = new CacheService(settings);
  return {
    service: new SchoolHolidayService(cache, log, error),
    cache,
    settings,
    error,
  };
}

const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20261017',
  'DTEND;VALUE=DATE:20261102',
  'SUMMARY:Vacances de la Toussaint',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20261017',
  'DTEND;VALUE=DATE:20261102',
  'SUMMARY:Vacances de la Toussaint',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20260704',
  "SUMMARY:Début des Vacances d'Été",
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20260901',
  'SUMMARY:Rentrée scolaire des élèves',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

// A school year as returned by the API (end date = back-to-school day, exclusive).
const EVENTS = [
  { description: 'Vacances de la Toussaint', startDate: '2026-10-17', endDate: '2026-11-02' },
  { description: 'Vacances de Noël', startDate: '2026-12-19', endDate: '2027-01-04' },
  { description: "Vacances d'Hiver", startDate: '2027-02-06', endDate: '2027-02-22' },
  { description: "Vacances d'Été", startDate: '2027-07-03', endDate: '2027-09-01' },
];

describe('SchoolHolidayService._parseIcsEvents', () => {
  it('parses CRLF ICS files, single-day events and removes duplicates', () => {
    const { service } = createService();
    const events = service._parseIcsEvents(ICS);
    assert.deepEqual(events, [
      { description: 'Vacances de la Toussaint', startDate: '2026-10-17', endDate: '2026-11-02' },
      { description: "Début des Vacances d'Été", startDate: '2026-07-04', endDate: '2026-07-04' },
      { description: 'Rentrée scolaire des élèves', startDate: '2026-09-01', endDate: '2026-09-01' },
    ]);
  });
});

describe('SchoolHolidayService._buildPeriods', () => {
  it('rebuilds summer from the ICS start / back-to-school markers', () => {
    const { service } = createService();
    const periods = service._buildPeriods(service._parseIcsEvents(ICS));
    assert.deepEqual(periods, [
      { label: "Vacances d'été", startDate: '2026-07-04', endDate: '2026-09-01' },
      { label: 'Vacances de la Toussaint', startDate: '2026-10-17', endDate: '2026-11-02' },
    ]);
  });

  it('uses the full API summer range and ignores the ICS markers', () => {
    const { service } = createService();
    const periods = service._buildPeriods([
      ...EVENTS,
      { description: "Début des Vacances d'Été", startDate: '2027-07-03', endDate: '2027-07-03' },
      { description: 'Rentrée scolaire des élèves', startDate: '2027-09-01', endDate: '2027-09-01' },
    ]);
    const summers = periods.filter((p) => p.label === "Vacances d'été");
    assert.deepEqual(summers, [{ label: "Vacances d'été", startDate: '2027-07-03', endDate: '2027-09-01' }]);
  });

  it('drops summer when the back-to-school date is not published yet', () => {
    const { service } = createService();
    const periods = service._buildPeriods([
      { description: "Début des Vacances d'Été", startDate: '2027-07-03', endDate: '2027-07-03' },
    ]);
    assert.deepEqual(periods, []);
  });

  it('sorts periods and removes duplicates', () => {
    const { service } = createService();
    const periods = service._buildPeriods([EVENTS[1], EVENTS[0], EVENTS[1]]);
    assert.deepEqual(periods.map((p) => p.startDate), ['2026-10-17', '2026-12-19']);
  });
});

describe('SchoolHolidayService.getHolidayInfo', () => {
  function serviceWithEvents() {
    const { service } = createService();
    service.getEvents = async () => EVENTS;
    return service;
  }

  it('reports the next holiday outside of a holiday', async () => {
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2026-11-30T12:00:00Z'));
    assert.equal(info.isActive, false);
    assert.equal(info.currentLabel, null);
    assert.equal(info.currentType, null);
    assert.equal(info.nextLabel, 'Vacances de Noël');
    assert.equal(info.nextType, 'noel');
    assert.equal(info.daysUntilNext, 19);
    assert.equal(info.daysUntilEnd, null);
    assert.equal(info.startsToday, false);
    assert.equal(info.endedToday, false);
  });

  it('flags the first day of a holiday', async () => {
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2026-12-19T12:00:00Z'));
    assert.equal(info.isActive, true);
    assert.equal(info.startsToday, true);
    assert.equal(info.isActiveYesterday, false);
    assert.equal(info.isActiveTomorrow, true);
    assert.equal(info.currentType, 'noel');
    assert.equal(info.daysUntilEnd, 16);
    assert.equal(info.nextLabel, "Vacances d'Hiver");
  });

  it('flags the last day of a holiday', async () => {
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2027-01-03T12:00:00Z'));
    assert.equal(info.isActive, true);
    assert.equal(info.isActiveTomorrow, false);
    assert.equal(info.tomorrowLabel, null);
    assert.equal(info.daysUntilEnd, 1);
  });

  it('flags the back-to-school day', async () => {
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2027-01-04T12:00:00Z'));
    assert.equal(info.isActive, false);
    assert.equal(info.endedToday, true);
    assert.equal(info.isActiveYesterday, true);
    assert.equal(info.yesterdayLabel, 'Vacances de Noël');
    assert.equal(info.yesterdayType, 'noel');
  });

  it('uses the Paris day late in the evening', async () => {
    // 23:30 UTC on Dec 18 is already Dec 19 in Paris.
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2026-12-18T23:30:00Z'));
    assert.equal(info.startsToday, true);
    assert.equal(info.isActive, true);
  });

  it('has no next holiday after the last known period', async () => {
    const info = await serviceWithEvents().getHolidayInfo('Zone A', new Date('2027-09-15T12:00:00Z'));
    assert.equal(info.nextLabel, null);
    assert.equal(info.nextType, null);
    assert.equal(info.daysUntilNext, null);
  });
});

describe('SchoolHolidayService.getEvents', () => {
  function apiPage(records, total) {
    return jsonResponse({
      total_count: total,
      records: records.map((fields) => ({ record: { fields } })),
    });
  }

  it('pages through the API, converts dates to Paris days and caches the result', async () => {
    const { service, cache } = createService();
    const page1 = [
      {
        description: 'Vacances de la Toussaint', start_date: '2026-10-16T22:00:00+00:00', end_date: '2026-11-01T23:00:00+00:00', annee_scolaire: '2026-2027',
      },
      {
        description: 'Vacances de la Toussaint', start_date: '2026-10-16T22:00:00+00:00', end_date: '2026-11-01T23:00:00+00:00', annee_scolaire: '2026-2027',
      },
    ];
    const page2 = [
      {
        description: 'Vacances de Noël', start_date: '2026-12-18T23:00:00+00:00', end_date: '2027-01-03T23:00:00+00:00', annee_scolaire: '2026-2027',
      },
    ];

    await withFetch((url) => (url.endsWith('offset=0') ? apiPage(page1, 3) : apiPage(page2, 3)), async (calls) => {
      const events = await service.getEvents('Zone A');
      assert.equal(calls.length, 2);
      assert.ok(calls[0].includes(encodeURIComponent('zones="Zone A"')));
      assert.deepEqual(events.map((e) => [e.description, e.startDate, e.endDate]), [
        ['Vacances de la Toussaint', '2026-10-17', '2026-11-02'],
        ['Vacances de Noël', '2026-12-19', '2027-01-04'],
      ]);
      assert.deepEqual(cache.getValid('schoolHolidays', 'Zone A'), events);
    });
  });

  it('serves from cache without fetching', async () => {
    const { service, cache } = createService();
    cache.set('schoolHolidays', 'Zone A', EVENTS, 60 * 1000);
    await withFetch(() => {
      throw new Error('should not fetch');
    }, async (calls) => {
      assert.deepEqual(await service.getEvents('Zone A'), EVENTS);
      assert.equal(calls.length, 0);
    });
  });

  it('falls back to the ICS file when the API fails', async () => {
    const { service, error } = createService();
    await withFetch((url) => (url.includes('Zone-A.ics') ? textResponse(ICS) : errorResponse(503)), async () => {
      const events = await service.getEvents('Zone A');
      assert.equal(events.length, 3);
      assert.ok(error.lines.some((line) => line.includes('API failed')));
    });
  });

  it('falls back to the stale cache when the API and ICS both fail', async () => {
    const settings = createSettings({
      'cache:schoolHolidays:Zone A': { data: EVENTS, fetchedAt: 0, ttlMs: 1 },
    });
    const { service } = createService(settings);
    await withFetch(() => errorResponse(500), async () => {
      assert.deepEqual(await service.getEvents('Zone A'), EVENTS);
    });
  });

  it('throws when nothing is available', async () => {
    const { service } = createService();
    await withFetch(() => errorResponse(500), async () => {
      await assert.rejects(service.getEvents('Zone A'), /ICS fetch error 500/);
    });
  });

  it('refetches when forced', async () => {
    const { service, cache } = createService();
    cache.set('schoolHolidays', 'Zone A', EVENTS, 60 * 1000);
    await withFetch(() => jsonResponse({ total_count: 0, records: [] }), async (calls) => {
      assert.deepEqual(await service.getEvents('Zone A', { force: true }), []);
      assert.equal(calls.length, 1);
    });
  });
});
