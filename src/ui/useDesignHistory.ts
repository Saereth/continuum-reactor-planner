import { useCallback, useReducer } from 'react'
import type { Design } from '../sim/design'

interface State {
  past: Design[]
  present: Design
  future: Design[]
  strokeOpen: boolean
}

type Action =
  | { type: 'set'; design: Design; merge?: boolean }
  | { type: 'update'; fn: (d: Design) => Design }
  | { type: 'replace'; design: Design }
  | { type: 'beginStroke' }
  | { type: 'endStroke' }
  | { type: 'undo' }
  | { type: 'redo' }

const LIMIT = 200

const reducer = (s: State, a: Action): State => {
  switch (a.type) {
    case 'set': {
      if (a.design === s.present) return s
      if (s.strokeOpen || a.merge) return { ...s, present: a.design }
      return { past: [...s.past, s.present].slice(-LIMIT), present: a.design, future: [], strokeOpen: false }
    }
    case 'update': {
      const next = a.fn(s.present)
      if (next === s.present) return s
      if (s.strokeOpen) return { ...s, present: next }
      return { past: [...s.past, s.present].slice(-LIMIT), present: next, future: [], strokeOpen: false }
    }
    case 'replace':
      return { past: [...s.past, s.present].slice(-LIMIT), present: a.design, future: [], strokeOpen: false }
    case 'beginStroke':
      if (s.strokeOpen) return s
      return { past: [...s.past, s.present].slice(-LIMIT), present: s.present, future: [], strokeOpen: true }
    case 'endStroke': {
      if (!s.strokeOpen) return s
      const last = s.past[s.past.length - 1]
      if (last && last.cells === s.present.cells) return { ...s, past: s.past.slice(0, -1), strokeOpen: false }
      return { ...s, strokeOpen: false }
    }
    case 'undo': {
      if (!s.past.length) return s
      const prev = s.past[s.past.length - 1]
      return { past: s.past.slice(0, -1), present: prev, future: [s.present, ...s.future], strokeOpen: false }
    }
    case 'redo': {
      if (!s.future.length) return s
      const [next, ...rest] = s.future
      return { past: [...s.past, s.present], present: next, future: rest, strokeOpen: false }
    }
  }
}

export const useDesignHistory = (initial: Design) => {
  const [state, dispatch] = useReducer(reducer, { past: [], present: initial, future: [], strokeOpen: false })
  return {
    design: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    set: useCallback((design: Design, merge?: boolean) => dispatch({ type: 'set', design, merge }), []),
    update: useCallback((fn: (d: Design) => Design) => dispatch({ type: 'update', fn }), []),
    replace: useCallback((design: Design) => dispatch({ type: 'replace', design }), []),
    beginStroke: useCallback(() => dispatch({ type: 'beginStroke' }), []),
    endStroke: useCallback(() => dispatch({ type: 'endStroke' }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
  }
}
