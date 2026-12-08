// The setup's "Scoring" page: the score list 0-9, the colour threshold and what
// each model's results count as. It is the one setup the CrystalEye desktop
// window uses too (table crystaleye_setup). For facility staff; the server
// checks that and refuses to save over a change made meanwhile.
//
// Unsaved changes are a draft kept per user (key crystaleye.setup.scoringDraft)
// with the saved version it started from. The tables sort by the saved values,
// so a row does not move while it is being edited.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Tip } from './help';
import styles from '../styles/PlateViewer.module.css';
import own from '../styles/ScoringSetup.module.css';
import { SortedTable, dateFormats, errorText } from './plate/shared';
import useCanWrite from './access';

const SCORES = Array.from({ length: 10 }, (_, i) => i);
const MAX_DESCRIPTION = 64;
const COLOUR = /^#[0-9a-fA-F]{6}$/;
// Classes RockMaker's models give that the built-in setup does not count.
const OTHER_CLASSES = { 18: ['O Sherlock'], 12: ['Negative Hit'] };

const isDraft = value => value === null || (typeof value === 'object' && !!value.setup
  && Array.isArray(value.setup.levels) && value.setup.levels.length === SCORES.length
  && value.setup.levels.every(l => l && typeof l.description === 'string' && typeof l.colour === 'string')
  && typeof value.setup.threshold === 'string' && Array.isArray(value.setup.mappings)
  && (value.basedOn === null || typeof value.basedOn === 'string'));

// A setup as the form holds it: all ten scores (the built-in ones filling any
// gap), and the threshold as typed.
function toForm(setup, builtIn) {
  return {
    levels: SCORES.map(level => {
      const entry = setup.levels.find(l => l.level === level) || builtIn.levels.find(l => l.level === level) || {};
      return { level, description: entry.description || '', colour: entry.colour || '#ffffff' };
    }),
    threshold: String(setup.threshold),
    mappings: setup.mappings.map(m => ({ group_id: m.group_id, name: m.name, level: m.level, scaled: !!m.scaled }))
  };
}

const thresholdValue = text => (/^\s*\d+([.,]\d+)?\s*$/.test(text) ? Number(text.replace(',', '.')) : NaN);

function problems(form) {
  const found = [];
  for (const l of form.levels) {
    if (!l.description.trim()) found.push(`Score ${l.level} needs a description.`);
    if (!COLOUR.test(l.colour)) found.push(`Score ${l.level} needs a colour written as #rrggbb.`);
  }
  const threshold = thresholdValue(form.threshold);
  if (!(threshold >= 0 && threshold <= 9)) found.push('The colour threshold must be a number from 0 to 9.');
  return found;
}

const findMapping = (mappings, groupId, name) => mappings.find(m => m.group_id === groupId && m.name === name) || null;

