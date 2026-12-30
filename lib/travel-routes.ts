import type { MultiLineString } from 'geojson';

export type Coordinate = [number, number];
type Vector = [number, number, number];
const rad = Math.PI / 180;
const sphere = ([lng, lat]: Coordinate): Vector => [Math.cos(lat * rad) * Math.cos(lng * rad), Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad)];
const polar = ([x, y, z]: Vector): Coordinate => [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad];

function arc(start: Coordinate, end: Coordinate) {
  const a = sphere(start), b = sphere(end);
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  if (angle < 1e-7) return [start, end];
  const normal = b.map((value, index) => value - dot * a[index]);
  const length = Math.hypot(...normal);
  // Antipodal stops have several equally short great circles. Use a stable orthogonal direction.
  const direction = length > 1e-7 ? normal : Math.abs(a[2]) < 0.9 ? [-a[1], a[0], 0] : [0, -a[2], a[1]];
  const unit = direction.map(value => value / Math.hypot(...direction));
  const count = Math.max(2, Math.ceil(angle / (2 * rad)));
  return [start, ...Array.from({ length: count - 1 }, (_, index) => {
    const step = (index + 1) * angle / count;
    return polar(a.map((value, axis) => value * Math.cos(step) + unit[axis] * Math.sin(step)) as Vector);
  }), end];
}

export function travelRouteGeometry(stops: (Coordinate | undefined)[]): MultiLineString {
  const segments: Coordinate[][] = [];
  for (let index = 1; index < stops.length; index++) {
    const start = stops[index - 1], end = stops[index];
    if (!start || !end) continue;
    let line: Coordinate[] = [start];
    for (const point of arc(start, end).slice(1)) {
      const previous = line[line.length - 1];
      const jump = point[0] - previous[0];
      if (Math.abs(jump) > 180) {
        const edge = jump < 0 ? 180 : -180;
        const unwrapped = point[0] + 2 * edge;
        const ratio = unwrapped === previous[0] ? 0 : (edge - previous[0]) / (unwrapped - previous[0]);
        const latitude = previous[1] + ratio * (point[1] - previous[1]);
        line.push([edge, latitude]);
        segments.push(line);
        line = [[-edge, latitude]];
      }
      line.push(point);
    }
    segments.push(line);
  }
  return { type: 'MultiLineString', coordinates: segments };
}
