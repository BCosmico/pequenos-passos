// Snapshot the Lisbon forecast during the scheduled build. Keep visitor IPs local.
import { get } from 'node:https';

function fetchForecast(url) {
  return new Promise((resolve, reject) => {
    const req = get(url, { agent: false }, response => {
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error('IPMA status ' + response.statusCode));
        return;
      }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => body += chunk);
      response.on('error', reject);
      response.on('end', () => resolve(body));
    });
    req.on('error', reject);
    const timer = setTimeout(() => req.destroy(new Error('IPMA timeout')), 8000);
    req.once('close', () => clearTimeout(timer));
  });
}

export async function forecast(request = fetchForecast) {
  try {
    const body = await request('https://api.ipma.pt/open-data/forecast/meteorology/cities/daily/1110600.json');
    const { data } = JSON.parse(body);
    return { fetchedAt: new Date().toISOString(), data: data.map(({ forecastDate, precipitaProb, tMax }) =>
      ({ forecastDate, precipitaProb, tMax })) };
  } catch (error) {
    console.warn('IPMA forecast unavailable', error);
    return { fetchedAt: null, data: [] };
  }
}
