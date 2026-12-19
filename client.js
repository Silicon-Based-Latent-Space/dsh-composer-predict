/**
 * dsh-composer-predict — client half.
 *
 * Loaded by the Harness web UI through `window.__ModuleLoader__`. It
 * contributes two slots:
 *   - `conversation.input.dock`: watches for the assistant turn to finish,
 *     asks the host for one prediction, and paints it as a view-only ghost
 *     layer inside the composer;
 *   - `settings.general.item`: a "Show predictions" switch.
 *
 * The ghost layer is never part of the Lexical document. It is an absolutely
 * positioned DOM sibling of the editor root, aligned to the editor's content
 * box with the editor's own computed font metrics. Accepting (Tab) inserts
 * the text through the same `inputActions.insertText` path as typing, so the
 * result is an ordinary editable draft and is never sent automatically.
 *
 * Ready predictions are kept in page memory per session (bounded LRU). A
 * pending request is never cached; it is aborted when its session is left or
 * its turn is superseded.
 */
window.__ModuleLoader__.load({
  id: 'dsh-composer-predict',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'composer-predict';
    const ROUTE = '/composer-predict/predict';
    const TOKEN_GLOBAL = '__DSH_COMPOSER_PREDICT_TOKEN__';
    const TOKEN_HEADER = 'x-composer-predict-token';
    const PREF_KEY = 'dsh.composer-predict.enabled';
    const DEBUG_KEY = 'dsh.composer-predict.debug';
    const STYLE_ID = 'dsh-composer-predict-style';
    const HIDE_ATTR = 'data-composer-predict-hidden';

    const SETTLE_MS = 350;
    const CLIENT_TIMEOUT_MS = 35000;
    const MAX_CACHED_SESSIONS = 100;

    const zh = {
      'prediction.pressTabToAccept': '按 Tab 接受',
      'settings.title': '显示输入预测',
      'settings.description': '助手回复结束后，根据当前对话预测你的下一条消息；按 Tab 填为可编辑草稿',
    };
    const en = {
      'prediction.pressTabToAccept': 'Press Tab to accept',
      'settings.title': 'Show predictions',
      'settings.description': 'After an assistant reply, predict your next message from the conversation; press Tab to insert it as an editable draft',
    };

    function readFlag(key) {
      try { return window.localStorage.getItem(key); } catch { return null; }
    }

    function debugEnabled() {
      return readFlag(DEBUG_KEY) === '1';
    }

    /* ---------------------------------------------------------------------- */
    /* Transport                                                               */
    /* ---------------------------------------------------------------------- */

    async function requestPrediction(payload, signal) {
      const token = typeof window[TOKEN_GLOBAL] === 'string' ? window[TOKEN_GLOBAL] : '';
      if (token === '') throw new Error('prediction capability token is missing; refresh the page');
      const response = await fetch(ROUTE, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [TOKEN_HEADER]: token },
        body: JSON.stringify(payload),
        signal,
        credentials: 'same-origin',
      });
      if (!response.ok) {
        let message = `prediction request failed (HTTP ${response.status})`;
        try {
          const body = await response.json();
          if (typeof body?.error?.message === 'string' && body.error.message !== '') message = body.error.message;
        } catch {
          // Keep the status line when the error body is not JSON.
        }
        throw new Error(message);
      }
      return await response.json();
    }

    /* ---------------------------------------------------------------------- */
    /* Tiny external stores                                                    */
    /* ---------------------------------------------------------------------- */

    function createAtom(initial) {
      let value = initial;
      const listeners = new Set();
      return {
        get: () => value,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => { listeners.delete(listener); };
        },
        set: (next) => {
          if (Object.is(next, value)) return;
          value = next;
          for (const listener of [...listeners]) listener();
        },
      };
    }

    function createPreferences(onDisable) {
      const atom = createAtom(readFlag(PREF_KEY) !== '0');
      const update = (enabled) => {
        if (!enabled && atom.get()) onDisable();
        atom.set(enabled);
      };
      const onStorage = (event) => {
        if (event.key !== PREF_KEY && event.key !== null) return;
        try {
          if (event.storageArea !== window.localStorage) return;
        } catch {
          return;
        }
        update(readFlag(PREF_KEY) !== '0');
      };
      window.addEventListener('storage', onStorage);
      return {
        get: atom.get,
        subscribe: atom.subscribe,
        set(value) {
          const on = value === true;
          try { window.localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch { /* memory only */ }
          update(on);
        },
        dispose: () => window.removeEventListener('storage', onStorage),
      };
    }

    const IDLE = Object.freeze({
      sessionId: null, status: 'idle', text: '', error: null, raw: null,
    });

    /**
     * Each mounted session has its own request state. Completed suggestions
     * can outlive the composer in a shared, in-memory LRU.
     */
    function createPredictionStore() {
      const changes = createAtom(0);
      const ready = new Map(); // sessionId -> ready snapshot, Map order = LRU
      const pending = new Map(); // sessionId -> loading or error snapshot
      const publish = () => changes.set(changes.get() + 1);
      const isCurrent = (sessionId, controller) => pending.get(sessionId)?.controller === controller;

      const clearPending = (sessionId) => {
        const entry = pending.get(sessionId);
        if (entry === undefined) return false;
        pending.delete(sessionId);
        entry.controller?.abort();
        return true;
      };

      return {
        get: (sessionId) => pending.get(sessionId) ?? ready.get(sessionId) ?? IDLE,
        subscribe: changes.subscribe,
        abort(sessionId) {
          if (clearPending(sessionId)) publish();
        },

        /** Refresh the recency of a suggestion when its session is opened. */
        focus(sessionId) {
          const cached = ready.get(sessionId);
          if (cached === undefined) return;
          ready.delete(sessionId);
          ready.set(sessionId, cached);
        },

        isCurrent,

        start(sessionId, controller) {
          clearPending(sessionId);
          ready.delete(sessionId);
          pending.set(sessionId, { ...IDLE, sessionId, status: 'loading', controller });
          publish();
        },

        settle(sessionId, controller, suggestion, raw) {
          if (!isCurrent(sessionId, controller) || controller.signal.aborted) return;
          pending.delete(sessionId);
          if (suggestion !== '') {
            ready.set(sessionId, { ...IDLE, sessionId, status: 'ready', text: suggestion, raw: raw ?? null });
            if (ready.size > MAX_CACHED_SESSIONS) ready.delete(ready.keys().next().value);
          }
          publish();
        },

        fail(sessionId, controller, message) {
          if (!isCurrent(sessionId, controller) || controller.signal.aborted) return;
          pending.set(sessionId, { ...IDLE, sessionId, error: message });
          publish();
        },

        /**
         * Drop a suggestion. With a session id only that session is touched;
         * without one every cached suggestion is forgotten.
         */
        discard(sessionId) {
          if (sessionId === undefined) {
            const changed = ready.size > 0 || pending.size > 0;
            ready.clear();
            for (const id of pending.keys()) clearPending(id);
            if (changed) publish();
            return;
          }
          const removed = ready.delete(sessionId);
          if (clearPending(sessionId) || removed) publish();
        },
      };
    }

    /* ---------------------------------------------------------------------- */
    /* Ghost overlay                                                           */
    /* ---------------------------------------------------------------------- */

    /**
     * View-only ghost text drawn over the composer.
     *
     * The overlay is a sibling of the Lexical root inside the composer's
     * text-area container. It copies the editor's metrics, grows the editor's
     * min-height so wrapped text stays visible, hides the native placeholder
     * while shown, and restores every borrowed style when detached.
     */
    function createGhostOverlay(findEditor) {
      let host = null;
      let textBox = null;
      let textNode = null;
      let hintBox = null;
      let input = null;
      let container = null;
      let placeholder = null;
      let savedMinHeight = '';
      let appliedMinHeight = '';
      let baseMinHeight = 0;
      let savedPosition = '';
      let repositioned = false;

      const ensureRule = () => {
        if (document.getElementById(STYLE_ID) !== null) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `[data-composer-placeholder][${HIDE_ATTR}]{display:none!important}`;
        (document.head ?? document.documentElement).appendChild(style);
      };

      const detach = () => {
        if (host !== null) { host.remove(); host = null; }
        textBox = null;
        textNode = null;
        hintBox = null;
        if (placeholder !== null) { placeholder.removeAttribute(HIDE_ATTR); placeholder = null; }
        if (input !== null) {
          if (appliedMinHeight !== '' && input.style.minHeight === appliedMinHeight) input.style.minHeight = savedMinHeight;
          input = null;
        }
        if (repositioned && container !== null && container.style.position === 'relative') {
          container.style.position = savedPosition;
        }
        container = null;
        repositioned = false;
        savedMinHeight = '';
        appliedMinHeight = '';
        baseMinHeight = 0;
      };

      const hidePlaceholder = () => {
        const grow = input === null ? null : input.parentElement;
        const next = grow === null ? null : grow.querySelector('[data-composer-placeholder]');
        if (next !== placeholder) {
          if (placeholder !== null) placeholder.removeAttribute(HIDE_ATTR);
          placeholder = next;
        }
        if (placeholder !== null) placeholder.setAttribute(HIDE_ATTR, '1');
      };

      const reflow = () => {
        if (input === null || textBox === null) return;
        const cs = getComputedStyle(input);
        const num = (value) => Number.parseFloat(value) || 0;
        Object.assign(textBox.style, {
          left: `${input.offsetLeft + num(cs.borderLeftWidth) + num(cs.paddingLeft)}px`,
          top: `${input.offsetTop + num(cs.borderTopWidth) + num(cs.paddingTop)}px`,
          width: `${Math.max(0, input.clientWidth - num(cs.paddingLeft) - num(cs.paddingRight))}px`,
          fontFamily: cs.fontFamily,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          fontStyle: cs.fontStyle,
          lineHeight: cs.lineHeight,
          letterSpacing: cs.letterSpacing,
          textAlign: cs.textAlign,
          direction: cs.direction,
        });
        const extra = cs.boxSizing === 'border-box'
          ? num(cs.paddingTop) + num(cs.paddingBottom) + num(cs.borderTopWidth) + num(cs.borderBottomWidth)
          : 0;
        const height = Math.ceil(textBox.getBoundingClientRect().height + extra);
        // Always compare against the editor's original minimum so the box can shrink again.
        appliedMinHeight = `${Math.max(baseMinHeight, height)}px`;
        if (input.style.minHeight !== appliedMinHeight) input.style.minHeight = appliedMinHeight;
      };

      const attach = (text, hint) => {
        detach();
        ensureRule();
        const target = findEditor();
        const grow = target === null ? null : target.parentElement;
        if (grow === null) return false;

        const cs = getComputedStyle(target);
        input = target;
        container = grow;
        savedMinHeight = target.style.minHeight;
        baseMinHeight = Number.parseFloat(cs.minHeight) || 0;
        savedPosition = grow.style.position;
        repositioned = getComputedStyle(grow).position === 'static';
        if (repositioned) grow.style.position = 'relative';

        host = document.createElement('div');
        host.setAttribute('data-composer-predict', 'ghost');
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden;';

        textBox = document.createElement('div');
        textBox.setAttribute('data-composer-predict', 'ghost-text');
        textBox.style.cssText = [
          'position:absolute',
          'white-space:pre-wrap',
          'word-break:break-word',
          'overflow-wrap:anywhere',
          'color:var(--dsw-alias-label-tertiary, #8a8f98)',
          'opacity:.8',
          'pointer-events:none',
          'user-select:none',
        ].join(';');
        textNode = document.createTextNode(text);
        textBox.appendChild(textNode);

        if (typeof hint === 'string' && hint !== '') {
          hintBox = document.createElement('span');
          hintBox.setAttribute('data-composer-predict', 'ghost-hint');
          hintBox.textContent = `  ${hint}`;
          hintBox.style.cssText = 'font-size:11px;letter-spacing:0;white-space:nowrap;margin-inline-start:8px;border:1px solid var(--dsw-alias-border-l2,#c4c7cc);border-radius:4px;padding:1px 4px;';
          textBox.appendChild(hintBox);
        }

        host.appendChild(textBox);
        grow.appendChild(host);
        hidePlaceholder();
        reflow();
        return true;
      };

      const sync = (text, hint) => {
        if (host === null || !host.isConnected || findEditor() !== input || input.parentElement !== container) {
          attach(text, hint);
          return;
        }
        if (textNode !== null && textNode.nodeValue !== text) textNode.nodeValue = text;
        if (hintBox !== null && typeof hint === 'string') {
          const nextHint = `  ${hint}`;
          if (hintBox.textContent !== nextHint) hintBox.textContent = nextHint;
        }
        hidePlaceholder();
        reflow();
      };

      return { sync, detach, isShown: () => host !== null && host.isConnected && findEditor() === input };
    }

    /* ---------------------------------------------------------------------- */
    /* Composer dock                                                           */
    /* ---------------------------------------------------------------------- */

    // The draft prop can trail the browser input event by a render.
    function editorBlank(root) {
      return root !== null && (root.textContent ?? '').replace(/[\r\n\u200b]/g, '') === '';
    }

    function PredictionDock(props) {
      const { session, input, inputActions, predict, prediction, preferences, t, sessionId } = props;
      const enabled = React.useSyncExternalStore(preferences.subscribe, preferences.get);
      const getSnapshot = React.useCallback(() => prediction.get(sessionId), [prediction, sessionId]);
      const state = React.useSyncExternalStore(prediction.subscribe, getSnapshot);

      const running = session !== undefined && session !== null && session.running === true;
      const draft = input !== undefined && input !== null && typeof input.draft === 'string' ? input.draft : '';
      const draftEmpty = draft === '';
      const submitting = ['adjudicating', 'submitting', 'sending'].includes(input?.phase);

      const previous = React.useRef({ sessionId, running });
      const timer = React.useRef(null);
      const composing = React.useRef(null);
      const latest = React.useRef(null);
      latest.current = { sessionId, running, draftEmpty, submitting };
      const anchor = React.useRef(null);
      const findSeat = React.useCallback(() => anchor.current?.closest('[data-composer-seat]') ?? null, []);
      const findCard = React.useCallback(() => findSeat()?.querySelector('[data-composer-card]') ?? null, [findSeat]);
      const findEditor = React.useCallback(() => findCard()?.querySelector('[data-composer-input]') ?? null, [findCard]);
      const overlayRef = React.useRef(null);
      if (overlayRef.current === null) overlayRef.current = createGhostOverlay(findEditor);
      const overlay = overlayRef.current;

      const inEditor = React.useCallback((target) => {
        const root = findEditor();
        return root !== null && target !== null && target !== undefined && (target === root || root.contains(target));
      }, [findEditor]);
      const halt = React.useCallback(() => {
        if (timer.current !== null) {
          clearTimeout(timer.current);
          timer.current = null;
        }
        prediction.abort(sessionId);
      }, [prediction, sessionId]);

      const dismiss = React.useCallback(() => {
        halt();
        if (sessionId != null) prediction.discard(sessionId);
        overlay.detach();
      }, [halt, prediction, sessionId, overlay]);

      // Session lifecycle: show what is cached for this session, and abort /
      // detach everything belonging to the previous one on switch or unmount.
      React.useEffect(() => {
        prediction.focus(sessionId);
        return () => {
          halt();
          overlay.detach();
        };
      }, [sessionId, prediction, halt, overlay]);

      // Turn watcher: a running -> idle transition schedules exactly one request.
      React.useEffect(() => {
        const prior = previous.current;
        previous.current = { sessionId, running };
        const switched = prior.sessionId !== sessionId;
        if (switched) composing.current = null;
        if (!enabled) {
          halt();
          return;
        }
        if (running || submitting) {
          dismiss();
          return;
        }
        if (!draftEmpty) {
          halt();
          return;
        }
        if (switched) return;
        if (!prior.running || !sessionId || composing.current !== null && composing.current === findEditor()) return;

        // Let the transcript settle for a beat before asking the host.
        timer.current = setTimeout(() => {
          timer.current = null;
          const now = latest.current;
          const editor = findEditor();
          if (now.sessionId !== sessionId || now.running || now.submitting || !preferences.get() || !now.draftEmpty
            || editor === composing.current || !editorBlank(editor)) return;
          if (debugEnabled()) {
            try { console.info('[composer-predict] turn finished, predicting', sessionId); } catch { /* no console */ }
          }

          const controller = new AbortController();
          prediction.start(sessionId, controller);
          const deadline = setTimeout(() => {
            if (!prediction.isCurrent(sessionId, controller)) return;
            prediction.fail(sessionId, controller, 'prediction request timed out');
            controller.abort();
          }, CLIENT_TIMEOUT_MS);
          controller.signal.addEventListener('abort', () => clearTimeout(deadline), { once: true });

          Promise.resolve()
            .then(() => {
              if (controller.signal.aborted) return null;
              return predict({ sessionId, generationTrigger: 'catch_up' }, controller.signal);
            })
            .then((value) => {
              if (controller.signal.aborted || !prediction.isCurrent(sessionId, controller)) return;
              const suggestion = value !== null && value !== undefined && typeof value.suggestion === 'string'
                ? value.suggestion.trim()
                : '';
              prediction.settle(sessionId, controller, suggestion, value);
            }, (error) => {
              if (controller.signal.aborted || !prediction.isCurrent(sessionId, controller)) return;
              const message = error instanceof Error ? error.message : String(error);
              prediction.fail(sessionId, controller, message);
              try { console.warn('[composer-predict] prediction failed:', message); } catch { /* no console */ }
            })
            .finally(() => clearTimeout(deadline));
        }, SETTLE_MS);
      }, [sessionId, running, submitting, enabled, draftEmpty, predict, prediction, preferences, halt, dismiss, findEditor]);

      const active = enabled
        && !running
        && !submitting
        && draftEmpty
        && state.status === 'ready'
        && state.sessionId === sessionId
        && typeof state.text === 'string'
        && state.text !== '';

      // Keep a ready suggestion while edits temporarily hide its overlay.
      React.useEffect(() => {
        const hint = active ? t('prediction.pressTabToAccept') : '';
        let frame = null;
        let observed = null;
        const resizeObserver = active && typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
        const observeEditor = (target) => {
          if (target === observed) return;
          resizeObserver?.disconnect();
          observed = target;
          if (target !== null) {
            resizeObserver?.observe(target);
            if (target.parentElement) resizeObserver?.observe(target.parentElement);
          }
        };
        const sync = () => {
          const editor = findEditor();
          observeEditor(editor);
          if (!editorBlank(editor) || editor === composing.current) {
            overlay.detach();
          } else {
            overlay.sync(state.text, hint);
          }
        };
        function schedule() {
          if (!active || frame !== null) return;
          frame = window.requestAnimationFrame(() => {
            frame = null;
            sync();
          });
        }
        const seat = active ? findSeat() : null;
        const mutationObserver = seat !== null && typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null;
        if (active) {
          sync();
          mutationObserver?.observe(seat, { childList: true, subtree: true, characterData: true });
          window.addEventListener('resize', schedule);
        }

        const onEdit = (event) => {
          if (!inEditor(event.target)) return;
          if (event.type === 'compositionstart') composing.current = findEditor();
          overlay.detach();
          halt();
          schedule();
        };
        const onCompositionEnd = (event) => {
          if (!inEditor(event.target)) return;
          composing.current = null;
          schedule();
        };
        const onSubmit = (event) => {
          const card = findCard();
          if (card !== null && (card.contains(event.target) || card.closest('form') === event.target)) dismiss();
        };
        const onKeyDown = (event) => {
          if (!inEditor(document.activeElement) || !inEditor(event.target) || event.defaultPrevented
            || findEditor() === composing.current || event.isComposing || event.keyCode === 229) return;
          const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
          if (event.key === 'Escape' || event.key === 'Enter') {
            if (!draftEmpty || !editorBlank(findEditor()) || (event.key === 'Enter' && modified)) return;
            if (event.key === 'Escape' && overlay.isShown()) {
              event.preventDefault();
              event.stopPropagation();
            }
            dismiss();
            return;
          }
          if (!active || !overlay.isShown() || !editorBlank(findEditor())) return;
          if (event.key !== 'Tab' || modified) return;
          if (inputActions?.insertText?.(state.text, inputActions.captureInsertion?.())) {
            event.preventDefault();
            event.stopPropagation();
            dismiss();
            findEditor()?.focus();
          }
        };
        const editEvents = ['beforeinput', 'input', 'paste', 'drop', 'compositionstart'];
        for (const type of editEvents) window.addEventListener(type, onEdit, true);
        window.addEventListener('compositionend', onCompositionEnd, true);
        window.addEventListener('submit', onSubmit, true);
        window.addEventListener('keydown', onKeyDown, true);
        return () => {
          mutationObserver?.disconnect();
          resizeObserver?.disconnect();
          window.removeEventListener('resize', schedule);
          if (frame !== null) window.cancelAnimationFrame(frame);
          overlay.detach();
          for (const type of editEvents) window.removeEventListener(type, onEdit, true);
          window.removeEventListener('compositionend', onCompositionEnd, true);
          window.removeEventListener('submit', onSubmit, true);
          window.removeEventListener('keydown', onKeyDown, true);
        };
      }, [active, draftEmpty, state.text, inputActions, t, overlay, halt, dismiss, findCard, findEditor, findSeat, inEditor]);

      let announcement = null;
      if (debugEnabled()) {
        announcement = h('div', {
          'data-composer-predict': 'debug',
          style: {
            position: 'fixed',
            left: '8px',
            bottom: '8px',
            zIndex: 99999,
            pointerEvents: 'none',
            font: '11px/14px monospace',
            color: 'var(--dsw-alias-state-warn-primary)',
            background: 'var(--dsw-alias-bg-overlay)',
            border: '1px solid var(--dsw-alias-border-l2)',
            borderRadius: '6px',
            padding: '4px 6px',
            maxWidth: '80vw',
          },
        }, `running=${String(running)} status=${state.status} error=${state.error ?? ''} text=${JSON.stringify(state.text)} draft=${JSON.stringify(draft)} sessionId=${sessionId}`);
      } else if (active) {
        announcement = h('span', {
          role: 'status',
          'aria-live': 'polite',
          style: {
            position: 'absolute', width: '1px', height: '1px', overflow: 'hidden',
            clipPath: 'inset(50%)', whiteSpace: 'nowrap',
          },
        }, `${state.text} — ${t('prediction.pressTabToAccept')}`);
      }
      return h('span', { ref: anchor, style: { display: 'contents' } }, announcement);
    }

    /* ---------------------------------------------------------------------- */
    /* Settings switch                                                         */
    /* ---------------------------------------------------------------------- */

    function PredictionSettings(props) {
      const { preferences, t } = props;
      const enabled = React.useSyncExternalStore(preferences.subscribe, preferences.get);
      const toggle = () => preferences.set(!enabled);
      return h('div', {
        'data-composer-predict': 'settings-row',
        style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '24px', padding: '14px 0' },
      },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 } },
          h('div', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '14px', lineHeight: '20px' } }, t('settings.title')),
          h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px' } }, t('settings.description'))),
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': enabled,
          'aria-label': t('settings.title'),
          style: {
            flex: 'none',
            width: '36px',
            height: '20px',
            borderRadius: '999px',
            border: 'none',
            padding: '2px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: enabled ? 'flex-end' : 'flex-start',
            background: enabled ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)',
            transition: 'background 120ms ease',
          },
          onClick: toggle,
        }, h('span', {
          style: { width: '16px', height: '16px', borderRadius: '50%', background: 'var(--dsw-alias-bg-overlay)' },
        })));
    }

    /* ---------------------------------------------------------------------- */
    /* Activation                                                              */
    /* ---------------------------------------------------------------------- */

    const inject = ['slots', 'locale'];

    async function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'composer-predict: dictionaries');

      const prediction = createPredictionStore();
      const preferences = createPreferences(() => prediction.discard());
      const predict = (payload, signal) => requestPrediction(payload, signal);

      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
        name: 'conversation.input.dock',
        id: 'composer-predict',
        order: 12,
        locale: NS,
        inject: () => ({ predict, prediction, preferences }),
      }, PredictionDock));

      ctx.slots.inject('settings.general.item', () => ctx.slots.register({
        name: 'settings.general.item',
        id: 'composer-predict',
        order: 21,
        locale: NS,
        inject: () => ({ preferences }),
      }, PredictionSettings));

      return () => {
        preferences.dispose();
        prediction.discard();
        document.getElementById(STYLE_ID)?.remove();
      };
    }

    return { inject, apply };
  },
});
