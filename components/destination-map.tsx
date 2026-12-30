'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { LocateFixed, MapPin, RotateCw, Shuffle } from 'lucide-react';
import {
  FullscreenControl, LngLatBounds, Map as LibreMap, Marker, NavigationControl, getVersion, setWorkerUrl,
  type GeoJSONSource, type StyleSpecification,
} from 'maplibre-gl';
import type { FeatureCollection, MultiLineString, Point } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { destinationTitle, highlightKey } from '@/lib/geography';
import { locales, translate, type Translate } from '@/lib/i18n';
import type { Entry, Language } from '@/lib/model';
import type { Photo } from './destination-photos';
import { MapPreview } from './map-preview';
import { usePresentation } from './presentation';
import { Button } from './ui';

type Projection = 'mercator' | 'globe';
type Location = { entry: Entry; point: [number, number] };
type Visit = 'visited' | 'not_visited' | 'visitUnknown';

const pointSource = 'lifeatlas-points';
const boundaries = 'lifeatlas-boundaries';
const highlight = 'lifeatlas-highlight';
const countryQuery = 'lifeatlas-country-query';
const routeSource = 'lifeatlas-route';
const clusters = 'lifeatlas-clusters';
const singles = 'lifeatlas-unclustered';
const visitStates: Visit[] = ['visited', 'not_visited', 'visitUnknown'];
const worldCenter: [number, number] = [73, 19];
const style: StyleSpecification = {
  version: 8,
  sources: {
    [boundaries]: { type: 'geojson', data: '/world.geojson', attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">Natural Earth</a>' },
  },
  sky: { 'sky-color': '#101b22', 'fog-color': '#243341', 'horizon-color': '#9ab8bf', 'atmosphere-blend': 0.45 },
  layers: [
    { id: 'ocean', type: 'background', paint: { 'background-color': '#172a36' } },
    { id: 'land', type: 'fill', source: boundaries, filter: ['!=', ['get', 'overlay'], true], paint: { 'fill-color': '#40574e' } },
    { id: 'borders', type: 'line', source: boundaries, filter: ['!=', ['get', 'overlay'], true], paint: { 'line-color': '#a4b9a4', 'line-opacity': 0.5, 'line-width': 0.7 } },
  ],
};

function visit(entry: Entry): Visit {
  return entry.data.visit_status ?? 'visitUnknown';
}

function markerLabel(item: Entry, lang: Language) {
  return [destinationTitle(item, lang), item.data.coordinate_label].filter(Boolean).join(' · ');
}

function mapOverview(map: LibreMap, projection: Projection, locations: Location[], reduced: boolean, indonesiaMode: boolean) {
  map.stop();
  if (locations.length === 0) {
    map.jumpTo({ center: indonesiaMode ? [118, -3] : worldCenter, zoom: indonesiaMode ? 2.8 : 0.8, bearing: 0, pitch: 0 });
    return;
  }
  const bounds = new LngLatBounds();
  for (const { point } of locations) bounds.extend(point);
  const padding = Math.min(60, Math.round(map.getContainer().clientWidth / 8));
  const camera = map.cameraForBounds(bounds, { padding, maxZoom: projection === 'globe' ? 2.8 : 5 });
  const spansWorld = bounds.getEast() - bounds.getWest() > 180;
  const center = projection === 'globe' && spansWorld ? worldCenter : camera?.center ?? worldCenter;
  const target = { center, zoom: camera?.zoom ?? 0.8, bearing: 0, pitch: 0 };
  if (reduced) map.jumpTo(target);
  else map.easeTo({ ...target, duration: 480 });
}

function focusLocation(map: LibreMap, projection: Projection, location: Location, reduced: boolean) {
  const target = { center: location.point, zoom: projection === 'globe' ? 2.7 : 5.6, pitch: 0 };
  if (reduced) map.jumpTo(target);
  else map.flyTo({ ...target, duration: 650 });
}

export default function DestinationMap({
  entries, t, lang, mapStyle, open, previewPictures, projection = 'mercator', reduced = true,
  routeLine, indonesiaMode = false, expectedPreview = false, relatedEntries = [], favoriteIds = [], favoriteBusy = false, toggleFavorite,
}: {
  entries: Entry[]; t: Translate; lang: Language; mapStyle: string | null; open?: (item: Entry) => void;
  previewPictures?: ReadonlyMap<string, Photo[]>; projection?: Projection; reduced?: boolean;
  routeLine?: MultiLineString; indonesiaMode?: boolean; expectedPreview?: boolean;
  relatedEntries?: Entry[]; favoriteIds?: string[]; favoriteBusy?: boolean; toggleFavorite?: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const lastView = useRef<{ map: LibreMap; projection: Projection; scope: string } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const { globeQuality } = usePresentation();
  const automaticLimit = useRef<number | null>(null);
  const isSoftware = useRef(false);
  const sourceData = useRef<FeatureCollection<Point, { entryId: string }> | null>(null);
  const explore = !!previewPictures;
  const locations = useMemo(() => entries.flatMap((entry): Location[] => {
    const { latitude, longitude, coordinate_source: source } = entry.data;
    return latitude != null && longitude != null && source ? [{ entry, point: [longitude, latitude] }] : [];
  }), [entries]);
  const points = useMemo((): FeatureCollection<Point, { entryId: string }> => ({
    type: 'FeatureCollection', features: locations.map(({ entry, point }) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { entryId: entry.id },
    })),
  }), [locations]);
  const selected = locations.find(({ entry }) => entry.id === selectedId);
  const country = selected ? highlightKey(selected.entry) : (indonesiaMode ? 'ID' : undefined);
  const number = new Intl.NumberFormat(locales[lang]);

  function selectLocation(location: Location) {
    setSelectedId(location.entry.id);
    if (status === 'ready' && map.current) focusLocation(map.current, projection, location, reduced);
  }

  const openMarker = useEffectEvent((location: Location) => {
    if (expectedPreview) {
      selectLocation(location);
      directory.current?.scrollIntoView({ block: 'nearest' });
    } else {
      if (explore) setSelectedId(location.entry.id);
      open?.(location.entry);
    }
  });
  const activeLocation = useEffectEvent(() => selected);
  const highlighted = useEffectEvent(() => country);
  const initialPoints = useEffectEvent(() => points);
  const applyQuality = useEffectEvent((instance: LibreMap) => {
    const caps = { auto: isSoftware.current ? 0.75 : 1.35, performance: 0.75, balanced: 1.25, high: 1.75 };
    const ratio = Math.min(window.devicePixelRatio, caps[globeQuality]);
    automaticLimit.current = globeQuality === 'auto' && projection === 'globe' ? caps.auto : null;
    if (Math.abs(instance.getPixelRatio() - ratio) >= 0.01) instance.setPixelRatio(ratio);
  });
  const automaticRotation = useEffectEvent(() => rotating && !reduced && projection === 'globe');
  const measure = useEffectEvent(() => {
    const current = map.current;
    if (!current) return;
    const scope = JSON.stringify([indonesiaMode, locations.map(({ entry, point }) => [entry.id, point])]);
    const previous = lastView.current;
    const sameScope = previous?.map === current && previous.scope === scope;
    if (sameScope && previous.projection === projection) return;
    lastView.current = { map: current, projection, scope };
    const center = current.getCenter();
    const zoom = current.getZoom();
    current.setProjection({ type: projection });
    if (!sameScope) mapOverview(current, projection, locations, reduced || previous?.map !== current, indonesiaMode);
    else if (selected) focusLocation(current, projection, selected, reduced);
    else current.jumpTo({ center, zoom: projection === 'globe' ? Math.min(zoom, 2.8) : zoom });
  });

  useEffect(() => {
    if (!container.current) return;
    const labels = translate(lang);
    let instance: LibreMap | undefined;
    try {
      setWorkerUrl(`/map-worker?v=${getVersion()}`);
      instance = new LibreMap({
        container: container.current, style: mapStyle ?? style, center: worldCenter, zoom: 0.8,
        minZoom: 0.25, maxZoom: mapStyle ? 18 : 9, scrollZoom: false, pitchWithRotate: false,
        renderWorldCopies: false, pixelRatio: Math.min(window.devicePixelRatio, 1.35),
        locale: {
          'NavigationControl.ZoomIn': labels('mapZoomIn'),
          'NavigationControl.ZoomOut': labels('mapZoomOut'),
          'FullscreenControl.Enter': labels('mapFullscreen'),
          'FullscreenControl.Exit': labels('mapExitFullscreen'),
        },
      });
      const current = instance;
      map.current = current;
      const gl = current.getCanvas().getContext('webgl2');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      isSoftware.current = !!info && /swiftshader|llvmpipe|software/i.test(String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)));
      applyQuality(current);
      current.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      if (explore) current.addControl(new FullscreenControl(), 'top-right');
      let ready = false;
      current.on('error', () => { if (!ready) setStatus('error'); });
      current.on('webglcontextlost', () => { setRotating(false); setStatus('error'); });
      current.on('webglcontextrestored', () => { if (ready) setStatus('ready'); });
      current.once('load', () => {
        if (!current.getSource(boundaries)) current.addSource(boundaries, { type: 'geojson', data: '/world.geojson' });
        current.addLayer({ id: countryQuery, type: 'fill', source: boundaries, paint: { 'fill-opacity': 0 } });
        current.addLayer({ id: highlight, type: 'fill', source: boundaries,
          filter: ['==', ['get', 'key'], highlighted() ?? ''],
          paint: { 'fill-color': '#d3b575', 'fill-opacity': 0.53, 'fill-outline-color': '#f0d9a5' } });
        current.addSource(routeSource, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        current.addLayer({ id: routeSource, type: 'line', source: routeSource,
          paint: { 'line-color': '#f2ca83', 'line-width': 2.5, 'line-opacity': 0.92, 'line-dasharray': [2, 1] } });
        if (explore) {
          const names = new Intl.DisplayNames(locales[lang], { type: 'region', fallback: 'none' });
          let hover = '';
          current.on('mousemove', countryQuery, event => {
            const feature = event.features?.find(item => item.properties.overlay) ?? event.features?.[0];
            const hint = tooltip.current;
            if (!feature || !hint) return;
            const key = String(feature.properties.key);
            hint.textContent = key === 'GB-SCT' ? labels('scotland') : key === 'GB-ENG' ? labels('england')
              : /^[A-Z]{2}$/.test(key) ? names.of(key) ?? feature.properties.label : feature.properties.label;
            hint.style.transform = `translate(${Math.min(event.point.x + 12, current.getContainer().clientWidth - 130)}px,${Math.max(0, event.point.y - 32)}px)`;
            hint.hidden = false;
            if (!highlighted() && hover !== key) current.setFilter(highlight, ['==', ['get', 'key'], key]);
            hover = key;
          });
          current.on('mouseleave', countryQuery, () => {
            hover = '';
            if (tooltip.current) tooltip.current.hidden = true;
            current.setFilter(highlight, ['==', ['get', 'key'], highlighted() ?? '']);
          });
        }
        sourceData.current = initialPoints();
        current.addSource(pointSource, {
          type: 'geojson', data: sourceData.current,
          cluster: explore, clusterMaxZoom: 4, clusterRadius: 43,
        });
        // Query the source clusters and points here. The HTML markers supply the visible buttons and labels.
        current.addLayer({ id: clusters, type: 'circle', source: pointSource,
          filter: ['has', 'point_count'], paint: { 'circle-radius': 13, 'circle-opacity': 0 } });
        current.addLayer({ id: singles, type: 'circle', source: pointSource,
          filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 4, 'circle-opacity': 0 } });
        measure();
        ready = true;
        setStatus('ready');
      });
    } catch {
      queueMicrotask(() => setStatus('error'));
    }
    return () => { instance?.remove(); map.current = null; };
  }, [mapStyle, explore, lang]);

  useEffect(() => {
    if (status === 'ready') measure();
  }, [projection, status, locations, reduced, indonesiaMode]);

  useEffect(() => {
    const instance = map.current;
    if (status === 'ready' && instance) applyQuality(instance);
  }, [projection, status, globeQuality]);

  useEffect(() => {
    if (status === 'ready') map.current?.setFilter(highlight, ['==', ['get', 'key'], country ?? '']);
  }, [country, status]);

  useEffect(() => {
    const source = status === 'ready' ? map.current?.getSource<GeoJSONSource>(routeSource) : undefined;
    source?.setData({ type: 'FeatureCollection', features: routeLine?.coordinates.length
      ? [{ type: 'Feature', geometry: routeLine, properties: {} }] : [] });
  }, [routeLine, status]);

  useEffect(() => {
    const instance = map.current;
    if (!rotating || reduced || projection !== 'globe' || status !== 'ready' || !instance) return;
    let frame = 0;
    let previous = performance.now();
    let slowFrames = 0;
    const rotate = (now: number) => {
      if (now - previous >= 32) {
        slowFrames = now - previous > 100 ? slowFrames + 1 : 0;
        if (!isSoftware.current && slowFrames >= 8 && automaticLimit.current != null && automaticLimit.current > 0.75) {
          automaticLimit.current = Math.max(0.75, automaticLimit.current - 0.1);
          slowFrames = 0;
          instance.setPixelRatio(Math.min(window.devicePixelRatio, automaticLimit.current));
        }
        const center = instance.getCenter();
        instance.jumpTo({ center: [center.lng + Math.min(100, now - previous) * 0.004, center.lat] });
        previous = now;
      }
      frame = requestAnimationFrame(rotate);
    };
    const stop = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.map-rotate')) return;
      setRotating(false);
    };
    frame = requestAnimationFrame(rotate);
    const events = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'blur'] as const;
    const observer = new IntersectionObserver(records => {
      if (records.some(record => !record.isIntersecting)) setRotating(false);
    }, { threshold: 0.02 });
    observer.observe(instance.getContainer());
    document.addEventListener('visibilitychange', stop);
    for (const event of events) window.addEventListener(event, stop, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', stop);
      for (const event of events) window.removeEventListener(event, stop, true);
    };
  }, [rotating, projection, status, reduced]);

  useEffect(() => {
    map.current?.triggerRepaint();
  }, [selectedId]);

  useEffect(() => {
    const instance = map.current;
    const source = status === 'ready' && instance?.getSource<GeoJSONSource>(pointSource);
    if (!source || !instance) return;
    const placeById = new Map(locations.map(location => [location.entry.id, location]));
    if (sourceData.current !== points) {
      sourceData.current = points;
      source.setData(points);
    }

    const labels = translate(lang);
    const format = new Intl.NumberFormat(locales[lang]);
    const pins = new Map<string, Marker>();
    let lastSync = -Infinity;
    let lastSelected: string | undefined;
    const syncPins = (force: boolean) => {
      const selected = activeLocation();
      const now = performance.now();
      const interval = isSoftware.current && automaticRotation() ? 180 : 100;
      if (!force && now - lastSync < interval && selected?.entry.id === lastSelected) return;
      lastSelected = selected?.entry.id;
      lastSync = now;
      const expected = new Set<string>();

      const addPlace = (location: Location) => {
        const key = `point:${location.entry.id}`;
        expected.add(key);
        let pin = pins.get(key);
        if (!pin) {
          const element = document.createElement(open ? 'button' : 'span');
          if (element instanceof HTMLButtonElement) {
            element.type = 'button';
            element.onclick = () => openMarker(location);
          } else {
            element.setAttribute('role', 'img');
          }
          element.className = 'map-marker';
          element.dataset.placeId = location.entry.id;
          element.dataset.visit = visit(location.entry);
          element.title = markerLabel(location.entry, lang);
          element.setAttribute('aria-label', element.title);
          pin = new Marker({ element }).setLngLat(location.point).addTo(instance);
          pins.set(key, pin);
        }
        const active = String(location.entry.id === selected?.entry.id);
        const element = pin.getElement();
        if (element.dataset.selected !== active) element.dataset.selected = active;
      };

      for (const feature of instance.queryRenderedFeatures({ layers: [clusters, singles] })) {
        if (feature.geometry.type !== 'Point') continue;
        const id = feature.properties.entryId;
        if (typeof id === 'string') {
          const location = placeById.get(id);
          if (location) addPlace(location);
          continue;
        }
        const clusterId: unknown = feature.properties.cluster_id;
        const size: unknown = feature.properties.point_count;
        if (typeof clusterId !== 'number' || typeof size !== 'number') continue;
        const point: [number, number] = [feature.geometry.coordinates[0], feature.geometry.coordinates[1]];
        const key = `cluster:${clusterId}`;
        expected.add(key);
        if (pins.has(key)) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'map-cluster';
        button.textContent = format.format(size);
        button.setAttribute('aria-label', `${labels('mapCluster')} · ${button.textContent}`);
        button.onclick = async () => {
          try {
            const zoom = await source.getClusterExpansionZoom(clusterId);
            const target = { center: point, zoom: Math.min(zoom + 0.2, instance.getMaxZoom()) };
            if (reduced) instance.jumpTo(target);
            else instance.easeTo({ ...target, duration: 470 });
          } catch { /* A filter change can invalidate a cluster while its zoom is loading. */ }
        };
        pins.set(key, new Marker({ element: button }).setLngLat(point).addTo(instance));
      }
      if (selected) addPlace(selected);
      for (const [key, marker] of pins) {
        if (expected.has(key)) continue;
        marker.remove();
        pins.delete(key);
      }
    };
    const render = () => syncPins(false);
    const settle = () => { if (!automaticRotation()) syncPins(true); };
    instance.on('render', render);
    instance.on('idle', settle);
    instance.triggerRepaint();
    return () => {
      instance.off('render', render);
      instance.off('idle', settle);
      for (const marker of pins.values()) marker.remove();
    };
  }, [status, locations, points, lang, open, reduced]);

  return <section className={explore ? 'map-panel map-explorer' : 'map-panel'} aria-label={t(projection === 'globe' ? 'globe' : 'map')}
    data-projection={projection} data-map-status={status} data-map-country={country} data-map-route={routeLine?.coordinates.length || undefined}>
    <div className="map-stage">
      <div ref={container} className="map-canvas" />
      {explore && <div ref={tooltip} className="map-country-tooltip" hidden />}
      {status === 'loading' && <p className="map-message" role="status">{t('mapLoading')}</p>}
      {status === 'error' && <p className="map-message" role="alert">{t('mapError')}</p>}
      {explore && <div className="map-actions">
        {status === 'ready' && <Button className="map-reset" variant="secondary" type="button" onClick={() => {
          setSelectedId(null);
          setRotating(false);
          if (map.current) mapOverview(map.current, projection, locations, reduced, indonesiaMode);
        }} aria-label={t('mapOverview')} title={t('mapOverview')}><LocateFixed size={17} /></Button>}
        {projection === 'globe' && status === 'ready' && <Button className="map-rotate" variant="secondary" type="button"
          disabled={reduced} aria-pressed={rotating && !reduced} aria-label={t('autoRotate')} title={t('autoRotate')}
          onClick={() => setRotating(value => !value)}><RotateCw size={17} /></Button>}
      </div>}
      {explore && <div className="map-legend">{visitStates.map(state =>
        <span key={state}><i aria-hidden="true" data-visit={state} />{t(state)}</span>)}</div>}
    </div>
    {explore ? <div ref={directory} className="map-directory">
      <Button className="map-random" type="button" variant="secondary" disabled={locations.length === 0}
        onClick={() => {
          const choices = locations.length > 1 ? locations.filter(item => item.entry.id !== selectedId) : locations;
          if (choices.length) selectLocation(choices[Math.floor(Math.random() * choices.length)]);
        }}><Shuffle size={16} /> {t('randomDestination')}</Button>
      {selected && <MapPreview key={selected.entry.id} entry={selected.entry} photos={previewPictures?.get(selected.entry.id) ?? []}
        favorite={favoriteIds.includes(selected.entry.id)} {...{ t, lang, relatedEntries, favoriteBusy, toggleFavorite, open }} />}
      <h3>{t('mapLocations')} <span>{number.format(locations.length)}</span></h3>
      {entries.length > locations.length && <p>{t('mapUnmapped')} · {number.format(entries.length - locations.length)}</p>}
      <ul className="map-locations">{locations.map(location => <li key={location.entry.id}>
        <button type="button" data-place-id={location.entry.id} aria-pressed={location.entry.id === selectedId}
          onClick={() => selectLocation(location)}>
          <MapPin size={16} aria-hidden="true" /><span>{markerLabel(location.entry, lang)}</span>
        </button>
      </li>)}</ul>
    </div> : locations.length > 0 && <ul className="map-locations">{locations.map(({ entry }) => <li key={entry.id}>
      {open ? <button className="text-link" type="button" onClick={() => open(entry)}>{markerLabel(entry, lang)}</button> : markerLabel(entry, lang)}
    </li>)}</ul>}
    {locations.length === 0 && <p>{t('noPins')}</p>}
  </section>;
}
