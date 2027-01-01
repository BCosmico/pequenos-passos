// Offline: every download is injected or served from a local server. Run with the unit config.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer, get as httpGet } from 'node:http';
import { crc32, deflateRawSync } from 'node:zlib';
import { fetchKmz, forecast } from '../scripts/forecast.mjs';

const sample = readFileSync(new URL('./fixtures/forecast/MOSMIX_L_08579.kmz', import.meta.url));
const NOW = new Date('2027-01-01T10:00:00Z');

// Runs forecast() and records console.warn calls.
async function run(request, now = NOW) {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    return { result: await forecast(request, now), warnings };
  } finally {
    console.warn = warn;
  }
}

async function expectFailure(request, message) {
  const { result, warnings } = await run(request);
  expect(result).toEqual({ fetchedAt: null, data: [] });
  expect(warnings).toHaveLength(1);
  if (message) expect(warnings[0]).toMatch(message);
}

// A KML in the DWD layout: one time step list, then one value per step for each element.
function kml(steps, { station = '08579', issue = '2027-01-01T15:00:00.000Z', TX, Rh02 }) {
  return `<?xml version="1.0" encoding="ISO-8859-1" standalone="yes"?>
<kml:kml xmlns:dwd="https://opendata.dwd.de/weather/lib/pointforecast_dwd_extension_V1_0.xsd" xmlns:kml="http://www.opengis.net/kml/2.2">
<kml:Document>
<dwd:IssueTime>${issue}</dwd:IssueTime>
<dwd:ForecastTimeSteps>
${steps.map(step => `<dwd:TimeStep>${step}</dwd:TimeStep>`).join('\n')}
</dwd:ForecastTimeSteps>
<kml:Placemark>
<kml:name>${station}</kml:name>
<kml:ExtendedData>
<dwd:Forecast dwd:elementName="TX"><dwd:value>${TX.join(' ')}</dwd:value></dwd:Forecast>
<dwd:Forecast dwd:elementName="Rh02"><dwd:value>${Rh02.join(' ')}</dwd:value></dwd:Forecast>
</kml:ExtendedData>
</kml:Placemark>
</kml:Document>
</kml:kml>`;
}

// One day per entry: 06 UTC has decoy values that must never be used; 18 UTC carries the real ones.
function days(list, options) {
  const steps = [], TX = [], Rh02 = [];
  for (const { date, tx = '-', rh = '-' } of list) {
    steps.push(`${date}T06:00:00.000Z`, `${date}T18:00:00.000Z`);
    TX.push('290.15', tx);
    Rh02.push('55', rh);
  }
  return kml(steps, { ...options, TX, Rh02 });
}

// Consecutive dates starting at `first` (YYYY-MM-DD), all with the same values.
function dates(first, count, tx = '-', rh = '-') {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(`${first}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + i);
    return { date: day.toISOString().slice(0, 10), tx, rh };
  });
}

// A one-entry zip like DWD's. `size` and `crc` can be overridden to build corrupt files.
function zipOf(text, { method = 8, size, crc, name = 'MOSMIX_L_test_08579.kml' } = {}) {
  const raw = Buffer.from(text, 'latin1');
  const packed = method === 8 ? deflateRawSync(raw) : raw;
  const nameBytes = Buffer.from(name);
  const uncompressed = size ?? raw.length;
  const checksum = crc ?? crc32(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(uncompressed, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(uncompressed, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(local.length + nameBytes.length + packed.length, 16);
  return Buffer.concat([local, nameBytes, packed, central, nameBytes, end]);
}

const serve = buffer => async () => buffer;

async function server(handler) {
  const srv = createServer(handler);
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${srv.address().port}/MOSMIX_L_LATEST_08579.kmz`,
    close: () => new Promise(resolve => { srv.closeAllConnections(); srv.close(resolve); }),
  };
}

test.describe('forecast from the real DWD sample', () => {
  test('issue time and the first two days are exact', async () => {
    const { result, warnings } = await run(serve(sample));
    expect(warnings).toEqual([]);
    expect(result).toEqual({
      fetchedAt: NOW.toISOString(),
      source: 'dwd-mosmix-08579',
      issued: '2027-01-01T15:00:00.000Z',
      data: expect.any(Array),
    });
    expect(result.data.slice(0, 2)).toEqual([
      { forecastDate: '2027-01-01', precipitaProb: 10, tMax: 14.2 },
      { forecastDate: '2027-01-02', precipitaProb: 35, tMax: 15.9 },
    ]);
    expect(result.data.length).toBeGreaterThan(5);
  });
});

test.describe('missing values are left out, never invented', () => {
  test('one missing or invalid value drops only its key', async () => {
    const text = days([
      { date: '2027-07-14', tx: '290.15', rh: '20' },
      { date: '2027-07-15', tx: '289.15', rh: '-' },
      { date: '2027-07-16', tx: 'NaN', rh: '150.00' },
      { date: '2027-07-17', tx: 'Infinity', rh: '-' },
    ]);
    const { result } = await run(serve(zipOf(text)));
    expect(result.data).toEqual([
      { forecastDate: '2027-07-14', precipitaProb: 20, tMax: 17 },
      { forecastDate: '2027-07-15', tMax: 16 },
    ]);
  });

  test('a day with no usable value is left out', async () => {
    const text = days([{ date: '2027-07-14', tx: '-', rh: '-' }, { date: '2027-07-15', tx: '290.15', rh: '-' }]);
    const { result } = await run(serve(zipOf(text)));
    expect(result.data).toEqual([{ forecastDate: '2027-07-15', tMax: 17 }]);
  });

  test('today missing gives no entry for today and keeps later days', async () => {
    const text = days([{ date: '2027-01-01', tx: '-', rh: '-' }, ...dates('2027-01-02', 2, '289.15', '40.00')]);
    const { result } = await run(serve(zipOf(text)));
    expect(result.data).toEqual([
      { forecastDate: '2027-01-02', precipitaProb: 40, tMax: 16 },
      { forecastDate: '2027-01-03', precipitaProb: 40, tMax: 16 },
    ]);
  });

  test('tMax is one decimal, with no float noise and no -0', async () => {
    const text = days([
      { date: '2027-07-14', tx: '287.35' },
      { date: '2027-07-15', tx: '287.30' },
      { date: '2027-07-16', tx: '273.14' },
      { date: '2027-07-17', tx: '273.15' },
    ]);
    const { result } = await run(serve(zipOf(text)));
    expect(result.data.map(entry => entry.tMax)).toEqual([14.2, 14.2, 0, 0]);
    expect(Object.is(result.data[2].tMax, 0)).toBe(true);
  });
});

