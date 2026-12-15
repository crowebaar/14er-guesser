import { useEffect, useState } from 'react';
import type { Peak } from '../types';

export interface PeakPhoto {
  file: string;
  caption: string | null;
  /** Commons thumbnail (≈960 px wide), loaded straight from Wikimedia. */
  src: string;
  /** Same thumbnail on upload.wikimedia.org, tried if `src` fails. */
  fallback: string | null;
  width: number;
  height: number;
  page: string;
  author: string | null;
  license: string | null;
  licenseUrl: string | null;
}

export interface Facts {
  article: string;
  url: string;
  /** Set when Wikipedia covers this sub-peak only inside its parent's article. */
  aboutParent: string | null;
  elevationFt: number | null;
  elevationDatum: string | null;
  prominenceFt: number | null;
  isolationMi: number | null;
  fourteenerRank: number | null;
  firstAscent: string | null;
  easiestRoute: string | null;
  story: string;
  photo: PeakPhoto | null;
}

type FactsFile = Record<string, Facts>;

// Loaded on demand (only after a round ends), so the stories never ship in the main bundle.
let cache: Promise<FactsFile> | null = null;
const loadFacts = () => (cache ??= import('../data/facts.json').then((m) => m.default as unknown as FactsFile));

const ft = (v: number) => `${Math.round(v).toLocaleString('en-US')} ft`;
const m = (v: number) => `${Math.round(v * 0.3048).toLocaleString('en-US')} m`;
const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

/** Post-round card: photo, key stats and a short story, à la a travel-guide blurb. */
export function PeakFacts({ peak }: { peak: Peak }) {
  const [facts, setFacts] = useState<Facts | null | undefined>(undefined);
  /** 0 = primary URL, 1 = fallback URL, 2 = give up and hide the photo. */
  const [imgTry, setImgTry] = useState(0);

  useEffect(() => {
    let live = true;
    setFacts(undefined);
    setImgTry(0);
    loadFacts().then(
      (all) => { if (live) setFacts(all[peak.id] ?? null); },
      () => { if (live) setFacts(null); },
    );
    return () => { live = false; };
  }, [peak.id]);

  if (facts === undefined) return <section className="facts facts--loading" aria-busy="true" />;
  if (facts === null) return null;

  const stats: [string, string][] = [];
  if (facts.elevationFt) stats.push(['Elevation', `${ft(facts.elevationFt)} · ${m(facts.elevationFt)}`]);
  if (facts.fourteenerRank) stats.push(['Height rank', `${ordinal(facts.fourteenerRank)} of Colorado’s 14ers`]);
  if (facts.prominenceFt) stats.push(['Prominence', ft(facts.prominenceFt)]);
  if (facts.isolationMi) stats.push(['Isolation', `${facts.isolationMi.toFixed(1)} mi`]);
  stats.push(['Range', `${peak.range}${peak.ranked ? '' : ' · unranked sub-peak'}`]);
  if (facts.easiestRoute) stats.push(['Easiest route', facts.easiestRoute]);
  if (facts.firstAscent) stats.push(['First ascent', facts.firstAscent]);

  const photo = facts.photo;
  const paras = facts.story.split(/\n\n+/);

  return (
    <section className="facts" aria-label={`About ${peak.name}`}>
      {photo && imgTry < 2 && (
        <figure className="facts__photo">
          <img
            src={imgTry === 0 ? photo.src : photo.fallback ?? photo.src}
            width={photo.width}
            height={photo.height}
            alt={photo.caption ?? `${peak.name}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgTry((t) => (t === 0 && photo.fallback ? 1 : 2))}
          />
          <figcaption>
            {photo.caption && <span className="facts__caption">{photo.caption} </span>}
            <span className="facts__credit">
              Photo:{' '}
              <a href={photo.page} target="_blank" rel="noopener noreferrer">{photo.author ?? 'Wikimedia Commons'}</a>
              {photo.license && (
                <>
                  {' · '}
                  {photo.licenseUrl ? (
                    <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer license">{photo.license}</a>
                  ) : photo.license}
                </>
              )}
            </span>
          </figcaption>
        </figure>
      )}

      <div className="facts__body">
        <h3 className="facts__title">About {peak.name}</h3>
        <dl className="facts__stats">
          {stats.map(([k, v]) => (
            <div key={k} className={v.length > 28 ? 'facts__wide' : undefined}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {facts.elevationFt && (
          <p className="facts__note">
            Stats from Wikipedia’s infobox{facts.elevationDatum ? ` (elevation: ${facts.elevationDatum})` : ''}. Published
            elevations differ by a few feet between surveys, so the story below may quote another figure.
          </p>
        )}
        {facts.aboutParent && (
          <p className="facts__note">Wikipedia covers {peak.name} in its article on {facts.aboutParent}.</p>
        )}
        <div className="facts__story">
          {paras.map((p, i) => <p key={i}>{p}</p>)}
        </div>
        <p className="facts__source">
          From Wikipedia’s{' '}
          <a href={facts.url} target="_blank" rel="noopener noreferrer">{facts.article}</a> article
          {' '}(<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer license">CC BY-SA 4.0</a>).
        </p>
      </div>
    </section>
  );
}
