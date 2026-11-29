import { observer } from 'mobx-react-lite';
import { useEffect, useRef } from 'react';
import { uiConfirm } from '../../components/dialogs';
import { Area, Field } from '../../components/fields';
import { ADD_TEMPLATES } from '../../rules/features';
import { noteRows, noteTagColor } from '../../rules/notes';
import { S } from '../../store/state';
import { ui } from '../../store/ui';
import type { Note } from '../../types';

const TagFilters = observer(() => {
  const tags = [...new Set(S.notes.flatMap(n => n.tags || []))];
  return (
    <>
      {tags.map((t, ix) => (
        <button
          key={ix}
          type="button"
          className={`tl-filter${ui.noteFilters.has(t) ? ' on' : ''}`}
          onClick={() => toggleNoteFilter(t)}
          style={{
            '--accent': noteTagColor(t),
          }}
        >
          {t}
        </button>
      ))}
    </>
  );
});
function toggleNoteFilter(t: string) {
  if (!ui.noteFilters.delete(t)) ui.noteFilters.add(t);
}
export function noteSnippetView(n: Note, terms: string[]) {
  const body = (n.body || '').replace(/\s+/g, ' ').trim();
  if (!body) return null;
  const low = body.toLowerCase();
  let at = -1,
    len = 0;
  for (const t of terms) {
    const p = low.indexOf(t);
    if (p >= 0) {
      at = p;
      len = t.length;
      break;
    }
  }
  if (at < 0) return body.slice(0, 130) + (body.length > 130 ? '…' : '');
  const from = Math.max(0, at - 36),
    to = Math.min(body.length, at + len + 80);
  return (
    <>
      {(from ? '…' : '') + body.slice(from, at)}
      <mark>{body.slice(at, at + len)}</mark>
      {body.slice(at + len, to) + (to < body.length ? '…' : '')}
    </>
  );
}
// Every place the search words appear inside the open note — each one a button that jumps the
// cursor there, so a word can be found in a very long note without reading down to it.
function noteHitsView(n: Note, terms: string[], jumpTo: (p: number, l: number) => void) {
  const body = n.body || '';
  if (!terms.length || !body) return null;
  const low = body.toLowerCase(),
    hits: [number, number][] = [];
  terms.forEach(t => {
    let p = 0;
    while (hits.length < 60 && (p = low.indexOf(t, p)) >= 0) {
      hits.push([p, t.length]);
      p += t.length;
    }
  });
  if (!hits.length) return null;
  hits.sort((a, b) => a[0] - b[0]);
  const clean = (x: string) => x.replace(/\s+/g, ' ');
  return (
    <>
      <span className="nb-hits-h">Found in this note</span>
      {hits.slice(0, 12).map(([p, l]) => {
        const from = Math.max(0, p - 24),
          to = Math.min(body.length, p + l + 44);
        return (
          <button key={p} type="button" className="nb-hit" onClick={() => jumpTo(p, l)} dir="auto">
            {`${from ? '…' : ''}${clean(body.slice(from, p))}`}
            <mark>{clean(body.slice(p, p + l))}</mark>
            {`${clean(body.slice(p + l, to))}${to < body.length ? '…' : ''}`}
          </button>
        );
      })}
      {hits.length > 12 ? <span className="nb-hits-more">{`+${hits.length - 12}`}</span> : null}
    </>
  );
}
const NoteList = observer(() => {
  const { terms, rows } = noteRows();
  const sel = selectedNote();
  return (
    <>
      {rows.length ? (
        rows.map(({ n, i }) => {
          const snip = noteSnippetView(n, terms);
          return (
            <button key={i} type="button" className={`nb-item${i === sel ? ' on' : ''}`} onClick={() => openNote(i)}>
              {(n.session || '').trim() ? (
                <span className="nb-item-session" dir="auto">
                  {n.session}
                </span>
              ) : null}
              <span className="nb-item-title" dir="auto">
                {(n.title || '').trim() ? n.title : <i>Untitled note</i>}
              </span>
              {snip ? (
                <span className="nb-item-snip" dir="auto">
                  {snip}
                </span>
              ) : null}
              {(n.tags || []).length ? (
                <span className="nb-item-tags">
                  {n.tags.map((t, ix) => (
                    <span
                      key={ix}
                      className="tl-tag"
                      style={{
                        '--accent': noteTagColor(t),
                      }}
                    >
                      {t}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          );
        })
      ) : (
        <p className="prep-note nb-empty">
          {S.notes.length
            ? 'No notes match your search.'
            : 'No notes yet — jot down anything with the +New note button below.'}
        </p>
      )}
    </>
  );
});
const NoteCount = observer(() => {
  const n = S.notes.length;
  const shown = noteRows().rows.length;
  return <>{!n ? '' : shown === n ? `${n} note${n === 1 ? '' : 's'}` : `${shown} of ${n} notes`}</>;
});
/** Keep the open note open while it still passes the search; otherwise show the first match. */
function selectedNote(): number | null {
  const { rows } = noteRows();
  if (ui.noteSel != null && rows.some(r => r.i === ui.noteSel)) return ui.noteSel;
  return rows.length ? rows[0].i : null;
}
function openNote(i: number) {
  ui.noteSel = i;
  ui.noteReading = true;
}
const NotePage = observer(({ i, n }: { i: number; n: Note }) => {
  const { terms } = noteRows();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusTitle) return;
    focusTitle = false;
    titleRef.current?.focus();
  }, []);
  const words = (n.body || '').trim().split(/\s+/).filter(Boolean).length;
  const addTag = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const el = e.currentTarget;
    const val = el.value.trim();
    if (val && !n.tags.some(t => t.toLowerCase() === val.toLowerCase())) n.tags.push(val);
    el.value = '';
  };
  const jumpTo = (p: number, l: number) => {
    const ta = bodyRef.current;
    if (!ta) return;
    // Scroll the text box to roughly the right place first, then let the browser bring the caret into view
    // by focusing on a collapsed selection before widening it to the word.
    ta.scrollTop = Math.max(0, ta.scrollHeight * (p / Math.max(1, ta.value.length)) - ta.clientHeight / 2);
    ta.blur();
    ta.setSelectionRange(p, p);
    ta.focus();
    ta.setSelectionRange(p, p + l);
  };
  const deleteNote = () => {
    uiConfirm(`Delete "${(n.title || '').trim() || 'this note'}"? This can't be undone.`, {
      title: 'Delete?',
      ok: 'Delete',
      danger: true,
    }).then(ok => {
      if (!ok) return;
      S.notes.splice(i, 1);
      ui.noteSel = null;
      ui.noteReading = false;
    });
  };
  return (
    <>
      <div className="nb-page-head">
        <button
          type="button"
          className="nb-back"
          onClick={() => {
            ui.noteReading = false;
          }}
        >
          ‹ All notes
        </button>
        <Field
          type="text"
          className="nb-session"
          onText={v => {
            n.session = v;
          }}
          placeholder="Session / date…"
          dir="auto"
          value={n.session}
        />
        <span className="nb-words" id="noteWords">{`${words} word${words === 1 ? '' : 's'}`}</span>
        <button
          type="button"
          className="del-btn"
          onClick={deleteNote}
          title="Delete this note"
          aria-label="Delete this note"
        >
          ✕
        </button>
      </div>
      <Field
        type="text"
        className="nb-title"
        inputRef={titleRef}
        onText={v => {
          n.title = v;
        }}
        placeholder="Note title"
        dir="auto"
        value={n.title}
      />
      <div className="tl-tag-row">
        {(n.tags || []).map((t, ti) => (
          <span
            key={ti}
            className="tl-tag"
            style={{
              '--accent': noteTagColor(t),
            }}
          >
            {t}
            <button
              type="button"
              onClick={() => {
                n.tags.splice(ti, 1);
              }}
            >
              ✕
            </button>
          </span>
        ))}
        <Field type="text" className="tl-tag-add" onKeyDown={addTag} placeholder="+ tag" autoComplete="off" />
      </div>
      <div className="nb-hits" id="noteHits">
        {noteHitsView(n, terms, jumpTo)}
      </div>
      <Area
        className="nb-body"
        areaRef={bodyRef}
        onText={v => {
          n.body = v;
        }}
        placeholder="Write anything..."
        dir="auto"
        value={n.body}
      />
    </>
  );
});
let focusTitle = false;
function addNote() {
  S.notes.push(ADD_TEMPLATES.notes());
  ui.noteSearch = '';
  ui.noteFilters.clear();
  focusTitle = true;
  openNote(S.notes.length - 1);
}
/** A notebook: an index of every note down one side, and ONE note open on a full page beside it. */
export const NotesPage = observer(() => {
  const i = selectedNote();
  const n = i != null ? S.notes[i] : null;
  return (
    <div className={`nb${ui.noteReading && n ? ' reading' : ''}`} id="noteBook">
      <aside className="nb-rail">
        <div className="nb-rail-top">
          <Field
            type="text"
            id="noteSearch"
            className="tl-search nb-search"
            placeholder="Search notes… (title, body, tags, session)"
            autoComplete="off"
            value={ui.noteSearch}
            onText={v => {
              ui.noteSearch = v;
            }}
          />
          <button className="add-btn nb-new" onClick={addNote}>
            + New note
          </button>
        </div>
        <div id="noteTagFilters" className="tl-filters">
          <TagFilters />
        </div>
        <div className="nb-count" id="noteCount">
          <NoteCount />
        </div>
        <div id="noteList" className="nb-list">
          <NoteList />
        </div>
      </aside>
      <section className="nb-page" id="notePage">
        {n && i != null ? (
          <NotePage key={i} i={i} n={n} />
        ) : (
          <div className="nb-blank">
            <span className="nb-blank-mark">✒</span>
            <p>
              {S.notes.length ? 'Pick a note from the list to read it here.' : 'No notes yet — start your first one.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
});