test.describe('summer time and the October change', () => {
  test('a July file gives the Lisbon date of each 18 UTC step', async () => {
    const text = days(dates('2027-07-14', 2, '298.15', '10.00'));
    const { result } = await run(serve(zipOf(text)));
    expect(result.data).toEqual([
      { forecastDate: '2027-07-14', precipitaProb: 10, tMax: 25 },
      { forecastDate: '2027-07-15', precipitaProb: 10, tMax: 25 },
    ]);
  });

  test('steps across the clock change keep their dates', async () => {
    const text = days(dates('2027-10-29', 4, '290.15', '5.00'));
    const { result } = await run(serve(zipOf(text)));
    expect(result.data.map(entry => entry.forecastDate)).toEqual(['2027-10-29', '2027-10-30', '2027-10-31', '2027-11-01']);
  });
});

test.describe('bad or oversized files give the empty result', () => {
  test('a truncated zip fails', async () => {
    const zip = zipOf(days(dates('2027-07-14', 1, '290.15')));
    await expectFailure(serve(zip.subarray(0, zip.length - 10)));
  });

  test('a flipped byte in a stored file fails the CRC', async () => {
    const zip = zipOf(days(dates('2027-07-14', 1, '290.15')), { method: 0 });
    zip[30 + 'MOSMIX_L_test_08579.kml'.length + 5] ^= 0xff;
    await expectFailure(serve(zip), /checksum/);
  });

  test('a flipped byte in a deflated file fails', async () => {
    const zip = zipOf(days(dates('2027-07-14', 1, '290.15')));
    zip[30 + 'MOSMIX_L_test_08579.kml'.length + 4] ^= 0xff;
    await expectFailure(serve(zip));
  });

  test('random bytes fail', async () => {
    await expectFailure(serve(Buffer.from(Uint8Array.from({ length: 500 }, (_, i) => (i * 37 + 11) & 255))));
  });

  test('a stored (uncompressed) file is read', async () => {
    const { result } = await run(serve(zipOf(days(dates('2027-07-14', 1, '290.15', '20.00')), { method: 0 })));
    expect(result.data).toEqual([{ forecastDate: '2027-07-14', precipitaProb: 20, tMax: 17 }]);
  });

  test('an unpacked file over 8 MB fails, declared or real', async () => {
    const big = '0'.repeat(9 << 20);
    await expectFailure(serve(zipOf(big)), /too large/);
    await expectFailure(serve(zipOf(big, { size: 1000 })));
  });

  test('a download over 1 MB fails and is cut off', async () => {
    const srv = await server((req, res) => {
      res.writeHead(200);
      res.end(Buffer.alloc((1 << 20) + 1));
    });
    try {
      await expect(fetchKmz(srv.url, { get: httpGet })).rejects.toThrow(/too large/);
    } finally {
      await srv.close();
    }
  });
});

test.describe('the real download function', () => {
  test('a 200 response returns the bytes', async () => {
    const srv = await server((req, res) => res.end(sample));
    try {
      expect(Buffer.compare(await fetchKmz(srv.url, { get: httpGet }), sample)).toBe(0);
    } finally {
      await srv.close();
    }
  });

  test('a non-200 status and a redirect are refused', async () => {
    const missing = await server((req, res) => { res.writeHead(404); res.end(); });
    const moved = await server((req, res) => { res.writeHead(302, { location: '/elsewhere' }); res.end(); });
    try {
      await expect(fetchKmz(missing.url, { get: httpGet })).rejects.toThrow(/status 404/);
      await expect(fetchKmz(moved.url, { get: httpGet })).rejects.toThrow(/status 302/);
    } finally {
      await missing.close();
      await moved.close();
    }
  });

  test('a silent server times out, and forecast() then gives the empty result', async () => {
    const srv = await server(() => {});
    try {
      await expect(fetchKmz(srv.url, { get: httpGet, timeoutMs: 200 })).rejects.toThrow(/timeout/);
      const request = url => fetchKmz(url, { get: httpGet, timeoutMs: 200 });
      const { result, warnings } = await run(request);
      expect(result).toEqual({ fetchedAt: null, data: [] });
      expect(warnings).toHaveLength(1);
    } finally {
      await srv.close();
    }
  });
});

test.describe('wrong or inconsistent files give the empty result', () => {
  test('another station is refused', async () => {
    await expectFailure(serve(zipOf(days(dates('2027-07-14', 1, '290.15'), { station: '08580' }))), /station/);
  });

  test('a value count that differs from the time steps is refused', async () => {
    const text = days(dates('2027-07-14', 2, '290.15')).replace(/(elementName="TX"><dwd:value>)\s*\S+/, '$1');
    await expectFailure(serve(zipOf(text)), /values/);
  });

  test('a file with no usable day is refused', async () => {
    await expectFailure(serve(zipOf(days(dates('2027-07-14', 2)))), /no usable day/);
  });
});
