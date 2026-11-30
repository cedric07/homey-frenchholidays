'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const CacheService = require('../lib/CacheService');
const HolidayService = require('../lib/HolidayService');
const {
  createSettings,
  silentLogger,
  withFetch,
  jsonResponse,
  errorResponse,
} = require('./helpers/fakeSettings');

function createService(settings = createSettings()) {
  const cache = new CacheService(settings);
  return { service: new HolidayService(cache, silentLogger(), silentLogger()), cache };
}

const HOLIDAYS = {
  '2026-11-11': '11 novembre',
  '2026-12-25': 'Jour de Noël',
  '2027-01-01': '1er janvier',
  '2027-03-29': 'Lundi de Pâques',
};

describe('HolidayService.getHolidayInfo', () => {
  function serviceWithHolidays() {
    const { service } = createService();
    service.getHolidaysForRegion = async () => HOLIDAYS;
    return service;
  }

  it('reports the day before a public holiday', async () => {
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2026-12-24T12:00:00Z'));
    assert.equal(info.isHoliday, false);
    assert.equal(info.label, null);
    assert.equal(info.isHolidayTomorrow, true);
    assert.equal(info.tomorrowLabel, 'Jour de Noël');
    assert.equal(info.nextDate, '2026-12-25');
    assert.equal(info.daysUntilNext, 1);
  });

  it('reports a public holiday and the following one', async () => {
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2026-12-25T12:00:00Z'));
    assert.equal(info.isHoliday, true);
    assert.equal(info.label, 'Jour de Noël');
    assert.equal(info.nextDate, '2027-01-01');
    assert.equal(info.nextLabel, '1er janvier');
    assert.equal(info.daysUntilNext, 7);
  });

  it('reports the day after a public holiday', async () => {
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2026-12-26T12:00:00Z'));
    assert.equal(info.isHoliday, false);
    assert.equal(info.isHolidayYesterday, true);
    assert.equal(info.yesterdayLabel, 'Jour de Noël');
  });

  it('counts days correctly across the spring DST change', async () => {
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2027-03-27T12:00:00Z'));
    assert.equal(info.nextDate, '2027-03-29');
    assert.equal(info.daysUntilNext, 2);
  });

  it('uses the Paris day late in the evening', async () => {
    // 23:30 UTC on Dec 24 is already Christmas in Paris.
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2026-12-24T23:30:00Z'));
    assert.equal(info.isHoliday, true);
  });

  it('has no next holiday after the last known date', async () => {
    const info = await serviceWithHolidays().getHolidayInfo('metropole', new Date('2027-06-01T12:00:00Z'));
    assert.equal(info.nextDate, null);
    assert.equal(info.nextLabel, null);
    assert.equal(info.daysUntilNext, null);
  });
});

describe('HolidayService.getHolidaysForRegion', () => {
  it('loads and merges the previous, current and next year', async () => {
    const { service } = createService();
    const year = new Date().getFullYear();
    await withFetch((url) => {
      const y = url.match(/\/(\d{4})\.json$/)[1];
      return jsonResponse({ [`${y}-01-01`]: '1er janvier' });
    }, async (calls) => {
      const holidays = await service.getHolidaysForRegion('alsace-moselle');
      assert.deepEqual(calls, [year - 1, year, year + 1].map(
        (y) => `https://calendrier.api.gouv.fr/jours-feries/alsace-moselle/${y}.json`,
      ));
      assert.deepEqual(Object.keys(holidays), [`${year - 1}-01-01`, `${year}-01-01`, `${year + 1}-01-01`]);
    });
  });

  it('uses the cache, then the stale cache when the API fails', async () => {
    const year = new Date().getFullYear();
    const settings = createSettings({
      [`cache:holidays:metropole:${year - 1}`]: { data: { a: 1 }, fetchedAt: Date.now(), ttlMs: 60 * 1000 },
      [`cache:holidays:metropole:${year}`]: { data: { b: 2 }, fetchedAt: 0, ttlMs: 1 },
    });
    const { service } = createService(settings);
    await withFetch((url) => (url.includes(`${year + 1}.json`) ? jsonResponse({ c: 3 }) : errorResponse(500)), async (calls) => {
      const holidays = await service.getHolidaysForRegion('metropole');
      assert.deepEqual(holidays, { a: 1, b: 2, c: 3 });
      assert.equal(calls.length, 2);
    });
  });

  it('throws when the API fails and nothing is cached', async () => {
    const { service } = createService();
    await withFetch(() => errorResponse(404), async () => {
      await assert.rejects(service.getHolidaysForRegion('metropole'), /Holiday API error 404/);
    });
  });
});
