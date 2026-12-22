/** Derived game-coordinate map database.
 * © OpenStreetMap contributors — https://www.openstreetmap.org/copyright
 * This derived data is available under ODbL 1.0:
 * https://opendatacommons.org/licenses/odbl/1-0/
 * Public source way IDs/versions and transform method:
 * docs/Deokjeok_Public_Map_Review.md. No geographic coordinates here.
 */
type XY=readonly [number,number];
export const deokRoad:XY[]=[[365.71,-50.09],[367.25,-44.85],[369.43,-39.48],[371.79,-33.79],[376.04,-26.83],[381.32,-20.58],[385.23,-16.68],[390.94,-12.95],[396.54,-9.76],[404.64,-6.3]];
/** OSM way 511786031. Official 650 m × 8.5 m; local line 162.64 m. */
export const MAP_BRIDGE_CENTER:readonly XY[]=[[410.89,-4.10],[458.45,11.53],[527.26,35.21],[553.70,51.34],[560.51,56.97]];
export const soyaRoad:XY[]=[[570.20,65.75],[577.60,73.24],[585.61,83.51],[590.15,88.28],[596.91,95.76],[598.95,96.76],[607.42,101.40],[616.86,105.89],[627.97,111.43],[630.55,113.22],[634.62,116.87],[639.25,121.23],[644.71,125.69]];
export const djPierRoad:XY[]=[[405.19,-48.54],[399.86,-49.06],[386.76,-50.23],[372.08,-51.55],[365.71,-50.09]];
export const MAP_PIER_LINES = [
  {id:'dj-map-dowu', a:[425.93,-44.69],b:[465.20,-12.42],source:'way/964699416; node/8923291688'},
  {id:'dj-map-soya', a:[556.99,52.01],b:[579.58,15.37],source:'way/1192981657'},
  {id:'dj-map-mungap', a:[-504.14,1542.19],b:[-487.26,1527.88],source:'way/916491753'},
] as const;

/** OSM way 1192981657 v1 is a service road, not a surveyed pier outline.
 * Its interior point and connecting public road ways were rechecked.
 * These authored points remain map data in game metres; the game access
 * design in archipelago-mapped.ts is NOT part of the public map database. */
export const soyaHarborService:readonly XY[]=[[556.97,51.99],[558.30,48.36],[579.58,15.37]];
/** Residential approach from the interior node to Soya-ro, way 1192981656 v2. */
export const soyaHarborNorthRoad:readonly XY[]=[[556.97,51.99],[555.59,55.76],[555.61,58.22],[555.69,60.59],[557.31,62.91],[567.06,70.29],[572.63,74.94],[578.27,83.84],[581.61,85.51],[584.22,85.10],[585.62,83.47]];
/** Soya-ro 7beon-gil, OSM way 511786024 v4. */
export const soyaHarborSouthRoad:readonly XY[]=[[556.97,51.99],[559.14,53.15],[573.36,61.43],[588.91,65.69],[624.10,70.08],[632.48,78.33],[634.44,80.94],[635.72,82.10],[636.13,84.50],[636.49,85.81]];
