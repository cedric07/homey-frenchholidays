'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  shiftParisDateString,
  schoolHolidayTypeFromLabel,
  isActiveOnDate,
  labelOnDate,
} = require('../lib/calendarMatchers');
const { translateLabel } = require('../lib/labelTranslations');

describe('calendarMatchers.shiftParisDateString', () => {
  it('shifts across month, year and leap-day boundaries', () => {
    assert.equal(shiftParisDateString('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftParisDateString('2027-01-01', -1), '2026-12-31');
    assert.equal(shiftParisDateString('2028-03-01', -1), '2028-02-29');
    assert.equal(shiftParisDateString('2026-03-01', -1), '2026-02-28');
  });
});

describe('calendarMatchers.schoolHolidayTypeFromLabel', () => {
  it('recognises each school holiday', () => {
    assert.equal(schoolHolidayTypeFromLabel('Vacances de la Toussaint'), 'toussaint');
    assert.equal(schoolHolidayTypeFromLabel('Vacances de Noël'), 'noel');
    assert.equal(schoolHolidayTypeFromLabel("Vacances d'Hiver"), 'hiver');
    assert.equal(schoolHolidayTypeFromLabel('Vacances de Printemps'), 'printemps');
    assert.equal(schoolHolidayTypeFromLabel("Vacances d'Été"), 'ete');
    assert.equal(schoolHolidayTypeFromLabel("Vacances d'été"), 'ete');
  });

  it('ignores case, accents and zone suffixes', () => {
    assert.equal(schoolHolidayTypeFromLabel('VACANCES DE NOEL - Zone A'), 'noel');
  });

  it('returns other for unknown labels and null for empty ones', () => {
    assert.equal(schoolHolidayTypeFromLabel("Pont de l'Ascension"), 'other');
    assert.equal(schoolHolidayTypeFromLabel(''), null);
    assert.equal(schoolHolidayTypeFromLabel(null), null);
  });
});

describe('calendarMatchers.isActiveOnDate / labelOnDate', () => {
  const periods = [
    { label: 'Vacances de Noël', startDate: '2026-12-19', endDate: '2027-01-04' },
  ];

  it('includes the start date and excludes the end (back-to-school) date', () => {
    assert.equal(isActiveOnDate(periods, '2026-12-18'), false);
    assert.equal(isActiveOnDate(periods, '2026-12-19'), true);
    assert.equal(isActiveOnDate(periods, '2027-01-03'), true);
    assert.equal(isActiveOnDate(periods, '2027-01-04'), false);
  });

  it('returns the matching label or null', () => {
    assert.equal(labelOnDate(periods, '2026-12-25'), 'Vacances de Noël');
    assert.equal(labelOnDate(periods, '2027-01-04'), null);
    assert.equal(labelOnDate([], '2026-12-25'), null);
  });
});

describe('labelTranslations.translateLabel', () => {
  it('translates known labels to English', () => {
    assert.equal(translateLabel('Vacances de Noël', 'en'), 'Christmas holidays');
    assert.equal(translateLabel('14 juillet', 'en'), 'Bastille Day');
  });

  it('keeps unknown labels and French labels untouched', () => {
    assert.equal(translateLabel('Fête inconnue', 'en'), 'Fête inconnue');
    assert.equal(translateLabel('Vacances de Noël', 'fr'), 'Vacances de Noël');
    assert.equal(translateLabel(null, 'en'), null);
  });
});
