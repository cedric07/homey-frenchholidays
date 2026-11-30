'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const DayInfoService = require('../lib/DayInfoService');
const { createSettings, silentLogger } = require('./helpers/fakeSettings');

function createService(initialSettings = {}) {
  const settings = createSettings(initialSettings);
  const homey = {
    settings,
    geolocation: { getLatitude: () => null, getLongitude: () => null },
  };
  return { service: new DayInfoService(homey, silentLogger(), silentLogger()), settings };
}

function snapshot(date, { publicHoliday = {}, schoolHoliday = {} } = {}) {
  return {
    date,
    publicHoliday: Object.assign({
      isHoliday: false,
      label: null,
      nextLabel: null,
      daysUntilNext: null,
      isHolidayTomorrow: false,
    }, publicHoliday),
    schoolHoliday: Object.assign({
      isActive: false,
      currentLabel: null,
      nextLabel: null,
      daysUntilNext: null,
      daysUntilEnd: null,
      startsToday: false,
      endedToday: false,
    }, schoolHoliday),
  };
}

function types(changes) {
  return changes.map((c) => c.type).sort();
}

describe('DayInfoService.detectChanges', () => {
  it('returns nothing without a snapshot', () => {
    const { service } = createService();
    assert.deepEqual(service.detectChanges(), []);
  });

  it('fires active states on app restart (no previous snapshot)', () => {
    const { service } = createService();
    service._snapshot = snapshot('2026-12-25', {
      publicHoliday: { isHoliday: true },
      schoolHoliday: { isActive: true },
    });
    assert.deepEqual(types(service.detectChanges()), ['public_holiday_today', 'school_holiday_starts']);
  });

  it('fires the end of a school holiday on restart on back-to-school day', () => {
    const { service } = createService();
    service._snapshot = snapshot('2027-01-04', { schoolHoliday: { endedToday: true } });
    assert.deepEqual(types(service.detectChanges()), ['school_holiday_ends']);
  });

  it('fires transitions between two snapshots', () => {
    const { service } = createService();
    service._previousSnapshot = snapshot('2026-12-18');
    service._snapshot = snapshot('2026-12-19', {
      publicHoliday: { isHolidayTomorrow: false },
      schoolHoliday: { isActive: true, startsToday: true },
    });
    assert.deepEqual(types(service.detectChanges()), ['school_holiday_starts']);

    service._previousSnapshot = snapshot('2026-12-24');
    service._snapshot = snapshot('2026-12-25', { publicHoliday: { isHoliday: true } });
    assert.deepEqual(types(service.detectChanges()), ['public_holiday_today']);

    service._previousSnapshot = snapshot('2027-01-03', { schoolHoliday: { isActive: true } });
    service._snapshot = snapshot('2027-01-04', { schoolHoliday: { endedToday: true } });
    assert.deepEqual(types(service.detectChanges()), ['school_holiday_ends']);
  });

  it('does not fire when nothing changes', () => {
    const { service } = createService();
    service._previousSnapshot = snapshot('2026-12-20', { schoolHoliday: { isActive: true } });
    service._snapshot = snapshot('2026-12-21', { schoolHoliday: { isActive: true } });
    assert.deepEqual(service.detectChanges(), []);
  });

  it('fires each trigger only once per day', () => {
    const { service } = createService();
    service._snapshot = snapshot('2026-12-25', { publicHoliday: { isHoliday: true } });
    assert.deepEqual(types(service.detectChanges()), ['public_holiday_today']);

    service.markTriggered('public_holiday_today', '2026-12-25');
    assert.deepEqual(service.detectChanges(), []);

    service._snapshot = snapshot('2026-12-26', { publicHoliday: { isHoliday: true } });
    assert.deepEqual(types(service.detectChanges()), ['public_holiday_today']);
  });
});

describe('DayInfoService.markTriggered', () => {
  it('persists the trigger and prunes entries older than 14 days', () => {
    const { service, settings } = createService({
      triggeredEvents: {
        'school_holiday_starts:2026-11-01': true,
        'school_holiday_ends:2026-11-16': true,
      },
    });
    service.markTriggered('public_holiday_today', '2026-11-30');
    assert.deepEqual(settings.get('triggeredEvents'), {
      'school_holiday_ends:2026-11-16': true,
      'public_holiday_today:2026-11-30': true,
    });
  });
});

