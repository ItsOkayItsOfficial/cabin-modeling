/** Sun position and season presets. The site is at about 39.8 degrees north; model north is taken from the owner's sketch. */
import { smooth } from './units.js';

export const LATITUDE = 39.8;

const RAD = Math.PI / 180;

// `clock` is the difference between clock time and solar time (daylight saving). `tint` recolours leaves and ground cover.
export const SEASONS = [
  { id: 'photo', name: 'As photographed', snow: true, christmas: true },
  { id: 'winter', name: 'Winter', date: '21 Dec', day: 355, clock: 0, snow: true, christmas: true },
  { id: 'spring', name: 'Spring', date: '30 Apr', day: 120, clock: 1, tint: { ground: '#cfe3a6', aspen: '#a5bb52', shrub: '#7d9550', grass: '#8fa050', brush: '#b9d08a' } },
  { id: 'summer', name: 'Summer', date: '21 Jun', day: 172, clock: 1, tint: { ground: '#fbf0c4', aspen: '#7f9440', shrub: '#5f7a45', grass: '#b09a58', brush: '#8fae78' } },
  { id: 'autumn', name: 'Autumn', date: '10 Oct', day: 283, clock: 1, tint: { ground: '#f0d3a2', aspen: '#dca21f', shrub: '#94603a', grass: '#b8893f', brush: '#ffb45e' } }
];

/** Altitude and azimuth in degrees; azimuth is clockwise from north. `hour` is clock time. */
export function sunPosition(day, hour, clock = 0, latitude = LATITUDE) {
  const decl = -23.44 * RAD * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const h = (hour - clock - 12) * 15 * RAD;
  const lat = latitude * RAD;
  const up = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(h);
  const east = -Math.cos(decl) * Math.sin(h);
  const north = Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(h);
  return { altitude: Math.asin(up) / RAD, azimuth: (Math.atan2(east, north) / RAD + 360) % 360 };
}

/** Clock times when the sun crosses the horizon of flat ground. */
export function dayLength(day, clock = 0, latitude = LATITUDE) {
  const decl = -23.44 * RAD * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const half = Math.acos(-Math.tan(latitude * RAD) * Math.tan(decl)) / RAD / 15;
  return { rise: 12 - half + clock, set: 12 + half + clock };
}

/** Light settings for a sun altitude: `day` runs from 0 (dark) to 1, `dusk` peaks with the sun on the horizon. */
export function lightFor(altitude) {
  return {
    day: smooth(-9, 8, altitude),
    dusk: smooth(-9, 0, altitude) * (1 - smooth(4, 16, altitude)),
    direct: smooth(-0.5, 14, altitude),
    warm: 1 - smooth(2, 28, altitude)
  };
}
