import React from 'react'

const h = React.createElement

export function ModelTrigger({
  currentModel, currentGroup, triggerRef, anchorName, locked, open, busy, setPanel,
  placeholder, labelText, hintId,
}) {
  const label = currentModel?.name ?? placeholder
  const title = currentModel ? `${currentGroup.displayName} · ${label}` : label
  return h('button', {
    type: 'button',
    ref: triggerRef,
    className: 'dcp-picker-trigger',
    style: {
      '--dcp-picker-anchor': anchorName,
      display: 'flex', alignItems: 'center', minWidth: 0, maxWidth: '100%', height: '36px',
      padding: '0 14px', gap: '12px', border: 'none', borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-module-platform)', color: 'var(--dsw-alias-label-primary)',
      fontSize: '13px', lineHeight: '20px', fontWeight: 400, cursor: 'pointer',
    },
    disabled: locked,
    'aria-haspopup': 'dialog',
    'aria-expanded': open,
    'aria-label': `${labelText} ${title}`,
    'aria-describedby': hintId,
    'aria-busy': busy,
    title,
    onClick: () => setPanel(!open),
  },
  h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label),
  h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { flex: '0 0 auto', color: 'var(--dsw-alias-label-caption)' } },
    h('path', { d: 'M4 6l4 4 4-4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' })))
}
