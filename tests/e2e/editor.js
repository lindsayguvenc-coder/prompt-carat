import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {schema} from 'prosemirror-schema-basic';
import {keymap} from 'prosemirror-keymap';
import {baseKeymap} from 'prosemirror-commands';
window.__sent = [];
const send = (state, dispatch) => { // mimics claude.ai: Enter sends and clears
  const text = state.doc.textContent;
  window.__sent.push(text);
  const t = document.querySelector('#t');
  const u = document.createElement('div'); u.dataset.testid = 'transcript-row';
  u.innerHTML = '<div data-testid="user-message"></div>'; u.firstChild.textContent = text;
  const a = document.createElement('div'); a.dataset.testid = 'transcript-row';
  a.innerHTML = '<div data-testid="assistant-message"><p>' + (window.__nextReply || ('Reply ' + window.__sent.length)) + '</p><div data-testid="message-actions">' +
    '<button aria-label="Copy">Copy</button><button aria-label="Good response" aria-pressed="false">👍</button>' +
    '<button aria-label="Bad response" aria-pressed="false">👎</button><button aria-label="Retry">Retry</button></div></div>';
  a.querySelector('[aria-label="Good response"]').addEventListener('click', e => e.currentTarget.setAttribute('aria-pressed', 'true'));
  t.append(u, a);
  dispatch(state.tr.delete(0, state.doc.content.size));
  return true;
};
const view = new EditorView(document.querySelector('#host'), {
  state: EditorState.create({schema, plugins: [keymap({Enter: send}), keymap(baseKeymap)]})
});
view.dom.setAttribute('data-testid', 'chat-input');
view.dom.setAttribute('aria-label', 'Write your prompt to Claude');
window.__view = view;
