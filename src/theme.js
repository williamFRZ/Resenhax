import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const STORAGE_KEY = 'resenhax-theme'
const THEME_COLORS = {
  light: '#bce8ff',
  dark: '#071728',
}

export function getStoredTheme() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  const root = document.documentElement
  root.dataset.theme = next
  root.style.colorScheme = next
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[next])
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {}
  return next
}

// Apply stored theme before initial React mount to avoid flicker.
applyTheme(getStoredTheme())

export function useTheme() {
  const [theme, setTheme] = useState(getStoredTheme)
  const activeTransition = useRef(null)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    if (typeof document.startViewTransition !== 'function') {
      applyTheme(next)
      setTheme(next)
      return
    }
    try {
      activeTransition.current?.skipTransition?.()
    } catch {}
    document.documentElement.dataset.themeSweep = next
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        applyTheme(next)
        setTheme(next)
      })
    })
    activeTransition.current = transition
    transition.finished.finally(() => {
      if (activeTransition.current === transition) {
        activeTransition.current = null
        delete document.documentElement.dataset.themeSweep
      }
    })
  }

  return [theme, toggleTheme]
}