describe('DayInfoService.buildFlowTokens', () => {
  it('returns an empty object without a snapshot', () => {
    const { service } = createService();
    assert.deepEqual(service.buildFlowTokens(), {});
  });

  it('defaults missing values to empty strings and zeros', () => {
    const { service } = createService();
    assert.deepEqual(service.buildFlowTokens(snapshot('2026-11-30')), {
      public_holiday_label: '',
      school_holiday_label: '',
      days_until_public_holiday: 0,
      days_until_school_holiday: 0,
      days_until_school_holiday_end: 0,
    });
  });

  it('uses the current school holiday, or the next one', () => {
    const { service } = createService();
    const current = snapshot('2026-12-20', {
      publicHoliday: { label: null, daysUntilNext: 5 },
      schoolHoliday: { currentLabel: 'Vacances de Noël', nextLabel: "Vacances d'Hiver", daysUntilEnd: 15 },
    });
    assert.equal(service.buildFlowTokens(current).school_holiday_label, 'Vacances de Noël');
    assert.equal(service.buildFlowTokens(current).days_until_public_holiday, 5);
    assert.equal(service.buildFlowTokens(current).days_until_school_holiday_end, 15);

    const upcoming = snapshot('2026-11-30', { schoolHoliday: { nextLabel: 'Vacances de Noël', daysUntilNext: 19 } });
    assert.equal(service.buildFlowTokens(upcoming).school_holiday_label, 'Vacances de Noël');
    assert.equal(service.buildFlowTokens(upcoming).days_until_school_holiday, 19);
  });
});

describe('DayInfoService.compute', () => {
  function stubServices(service, calls) {
    service.holidayService.getHolidayInfo = async (region) => {
      calls.push(['holiday', region]);
      return {
        isHoliday: true, label: 'Jour de Noël', nextLabel: '1er janvier', yesterdayLabel: null, tomorrowLabel: null,
      };
    };
    service.schoolHolidayService.getHolidayInfo = async (zone) => {
      calls.push(['school', zone]);
      return { isActive: true, currentLabel: 'Vacances de Noël', nextLabel: "Vacances d'Hiver" };
    };
  }

  it('uses default settings and keeps French labels', async () => {
    const { service } = createService();
    const calls = [];
    stubServices(service, calls);
    const result = await service.compute(new Date('2026-12-25T12:00:00Z'));
    assert.deepEqual(calls.sort(), [['holiday', 'metropole'], ['school', 'Zone A']]);
    assert.equal(result.date, '2026-12-25');
    assert.equal(result.publicHoliday.label, 'Jour de Noël');
    assert.equal(result.schoolHoliday.currentLabel, 'Vacances de Noël');
  });

  it('uses the configured zone and region and translates labels to English', async () => {
    const { service } = createService({ schoolZone: 'Zone C', holidayRegion: 'alsace-moselle', labelLanguage: 'en' });
    const calls = [];
    stubServices(service, calls);
    const result = await service.compute(new Date('2026-12-25T12:00:00Z'));
    assert.deepEqual(calls.sort(), [['holiday', 'alsace-moselle'], ['school', 'Zone C']]);
    assert.equal(result.publicHoliday.label, 'Christmas Day');
    assert.equal(result.publicHoliday.nextLabel, "New Year's Day");
    assert.equal(result.schoolHoliday.currentLabel, 'Christmas holidays');
    assert.equal(result.schoolHoliday.nextLabel, 'Winter holidays');
  });

  it('keeps the previous snapshot on update', async () => {
    const { service } = createService();
    stubServices(service, []);
    const first = await service.update(new Date('2026-12-24T12:00:00Z'));
    const second = await service.update(new Date('2026-12-25T12:00:00Z'));
    assert.equal(service.getPreviousSnapshot(), first);
    assert.equal(service.getSnapshot(), second);
  });
});
