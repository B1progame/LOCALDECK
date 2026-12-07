import { useEffect, useMemo, useState } from 'react';
import { Check, Gamepad2, Plus, Play, Trash2 } from 'lucide-react';
import { language, t } from './i18n';
import { DEMOS, type DemoKind, demoCover } from './demos';
import { PageHeading } from './shared';
import type { LibraryItem } from './types';

const KINDS: Array<{ id: 'all' | DemoKind; label: () => string }> = [
  { id: 'all', label: () => t('All') }, { id: 'game', label: () => t('Games') }, { id: 'horror', label: () => t('Horror') },
  { id: 'physics', label: () => t('Physics') }, { id: 'tool', label: () => t('Tools') }, { id: 'learn', label: () => t('Learning') }, { id: 'music', label: () => t('Music') },
];

/** The demo catalogue: every demo can be added to the library and removed again on its own. */
export function DemosPage({ items, busy, add, remove, addAll, removeAll, open }: {
  items: LibraryItem[]; busy: boolean; add: (file: string) => void; remove: (file: string) => void; addAll: () => void; removeAll: () => void; open: (item: LibraryItem) => void;
}) {
  const [kind, setKind] = useState<'all' | DemoKind>('all');
  const [covers, setCovers] = useState<Record<string, string>>({});
  useEffect(() => { void Promise.all(DEMOS.map(async d => [d.file, await demoCover(d.file)] as const)).then(list => setCovers(Object.fromEntries(list.filter(([, svg]) => svg).map(([file, svg]) => [file, `data:image/svg+xml;utf8,${encodeURIComponent(svg!)}`])))); }, []);
  const byFile = useMemo(() => new Map(items.map(item => [item.originalFilename, item])), [items]);
  const shown = DEMOS.filter(d => kind === 'all' || d.kind === kind);
  const installed = DEMOS.filter(d => byFile.has(d.file)).length;
  const text = (d: typeof DEMOS[number]) => (language() === 'de' ? d.de : d.en);
  return <>
    <PageHeading eyebrow={t('Demos')} title={t('Demo projects')} description={t('Try the examples. Add the ones you like to your library and remove them again any time. Your own projects are never touched.')} action={<div className="demo-actions"><button className="button" disabled={busy || installed === DEMOS.length} onClick={addAll}><Plus size={16}/>{t('Add all')}</button><button className="button" disabled={busy || !installed} onClick={removeAll}><Trash2 size={16}/>{t('Remove all')}</button></div>}/>
    <div className="demo-filter" role="group" aria-label={t('Category')}>{KINDS.map(k => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label()}</button>)}</div>
    <div className="demo-grid">{shown.map(d => {
      const item = byFile.get(d.file);
      return <article key={d.file} className={`demo-card ${d.kind}`}>
        <div className="demo-cover">{covers[d.file] ? <img src={covers[d.file]} alt="" loading="lazy"/> : <Gamepad2 size={34}/>}<span className="demo-kind">{KINDS.find(k => k.id === d.kind)!.label()}</span></div>
        <div className="demo-body"><h3>{d.title}</h3><p>{text(d)}</p>
          <div className="demo-buttons">{item
            ? <><button className="button primary" onClick={() => open(item)}><Play size={16}/>{t('Open')}</button><button className="button" disabled={busy} onClick={() => remove(d.file)} aria-label={t('Remove {0}', d.title)}><Trash2 size={16}/>{t('Remove')}</button><span className="demo-added"><Check size={14}/>{t('In your library')}</span></>
            : <button className="button primary" disabled={busy} onClick={() => add(d.file)}><Plus size={16}/>{t('Add to library')}</button>}</div>
        </div>
      </article>;
    })}</div>
  </>;
}
