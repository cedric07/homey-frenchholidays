'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  toParisDateString,
  daysBetween,
  getParisTimeParts,
  msUntilNextParisTime,
  shiftParisDate,
} = require('../lib/dateUtils');

function withNow(iso, run) {
  const previous = Date.now;
  Date.now = () => new Date(iso).getTime();
  try {
    return run();
  } finally {
    Date.now = previous;
  }
}

describe('dateUtils.toParisDateString', () => {
  it('uses the Paris day, not the UTC day (winter, UTC+1)', () => {
    assert.equal(toParisDateString(new Date('2026-01-01T23:30:00Z')), '2026-01-02');
    assert.equal(toParisDateString(new Date('2026-01-01T22:59:00Z')), '2026-01-01');
  });

  it('uses the Paris day, not the UTC day (summer, UTC+2)', () => {
    assert.equal(toParisDateString(new Date('2026-07-13T22:30:00Z')), '2026-07-14');
    assert.equal(toParisDateString(new Date('2026-07-13T21:59:00Z')), '2026-07-13');
  });
});

describe('dateUtils.getParisTimeParts', () => {
  it('applies the winter and summer offsets', () => {
    assert.deepEqual(getParisTimeParts(new Date('2026-01-15T10:15:30Z')), { hour: 11, minute: 15, second: 30 });
    assert.deepEqual(getParisTimeParts(new Date('2026-07-15T10:15:30Z')), { hour: 12, minute: 15, second: 30 });
  });
});

describe('dateUtils.daysBetween', () => {
  it('counts calendar days', () => {
    assert.equal(daysBetween(new Date('2026-11-30T12:00:00Z'), new Date('2026-12-19T12:00:00Z')), 19);
    assert.equal(daysBetween(new Date('2026-11-30T12:00:00Z'), new Date('2026-11-30T20:00:00Z')), 0);
  });

  it('is not thrown off by DST changes', () => {
    assert.equal(daysBetween(new Date('2026-03-28T12:00:00Z'), new Date('2026-03-30T12:00:00Z')), 2);
    assert.equal(daysBetween(new Date('2026-10-24T12:00:00Z'), new Date('2026-10-26T12:00:00Z')), 2);
  });
});

describe('dateUtils.shiftParisDate', () => {
  it('shifts across month and year boundaries', () => {
    assert.equal(shiftParisDate(new Date('2026-02-28T12:00:00Z'), 1).toISOString().slice(0, 10), '2026-03-01');
    assert.equal(shiftParisDate(new Date('2026-12-31T12:00:00Z'), 1).toISOString().slice(0, 10), '2027-01-01');
    assert.equal(shiftParisDate(new Date('2026-01-01T12:00:00Z'), -1).toISOString().slice(0, 10), '2025-12-31');
  });

  it('starts from the Paris day', () => {
    // 23:30 UTC on Dec 31 is already Jan 1 in Paris.
    assert.equal(shiftParisDate(new Date('2026-12-31T23:30:00Z'), 0).toISOString().slice(0, 10), '2027-01-01');
  });
});

describe('dateUtils.msUntilNextParisTime', () => {
  it('returns the delay to the next occurrence today', () => {
    // 11:59 Paris (summer) -> 12:00 Paris.
    const ms = withNow('2026-07-01T09:59:00Z', () => msUntilNextParisTime(12, 0));
    assert.equal(ms, 60 * 1000);
  });

  it('rolls over to tomorrow once the time has passed', () => {
    // 12:00:30 Paris -> 12:00 tomorrow.
    const ms = withNow('2026-07-01T10:00:30Z', () => msUntilNextParisTime(12, 0));
    assert.equal(ms, 24 * 60 * 60 * 1000 - 30 * 1000);
  });

  it('accounts for the spring-forward day', () => {
    // 00:00 Paris on 2026-03-29 (winter) -> 12:00 Paris (summer) = 10:00 UTC, 11h later.
    const ms = withNow('2026-03-28T23:00:00Z', () => msUntilNextParisTime(12, 0));
    assert.equal(ms, 11 * 60 * 60 * 1000);
  });

  it('targets midnight correctly', () => {
    // 23:59 Paris (winter) -> 00:00 Paris.
    const ms = withNow('2026-12-31T22:59:00Z', () => msUntilNextParisTime(0, 0));
    assert.equal(ms, 60 * 1000);
  });
});