function ScoringSetup({ coreApi }) {
  const { api } = coreApi;
  const mayWrite = useCanWrite(coreApi, 'setup'); // core's Access page
  const formats = dateFormats(coreApi);
  const [draft, setDraft, resetDraft] = usePageState(coreApi, 'crystaleye.setup.scoringDraft', null, isDraft);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState(null); // { text, failed }
  const alive = useRef(true);

  const load = useCallback(() => api.get('/crystaleye/view/setup')
    .then(res => {
      if (!alive.current) return;
      setData(res.data);
      setLoadError(null);
    })
    .catch(err => { if (alive.current) setLoadError(errorText(err)); }), [api]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  if (loadError && !data) return <div className={styles.error}>{loadError}</div>;
  if (!data) return <div className={styles.loading}>Loading...</div>;

  const savedAt = data.saved ? data.saved.at : null;
  const saved = toForm(data.setup, data.builtIn);
  // Whoever may not save sees the saved setup, read-only (never an old draft).
  const may = mayWrite && data.mayChange !== false;
  const form = draft && may ? draft.setup : saved;
  const stale = may && !!draft && draft.basedOn !== savedAt;
  const found = problems(form);

  const edit = next => {
    setOutcome(null);
    setDraft({ basedOn: draft ? draft.basedOn : savedAt, setup: next });
  };
  const editLevel = (level, change) => edit({
    ...form, levels: form.levels.map(l => (l.level === level ? { ...l, ...change } : l))
  });
  // level null: the class is ignored (it has no mapping).
  const editMapping = (groupId, name, level, scaled) => {
    const others = form.mappings.filter(m => m.group_id !== groupId || m.name !== name);
    edit({ ...form, mappings: level === null ? others : [...others, { group_id: groupId, name, level, scaled }] });
  };

  async function save() {
    setSaving(true);
    setOutcome(null);
    try {
      const res = await api.put('/crystaleye/setup/scoring', {
        setup: {
          levels: form.levels.map(l => ({ ...l, description: l.description.trim() })),
          threshold: thresholdValue(form.threshold),
          mappings: form.mappings
        },
        basedOn: draft.basedOn
      });
      if (!alive.current) return;
      resetDraft();
      setData(old => ({ ...old, setup: res.data.setup, saved: res.data.saved, unreadable: false }));
      setOutcome({ text: 'Saved.', failed: false });
    } catch (err) {
      if (err.response && err.response.status === 409) await load();
      if (!alive.current) return;
      setOutcome({ text: `Not saved: ${errorText(err)}.`, failed: true });
    }
    setSaving(false);
  }

  const savedLevel = level => saved.levels[level];
  const levelColumns = [
    { key: 'score', label: 'Score', type: 'number', value: level => level },
    {
      key: 'description',
      label: 'Description',
      type: 'text',
      value: level => savedLevel(level).description,
      show: level => (
        <input
          className={own.description} type="text" maxLength={MAX_DESCRIPTION} aria-label={`Description of score ${level}`} disabled={!may}
          value={form.levels[level].description} onChange={e => editLevel(level, { description: e.target.value })}
        />
      )
    },
    {
      key: 'colour',
      label: 'Colour',
      type: 'text',
      value: level => savedLevel(level).colour,
      show: level => {
        const { colour } = form.levels[level];
        return (
          <span className={own.colour}>
            <input
              type="color" aria-label={`Pick the colour of score ${level}`} disabled={!may}
              value={COLOUR.test(colour) ? colour.toLowerCase() : '#ffffff'}
              onChange={e => editLevel(level, { colour: e.target.value })}
            />
            <input
              className={own.hex} type="text" maxLength={7} aria-label={`Colour of score ${level}`} disabled={!may}
              value={colour} onChange={e => editLevel(level, { colour: e.target.value })}
            />
          </span>
        );
      }
    }
  ];

  const mappingTable = model => {
    const names = [...new Set([
      ...[data.builtIn.mappings, data.setup.mappings, form.mappings]
        .flatMap(list => list.filter(m => m.group_id === model.groupId).map(m => m.name)),
      ...(OTHER_CLASSES[model.groupId] || [])
    ])].sort();
    const savedMapping = name => findMapping(saved.mappings, model.groupId, name);
    const columns = [
      { key: 'class', label: 'Class', type: 'text', value: name => name },
      {
        key: 'level',
        label: 'Counts as',
        type: 'number',
        value: name => (savedMapping(name) ? savedMapping(name).level : null),
        show: name => {
          const mapping = findMapping(form.mappings, model.groupId, name);
          const group = `crystaleye-map-${model.groupId}-${name}`;
          return (
            <span className={own.choices} role="radiogroup" aria-label={`${model.label} ${name} counts as`}>
              <label>
                <input
                  type="radio" name={group} checked={!mapping} disabled={!may}
                  onChange={() => editMapping(model.groupId, name, null)}
                />
                Ignored
              </label>
              {SCORES.map(level => (
                <label key={level} title={form.levels[level].description}>
                  <input
                    type="radio" name={group} aria-label={`${name} counts as ${level}`} disabled={!may}
                    checked={!!mapping && mapping.level === level}
                    onChange={() => editMapping(model.groupId, name, level, mapping ? mapping.scaled : true)}
                  />
                  {level}
                </label>
              ))}
            </span>
          );
        }
      },
      {
        key: 'scaled',
        label: 'Scaled',
        head: <Tip coreApi={coreApi} tab="setup" tipKey="scaled" anchor="scoring">Scaled</Tip>,
        type: 'number',
        value: name => (savedMapping(name) && savedMapping(name).scaled ? 1 : 0),
        show: name => {
          const mapping = findMapping(form.mappings, model.groupId, name);
          return (
            <input
              type="checkbox" aria-label={`${name} is scaled`} disabled={!may || !mapping}
              checked={!!mapping && mapping.scaled}
              onChange={e => editMapping(model.groupId, name, mapping.level, e.target.checked)}
            />
          );
        }
      }
    ];
    return (
      <section key={model.id}>
        <h4 className={styles.subTitle}>{model.label}</h4>
        <div className={own.wide}>
          <SortedTable
            coreApi={coreApi} rememberAs={`crystaleye.setup.mapping.${model.id}`}
            defaultSort={{ column: 'class', direction: 'asc' }}
            columns={columns} rows={names} rowKey={name => name} empty="No classes are known for this model."
          />
        </div>
      </section>
    );
  };

  return (
    <div>
      <p className={styles.note}>
        One setup, shared with the CrystalEye desktop window.{' '}
        {data.saved
          ? `Last saved by ${data.saved.by}${coreApi.dates ? ` on ${formats.dateTime(data.saved.at)}` : ''}.`
          : 'Nothing has been saved: the built-in setup is in use.'}
      </p>
      {!coreApi.dates && <p className={styles.note}>Dates need core v0.1.247 or later.</p>}
      {data.unreadable && (
        <p className={styles.warning}>The saved setup could not be read; the built-in one is shown. Saving replaces it.</p>
      )}
      {stale && (
        <div className={styles.warning}>
          The saved setup has changed since you started editing.
          <div className={own.buttons}>
            <button type="button" onClick={() => { resetDraft(); setOutcome(null); }}>Show the saved one (discard mine)</button>
            <button type="button" onClick={() => { setDraft({ ...draft, basedOn: savedAt }); setOutcome(null); }}>
              Keep mine, so that I can save over it
            </button>
          </div>
        </div>
      )}

      <h4 className={styles.subTitle}>Score list</h4>
      <p className={styles.note}>
        These colours mark single scores. The plate map&apos;s heat colours are fixed.
      </p>
      <SortedTable
        coreApi={coreApi} rememberAs="crystaleye.setup.levels" defaultSort={{ column: 'score', direction: 'asc' }}
        columns={levelColumns} rows={SCORES} rowKey={level => level} empty=""
      />

      <h4 className={styles.subTitle}>
        <Tip coreApi={coreApi} tab="setup" tipKey="threshold" anchor="scoring">Colour threshold</Tip>
      </h4>
      <label className={styles.tick}>
        Drops whose value is below
        <input
          className={own.threshold} type="text" inputMode="decimal" aria-label="Colour threshold" disabled={!may}
          value={form.threshold} onChange={e => edit({ ...form, threshold: e.target.value })}
        />
        (0 to 9) stay uncoloured.
      </label>

      <h4 className={styles.subTitle}>What each model&apos;s results count as</h4>
      <p className={styles.note}>
        An ignored class counts for nothing. A scaled one counts as 9 × the model&apos;s own value for it; otherwise it
        counts as the score chosen here. Manual scores count as themselves.
      </p>
      {data.models.filter(m => m.groupId > 0).map(mappingTable)}

      {may && found.length > 0 && <ul className={styles.error}>{found.map(line => <li key={line}>{line}</li>)}</ul>}
      <div className={own.buttons}>
        {may && (
          <>
            <button type="button" className={own.primary} onClick={save} disabled={saving || !draft || stale || found.length > 0}>
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button type="button" onClick={() => { resetDraft(); setOutcome(null); }} disabled={saving || !draft}>
              Discard changes
            </button>
            <button type="button" onClick={() => edit(toForm(data.builtIn, data.builtIn))} disabled={saving}>
              Use the built-in values
            </button>
            {draft && <span className={styles.note}>Unsaved changes</span>}
          </>
        )}
        {!may && <span className={styles.note}>You may not change the scoring setup.</span>}
        {outcome && (
          <span role="status" className={outcome.failed ? styles.error : own.saved}>{outcome.text}</span>
        )}
      </div>
    </div>
  );
}

export default ScoringSetup;
